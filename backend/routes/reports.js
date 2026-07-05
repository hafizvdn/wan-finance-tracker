import { Router } from 'express';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { getDb } from '../database.js';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const router = Router();

function getReportData(monthYear, year, statementId) {
  const db = getDb();
  let dateFilter = '';
  let params = [];

  if (statementId) {
    dateFilter = "WHERE t.statement_id = ?";
    params = [statementId];
  } else if (monthYear) {
    dateFilter = "WHERE strftime('%Y-%m', t.transaction_date) = ?";
    params = [monthYear];
  } else if (year) {
    dateFilter = "WHERE strftime('%Y', t.transaction_date) = ?";
    params = [year];
  }

  const catDateFilter = statementId
    ? "AND t.statement_id = ?"
    : monthYear
    ? "AND strftime('%Y-%m', t.transaction_date) = ?"
    : year
    ? "AND strftime('%Y', t.transaction_date) = ?"
    : '';

  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN t.transaction_type = 'CREDIT' THEN t.amount ELSE 0 END), 0) as total_income,
      COALESCE(SUM(CASE WHEN t.transaction_type = 'DEBIT' THEN t.amount ELSE 0 END), 0) as total_expenses,
      COUNT(*) as total_transactions
    FROM transactions t ${dateFilter}
  `).get(...params);

  const categories = db.prepare(`
    SELECT c.category_name, c.color_code, c.is_staff_related,
      COALESCE(SUM(t.amount), 0) as total_amount,
      COUNT(t.id) as count
    FROM categories c
    LEFT JOIN transactions t ON t.category_id = c.id ${catDateFilter}
    WHERE c.is_active = 1
    GROUP BY c.id
    HAVING total_amount > 0
    ORDER BY total_amount DESC
  `).all(...params);

  const transactions = db.prepare(`
    SELECT t.*, c.category_name
    FROM transactions t
    LEFT JOIN categories c ON t.category_id = c.id
    ${dateFilter}
    ORDER BY t.transaction_date ASC, t.id ASC
  `).all(...params);

  // Group staff payments by the confirmed staff person (falls back to the raw
  // merchant line if not tagged yet), so weekly pay and advances/balances for the
  // same person roll up into one "total paid" row. Statutory contributions
  // (KWSP/PERKESO) are no longer staff-related, so they're excluded automatically.
  const staffPayments = db.prepare(`
    SELECT COALESCE(NULLIF(t.staff_name, ''), t.merchant_name) as staff_name,
           SUM(t.amount) as total_paid, COUNT(*) as payments
    FROM transactions t
    JOIN categories c ON t.category_id = c.id
    WHERE c.is_staff_related = 1 ${catDateFilter}
    GROUP BY COALESCE(NULLIF(t.staff_name, ''), t.merchant_name)
    ORDER BY total_paid DESC
  `).all(...params);

  // Salary attributed to the WORK month (salary_month), regardless of when it was
  // actually paid. For a given month this pulls advances paid that month together
  // with the balance paid the following month — so it shows each person's true
  // salary for that month. Only meaningful when a single month is selected.
  // Salary-for-month spans two statements (advance this month + balance next), so
  // it only makes sense at month scope — skip it when filtering to a single file.
  let salaryByMonth = [];
  if (monthYear && !statementId) {
    salaryByMonth = db.prepare(`
      SELECT COALESCE(NULLIF(t.staff_name, ''), t.merchant_name) as staff_name,
             SUM(t.amount) as total_paid, COUNT(*) as payments
      FROM transactions t
      JOIN categories c ON t.category_id = c.id
      WHERE c.is_staff_related = 1 AND t.salary_month = ?
      GROUP BY COALESCE(NULLIF(t.staff_name, ''), t.merchant_name)
      ORDER BY total_paid DESC
    `).all(monthYear);
  }

  let statementInfo = null;
  if (statementId) {
    statementInfo = db.prepare('SELECT * FROM statements WHERE id = ?').get(statementId);
  } else if (monthYear) {
    statementInfo = db.prepare('SELECT * FROM statements WHERE month_year = ? LIMIT 1').get(monthYear);
  }

  return { totals, categories, transactions, staffPayments, salaryByMonth, statementInfo, monthYear, year };
}

function formatCurrency(amount) {
  return `RM ${Math.abs(amount).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatMonthYear(my) {
  if (!my) return 'All Time';
  const [year, month] = my.split('-');
  const months = ['', 'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  return `${months[parseInt(month)]} ${year}`;
}

// POST /api/reports/pdf
router.post('/pdf', (req, res, next) => {
  try {
    const { month_year, year, statement_id } = req.body;
    const data = getReportData(month_year, year, statement_id);
    let periodLabel = formatMonthYear(month_year);
    if (statement_id && data.statementInfo?.bank_name) {
      periodLabel = `${periodLabel} — ${data.statementInfo.bank_name}`;
    }

    const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition',
      `attachment; filename=WAN_Advertising_Report_${month_year || 'all'}.pdf`);

    doc.pipe(res);

    // --- COVER / HEADER (letterhead: logo on the left, company name on the right) ---
    const headerTop = doc.y;
    let textX = 50; // where the company name starts; shifts right when a logo exists
    try {
      const assetsDir = path.join(__dirname, '..', 'assets');
      const logoPath = ['logo.png', 'logo.jpg', 'logo.jpeg']
        .map((f) => path.join(assetsDir, f))
        .find((p) => fs.existsSync(p));
      if (logoPath) {
        const boxW = 72, boxH = 72, pad = 9;
        // The logo has white parts that vanish on white paper, so sit it on a
        // dark rounded badge to make it visible.
        doc.roundedRect(50, headerTop, boxW, boxH, 10).fill('#1a1c1c');
        doc.image(logoPath, 50 + pad, headerTop + pad, {
          fit: [boxW - 2 * pad, boxH - 2 * pad], align: 'center', valign: 'center',
        });
        doc.fillColor('#000000'); // reset fill for the text that follows
        textX = 50 + boxW + 16;
      }
    } catch (e) {
      // Unreadable image — just skip the logo, don't break the report.
    }

    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(22)
      .text('WAN ADVERTISING', textX, headerTop + 12, { width: 545 - textX });
    doc.font('Helvetica').fontSize(14)
      .text('Financial Statement Report', textX, doc.y, { width: 545 - textX });

    // Drop below whichever is taller — the logo or the text.
    doc.y = Math.max(doc.y, headerTop + 72) + 6;
    doc.fontSize(12).text(`Period: ${periodLabel}`, 50, doc.y, { align: 'center', width: 495 });
    doc.moveDown(0.3);
    doc.fontSize(9).fillColor('#666666')
      .text(`Generated: ${new Date().toLocaleDateString('en-MY')}`, 50, doc.y, { align: 'center', width: 495 });
    doc.fillColor('#000000');

    // Divider
    doc.moveDown(1);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#333333');
    doc.moveDown(1);

    // --- SUMMARY ---
    // Note: section titles are drawn with an explicit x (left margin) and full
    // width, otherwise they inherit the x-position of the previous table's last
    // cell and end up indented or pushed to the right.
    doc.fontSize(16).font('Helvetica-Bold').text('Financial Summary', 50, doc.y, { width: 495 });
    doc.moveDown(0.5);

    const summaryData = [
      ['Total Income (Credits)', formatCurrency(data.totals.total_income)],
      ['Total Expenses (Debits)', formatCurrency(data.totals.total_expenses)],
      ['Net Position', formatCurrency(data.totals.total_income - data.totals.total_expenses)],
      ['Total Transactions', String(data.totals.total_transactions)],
    ];

    if (data.statementInfo) {
      summaryData.push(
        ['Opening Balance', formatCurrency(data.statementInfo.opening_balance || 0)],
        ['Closing Balance', formatCurrency(data.statementInfo.closing_balance || 0)]
      );
    }

    doc.fontSize(11).font('Helvetica');
    for (const [label, value] of summaryData) {
      doc.text(`${label}:`, 70, doc.y, { continued: true, width: 250 });
      doc.font('Helvetica-Bold').text(`  ${value}`, { align: 'right', width: 200 });
      doc.font('Helvetica');
      doc.moveDown(0.3);
    }

    // --- EXPENSE BREAKDOWN BY CATEGORY ---
    doc.moveDown(1);
    doc.fontSize(16).font('Helvetica-Bold').text('Expense Breakdown by Category', 50, doc.y, { width: 495 });
    doc.moveDown(0.5);

    // Build a DEBIT-only breakdown so amounts reconcile exactly to Total Expenses,
    // plus an "Uncategorized" bucket for debits that have no category yet.
    const totalExpenses = data.totals.total_expenses || 0;
    const expenseMap = new Map();
    const uncatExp = { amount: 0, count: 0 };
    for (const tx of data.transactions) {
      if (tx.transaction_type !== 'DEBIT') continue;
      if (tx.category_name) {
        const e = expenseMap.get(tx.category_name) || { amount: 0, count: 0 };
        e.amount += tx.amount; e.count += 1;
        expenseMap.set(tx.category_name, e);
      } else {
        uncatExp.amount += tx.amount; uncatExp.count += 1;
      }
    }
    const expenseRows = [...expenseMap.entries()]
      .map(([name, e]) => ({ name, ...e }))
      .sort((a, b) => b.amount - a.amount);
    if (uncatExp.amount > 0) expenseRows.push({ name: 'Uncategorized', ...uncatExp, isUncat: true });

    const pct = (amt) => totalExpenses > 0 ? `${((amt / totalExpenses) * 100).toFixed(1)}%` : '-';

    // Columns: Category | Transactions | Amount (RM) | %
    const COL = { cat: 60, txn: 235, amt: 310, pct: 435 };
    const tableTop = doc.y;
    doc.fontSize(10).font('Helvetica-Bold');
    doc.text('Category', COL.cat, tableTop, { width: 175 });
    doc.text('Transactions', COL.txn, tableTop, { width: 75, align: 'center' });
    doc.text('Amount (RM)', COL.amt, tableTop, { width: 120, align: 'right' });
    doc.text('%', COL.pct, tableTop, { width: 100, align: 'right' });
    doc.moveTo(50, doc.y + 3).lineTo(545, doc.y + 3).stroke('#cccccc');
    doc.moveDown(0.5);

    doc.font('Helvetica').fontSize(10);
    for (const row of expenseRows) {
      const rowH = Math.max(doc.heightOfString(row.name, { width: 175 }), doc.currentLineHeight());
      if (doc.y + rowH > 730) doc.addPage();
      const y = doc.y;
      if (row.isUncat) doc.fillColor('#888888');
      doc.text(row.name, COL.cat, y, { width: 175 });
      doc.text(String(row.count), COL.txn, y, { width: 75, align: 'center' });
      doc.text(formatCurrency(row.amount), COL.amt, y, { width: 120, align: 'right' });
      doc.text(pct(row.amount), COL.pct, y, { width: 100, align: 'right' });
      if (row.isUncat) doc.fillColor('#000000');
      doc.y = y + rowH + 4;
    }

    // Total row — reconciles to Total Expenses (100%)
    const totalCount = expenseRows.reduce((s, r) => s + r.count, 0);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#cccccc');
    doc.moveDown(0.3);
    const totY = doc.y;
    doc.font('Helvetica-Bold');
    doc.text('Total Expenses', COL.cat, totY, { width: 175 });
    doc.text(String(totalCount), COL.txn, totY, { width: 75, align: 'center' });
    doc.text(formatCurrency(totalExpenses), COL.amt, totY, { width: 120, align: 'right' });
    doc.text(totalExpenses > 0 ? '100.0%' : '-', COL.pct, totY, { width: 100, align: 'right' });
    doc.font('Helvetica');
    doc.y = totY + doc.currentLineHeight();

    // --- STAFF PAYROLL (two views) ---
    // Reusable staff table: name | payments | total. Used for both the cash-out
    // view (paid this month) and the salary-for-month view (earned this month).
    const renderStaffTable = (title, subtitle, rows) => {
      doc.moveDown(1);
      if (doc.y > 640) doc.addPage();
      doc.fontSize(16).font('Helvetica-Bold').text(title, 50, doc.y, { width: 495 });
      if (subtitle) {
        doc.fontSize(9).font('Helvetica').fillColor('#666666').text(subtitle, 50, doc.y + 2, { width: 495 });
        doc.fillColor('#000000');
      }
      doc.moveDown(0.5);

      const spTop = doc.y;
      doc.fontSize(10).font('Helvetica-Bold');
      doc.text('Staff Name', 60, spTop, { width: 200 });
      doc.text('Payments', 260, spTop, { width: 80, align: 'center' });
      doc.text('Total (RM)', 360, spTop, { width: 120, align: 'right' });
      doc.moveTo(50, doc.y + 3).lineTo(545, doc.y + 3).stroke('#cccccc');
      doc.moveDown(0.5);

      doc.font('Helvetica').fontSize(10);
      let total = 0;
      for (const sp of rows) {
        // Long staff names wrap to 2 lines; grow the row so the next name
        // doesn't overlap the wrapped one.
        const rowH = Math.max(doc.heightOfString(sp.staff_name, { width: 200 }), doc.currentLineHeight());
        if (doc.y + rowH > 730) doc.addPage();
        const y = doc.y;
        doc.text(sp.staff_name, 60, y, { width: 200 });
        doc.text(String(sp.payments), 260, y, { width: 80, align: 'center' });
        doc.text(formatCurrency(sp.total_paid), 360, y, { width: 120, align: 'right' });
        total += sp.total_paid;
        doc.y = y + rowH + 4;
      }

      doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#cccccc');
      doc.moveDown(0.3);
      const ty = doc.y;
      doc.font('Helvetica-Bold');
      doc.text(`Total (${rows.length} staff)`, 60, ty, { width: 280 });
      doc.text(formatCurrency(total), 360, ty, { width: 120, align: 'right' });
      doc.font('Helvetica');
      doc.y = ty + doc.currentLineHeight();
    };

    const monthLbl = formatMonthYear(data.monthYear);

    // Cash view — what actually left the bank during the selected period.
    if (data.staffPayments.length > 0) {
      renderStaffTable(
        'Staff Payments (Cash Out)',
        `Money actually paid to staff during ${monthLbl}.`,
        data.staffPayments
      );
    }

    // Salary-for-month view — each person's salary FOR the selected month, pulling
    // the advance (paid this month) together with the balance (paid next month).
    if (data.salaryByMonth && data.salaryByMonth.length > 0) {
      renderStaffTable(
        `Salary For ${monthLbl}`,
        `Salary earned for ${monthLbl} (advance + balance combined, grouped by the month it is for).`,
        data.salaryByMonth
      );
    }

    // --- TRANSACTION LISTING ---
    doc.addPage();
    doc.fontSize(16).font('Helvetica-Bold').text('Transaction Listing');
    doc.moveDown(0.5);

    // Table header
    doc.fontSize(8).font('Helvetica-Bold');
    let hY = doc.y;
    doc.text('Date', 50, hY, { width: 60 });
    doc.text('Merchant', 110, hY, { width: 180 });
    doc.text('Type', 290, hY, { width: 45 });
    doc.text('Category', 335, hY, { width: 90 });
    doc.text('Amount (RM)', 430, hY, { width: 80, align: 'right' });
    doc.moveTo(50, doc.y + 3).lineTo(545, doc.y + 3).stroke('#cccccc');
    doc.moveDown(0.4);

    doc.font('Helvetica').fontSize(8);
    for (const tx of data.transactions) {
      if (doc.y > 740) {
        doc.addPage();
        // Repeat header
        doc.fontSize(8).font('Helvetica-Bold');
        hY = doc.y;
        doc.text('Date', 50, hY, { width: 60 });
        doc.text('Merchant', 110, hY, { width: 180 });
        doc.text('Type', 290, hY, { width: 45 });
        doc.text('Category', 335, hY, { width: 90 });
        doc.text('Amount (RM)', 430, hY, { width: 80, align: 'right' });
        doc.moveTo(50, doc.y + 3).lineTo(545, doc.y + 3).stroke('#cccccc');
        doc.moveDown(0.4);
        doc.font('Helvetica').fontSize(8);
      }

      const y = doc.y;
      // Fit each value to its column with an ellipsis if too long, instead of
      // chopping at a fixed character count (which cut names off mid-word).
      doc.text(tx.transaction_date, 50, y, { width: 60, lineBreak: false });
      doc.text(tx.merchant_name || '', 110, y, { width: 175, lineBreak: false, ellipsis: true });
      doc.text(tx.transaction_type, 290, y, { width: 45, lineBreak: false });
      doc.text(tx.category_name || 'Uncategorized', 335, y, { width: 90, lineBreak: false, ellipsis: true });
      doc.text(formatCurrency(tx.amount), 430, y, { width: 80, align: 'right', lineBreak: false });
      doc.y = y + doc.currentLineHeight() + 2;
    }

    // --- FOOTER ---
    doc.moveDown(2);
    doc.fontSize(9).fillColor('#666666');
    doc.text('This report is generated for internal use and LHDN tax compliance purposes.', 50, doc.y, { align: 'center', width: 495 });
    doc.text('WAN Advertising - All Rights Reserved', 50, doc.y, { align: 'center', width: 495 });
    doc.fillColor('#000000');

    doc.end();
  } catch (err) {
    next(err);
  }
});

// POST /api/reports/excel
router.post('/excel', async (req, res, next) => {
  try {
    const { month_year, year, statement_id } = req.body;
    const data = getReportData(month_year, year, statement_id);
    let periodLabel = formatMonthYear(month_year);
    if (statement_id && data.statementInfo?.bank_name) {
      periodLabel = `${periodLabel} — ${data.statementInfo.bank_name}`;
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'WAN Advertising';

    // --- Summary Sheet ---
    const summarySheet = workbook.addWorksheet('Summary');
    summarySheet.columns = [
      { header: 'Item', key: 'item', width: 30 },
      { header: 'Value', key: 'value', width: 25 },
    ];

    summarySheet.addRow({ item: 'WAN ADVERTISING', value: '' });
    summarySheet.addRow({ item: `Period: ${periodLabel}`, value: '' });
    summarySheet.addRow({});
    summarySheet.addRow({ item: 'Total Income', value: data.totals.total_income });
    summarySheet.addRow({ item: 'Total Expenses', value: data.totals.total_expenses });
    summarySheet.addRow({ item: 'Net Position', value: data.totals.total_income - data.totals.total_expenses });
    summarySheet.addRow({ item: 'Total Transactions', value: data.totals.total_transactions });

    // Format currency cells
    for (let i = 4; i <= 6; i++) {
      summarySheet.getRow(i).getCell(2).numFmt = '#,##0.00';
    }

    // --- Category Breakdown Sheet ---
    const catSheet = workbook.addWorksheet('Categories');
    catSheet.columns = [
      { header: 'Category', key: 'category', width: 25 },
      { header: 'Transactions', key: 'count', width: 15 },
      { header: 'Total (RM)', key: 'total', width: 20 },
    ];

    for (const cat of data.categories) {
      const row = catSheet.addRow({
        category: cat.category_name,
        count: cat.count,
        total: cat.total_amount,
      });
      row.getCell(3).numFmt = '#,##0.00';
    }

    // Style header rows
    catSheet.getRow(1).font = { bold: true };
    catSheet.getRow(1).fill = {
      type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8E8E8' },
    };

    // --- Staff Sheet ---
    if (data.staffPayments.length > 0) {
      const staffSheet = workbook.addWorksheet('Staff Payroll');
      staffSheet.columns = [
        { header: 'Staff Name', key: 'name', width: 30 },
        { header: 'Payments', key: 'payments', width: 12 },
        { header: 'Total (RM)', key: 'total', width: 20 },
      ];

      for (const sp of data.staffPayments) {
        const row = staffSheet.addRow({
          name: sp.staff_name,
          payments: sp.payments,
          total: sp.total_paid,
        });
        row.getCell(3).numFmt = '#,##0.00';
      }

      staffSheet.getRow(1).font = { bold: true };
      staffSheet.getRow(1).fill = {
        type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8E8E8' },
      };
    }

    // --- Transactions Sheet ---
    const txSheet = workbook.addWorksheet('Transactions');
    txSheet.columns = [
      { header: 'Date', key: 'date', width: 12 },
      { header: 'Merchant', key: 'merchant', width: 35 },
      { header: 'Type', key: 'type', width: 10 },
      { header: 'Amount (RM)', key: 'amount', width: 15 },
      { header: 'Category', key: 'category', width: 20 },
      { header: 'Status', key: 'status', width: 15 },
      { header: 'Reference', key: 'ref', width: 20 },
      { header: 'Notes', key: 'notes', width: 30 },
    ];

    for (const tx of data.transactions) {
      const row = txSheet.addRow({
        date: tx.transaction_date,
        merchant: tx.merchant_name,
        type: tx.transaction_type,
        amount: tx.amount,
        category: tx.category_name || 'Uncategorized',
        status: tx.status,
        ref: tx.reference_no || '',
        notes: tx.notes || '',
      });
      row.getCell(4).numFmt = '#,##0.00';
    }

    txSheet.getRow(1).font = { bold: true };
    txSheet.getRow(1).fill = {
      type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8E8E8' },
    };

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition',
      `attachment; filename=WAN_Advertising_Report_${month_year || 'all'}.xlsx`);

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    next(err);
  }
});

export default router;
