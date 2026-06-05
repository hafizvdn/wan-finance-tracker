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

function getReportData(monthYear, year) {
  const db = getDb();
  let dateFilter = '';
  let params = [];

  if (monthYear) {
    dateFilter = "WHERE strftime('%Y-%m', t.transaction_date) = ?";
    params = [monthYear];
  } else if (year) {
    dateFilter = "WHERE strftime('%Y', t.transaction_date) = ?";
    params = [year];
  }

  const catDateFilter = monthYear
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

  const staffPayments = db.prepare(`
    SELECT t.merchant_name as staff_name, SUM(t.amount) as total_paid, COUNT(*) as payments
    FROM transactions t
    JOIN categories c ON t.category_id = c.id
    WHERE c.is_staff_related = 1 ${catDateFilter ? catDateFilter.replace('AND ', 'AND ') : ''}
    GROUP BY t.merchant_name
    ORDER BY total_paid DESC
  `).all(...params);

  let statementInfo = null;
  if (monthYear) {
    statementInfo = db.prepare('SELECT * FROM statements WHERE month_year = ? LIMIT 1').get(monthYear);
  }

  return { totals, categories, transactions, staffPayments, statementInfo, monthYear, year };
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
    const { month_year, year } = req.body;
    const data = getReportData(month_year, year);
    const periodLabel = formatMonthYear(month_year);

    const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition',
      `attachment; filename=WAN_Advertising_Report_${month_year || 'all'}.pdf`);

    doc.pipe(res);

    // --- COVER / HEADER ---
    doc.fontSize(22).font('Helvetica-Bold').text('WAN ADVERTISING SDN BHD', { align: 'center' });
    doc.fontSize(14).font('Helvetica').text('Financial Statement Report', { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(12).text(`Period: ${periodLabel}`, { align: 'center' });
    doc.moveDown(0.3);
    doc.fontSize(9).fillColor('#666666')
      .text(`Generated: ${new Date().toLocaleDateString('en-MY')}`, { align: 'center' });
    doc.fillColor('#000000');

    // Divider
    doc.moveDown(1);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#333333');
    doc.moveDown(1);

    // --- SUMMARY ---
    doc.fontSize(16).font('Helvetica-Bold').text('Financial Summary');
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
    doc.fontSize(16).font('Helvetica-Bold').text('Expense Breakdown by Category');
    doc.moveDown(0.5);

    // Table header
    const tableTop = doc.y;
    doc.fontSize(10).font('Helvetica-Bold');
    doc.text('Category', 60, tableTop, { width: 200 });
    doc.text('Transactions', 260, tableTop, { width: 80, align: 'center' });
    doc.text('Amount (RM)', 360, tableTop, { width: 120, align: 'right' });
    doc.moveTo(50, doc.y + 3).lineTo(545, doc.y + 3).stroke('#cccccc');
    doc.moveDown(0.5);

    doc.font('Helvetica').fontSize(10);
    for (const cat of data.categories) {
      if (doc.y > 720) {
        doc.addPage();
      }
      const y = doc.y;
      doc.text(cat.category_name, 60, y, { width: 200 });
      doc.text(String(cat.count), 260, y, { width: 80, align: 'center' });
      doc.text(formatCurrency(cat.total_amount), 360, y, { width: 120, align: 'right' });
      doc.moveDown(0.4);
    }

    // --- STAFF PAYROLL SUMMARY ---
    if (data.staffPayments.length > 0) {
      doc.moveDown(1);
      if (doc.y > 650) doc.addPage();

      doc.fontSize(16).font('Helvetica-Bold').text('Staff Payroll Summary');
      doc.moveDown(0.5);

      const spTop = doc.y;
      doc.fontSize(10).font('Helvetica-Bold');
      doc.text('Staff Name', 60, spTop, { width: 200 });
      doc.text('Payments', 260, spTop, { width: 80, align: 'center' });
      doc.text('Total (RM)', 360, spTop, { width: 120, align: 'right' });
      doc.moveTo(50, doc.y + 3).lineTo(545, doc.y + 3).stroke('#cccccc');
      doc.moveDown(0.5);

      doc.font('Helvetica').fontSize(10);
      let totalStaff = 0;
      for (const sp of data.staffPayments) {
        if (doc.y > 720) doc.addPage();
        const y = doc.y;
        doc.text(sp.staff_name, 60, y, { width: 200 });
        doc.text(String(sp.payments), 260, y, { width: 80, align: 'center' });
        doc.text(formatCurrency(sp.total_paid), 360, y, { width: 120, align: 'right' });
        totalStaff += sp.total_paid;
        doc.moveDown(0.4);
      }

      doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#cccccc');
      doc.moveDown(0.3);
      doc.font('Helvetica-Bold');
      doc.text(`Total Staff Payments (${data.staffPayments.length} staff)`, 60, doc.y, { width: 280 });
      doc.text(formatCurrency(totalStaff), 360, doc.y - doc.currentLineHeight(), { width: 120, align: 'right' });
      doc.font('Helvetica');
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
      doc.text(tx.transaction_date, 50, y, { width: 60 });
      doc.text((tx.merchant_name || '').substring(0, 35), 110, y, { width: 180 });
      doc.text(tx.transaction_type, 290, y, { width: 45 });
      doc.text((tx.category_name || 'Uncategorized').substring(0, 18), 335, y, { width: 90 });
      doc.text(formatCurrency(tx.amount), 430, y, { width: 80, align: 'right' });
      doc.moveDown(0.3);
    }

    // --- FOOTER ---
    doc.moveDown(2);
    doc.fontSize(9).fillColor('#666666');
    doc.text('This report is generated for internal use and LHDN tax compliance purposes.', { align: 'center' });
    doc.text('WAN Advertising Sdn Bhd - All Rights Reserved', { align: 'center' });

    doc.end();
  } catch (err) {
    next(err);
  }
});

// POST /api/reports/excel
router.post('/excel', async (req, res, next) => {
  try {
    const { month_year, year } = req.body;
    const data = getReportData(month_year, year);
    const periodLabel = formatMonthYear(month_year);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'WAN Advertising';

    // --- Summary Sheet ---
    const summarySheet = workbook.addWorksheet('Summary');
    summarySheet.columns = [
      { header: 'Item', key: 'item', width: 30 },
      { header: 'Value', key: 'value', width: 25 },
    ];

    summarySheet.addRow({ item: 'WAN ADVERTISING SDN BHD', value: '' });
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
