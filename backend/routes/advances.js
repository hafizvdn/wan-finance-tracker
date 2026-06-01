import { Router } from 'express';
import { getDb } from '../database.js';

const router = Router();

// POST /api/payroll/advances - Create advance
router.post('/', (req, res, next) => {
  try {
    const db = getDb();
    const { staff_id, amount, date_requested, status = 'PENDING', notes } = req.body;

    if (!staff_id || !amount || amount <= 0) {
      return res.status(400).json({ success: false, error: 'staff_id and valid amount are required' });
    }

    const staff = db.prepare('SELECT * FROM staff WHERE id = ?').get(staff_id);
    if (!staff) {
      return res.status(404).json({ success: false, error: 'Staff not found' });
    }

    // Check advance limit (50% of base salary)
    if (amount > staff.base_salary * 0.5) {
      return res.status(400).json({ success: false, error: `Advance cannot exceed 50% of base salary (RM ${(staff.base_salary * 0.5).toFixed(2)})` });
    }

    let transaction_id = null;
    const dateGiven = status === 'GIVEN' ? (date_requested || new Date().toISOString().slice(0, 10)) : null;

    // If status is GIVEN, create Finance transaction immediately
    if (status === 'GIVEN') {
      // Find the "Salary Advance" category
      const advCat = db.prepare("SELECT id FROM categories WHERE category_name = 'Salary Advance'").get();
      const categoryId = advCat ? advCat.id : null;

      // We need a statement_id. Find or create a system statement for this month.
      const monthYear = (date_requested || new Date().toISOString().slice(0, 10)).slice(0, 7);
      let systemStmt = db.prepare("SELECT id FROM statements WHERE bank_name = 'SYSTEM' AND month_year = ?").get(monthYear);

      if (!systemStmt) {
        db.prepare(`
          INSERT INTO statements (file_name, month_year, bank_name, status) VALUES (?, ?, 'SYSTEM', 'PROCESSED')
        `).run('System Generated', monthYear);
        systemStmt = db.prepare("SELECT id FROM statements WHERE bank_name = 'SYSTEM' AND month_year = ?").get(monthYear);
      }

      const txResult = db.prepare(`
        INSERT INTO transactions (statement_id, transaction_date, merchant_name, description, transaction_type, amount, category_id, status, notes, reference_type, reference_id)
        VALUES (?, ?, ?, ?, 'DEBIT', ?, ?, 'CATEGORIZED', ?, 'salary_advance', NULL)
      `).run(
        systemStmt.id,
        dateGiven,
        `Salary Advance - ${staff.name}`,
        `Advance payment to ${staff.name} (${staff.employee_id})`,
        amount,
        categoryId,
        notes || `Salary advance to ${staff.name}`,
      );

      transaction_id = txResult.lastInsertRowid;
    }

    const result = db.prepare(`
      INSERT INTO salary_advances (staff_id, amount, date_requested, date_given, status, notes, transaction_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      staff_id, amount,
      date_requested || new Date().toISOString().slice(0, 10),
      dateGiven, status, notes || null, transaction_id,
    );

    // Update the reference_id on the transaction if we created one
    if (transaction_id) {
      db.prepare('UPDATE transactions SET reference_id = ? WHERE id = ?').run(result.lastInsertRowid, transaction_id);
    }

    const created = db.prepare('SELECT * FROM salary_advances WHERE id = ?').get(result.lastInsertRowid);

    res.status(201).json({
      success: true,
      data: created,
      transaction_created: !!transaction_id,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/payroll/advances
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const { staff_id, status, month } = req.query;

    let where = [];
    let params = [];

    if (staff_id) {
      where.push('sa.staff_id = ?');
      params.push(staff_id);
    }
    if (status) {
      where.push('sa.status = ?');
      params.push(status);
    }
    if (month) {
      where.push("sa.date_requested LIKE ?");
      params.push(`${month}%`);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const records = db.prepare(`
      SELECT sa.*, s.name as staff_name, s.employee_id
      FROM salary_advances sa
      JOIN staff s ON s.id = sa.staff_id
      ${whereClause}
      ORDER BY sa.date_requested DESC
    `).all(...params);

    const totalGiven = records.filter(r => ['GIVEN', 'DEDUCTED'].includes(r.status)).reduce((s, r) => s + r.amount, 0);
    const totalDeducted = records.filter(r => r.status === 'DEDUCTED').reduce((s, r) => s + r.amount, 0);
    const pending = records.filter(r => ['PENDING', 'APPROVED', 'GIVEN'].includes(r.status)).reduce((s, r) => s + r.amount, 0);

    res.json({
      success: true,
      data: records,
      summary: { total_given: totalGiven, total_deducted: totalDeducted, pending },
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/payroll/advances/:id - Update advance status
router.put('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const { status, notes } = req.body;

    const current = db.prepare('SELECT * FROM salary_advances WHERE id = ?').get(req.params.id);
    if (!current) {
      return res.status(404).json({ success: false, error: 'Advance not found' });
    }

    let transaction_id = current.transaction_id;

    // If transitioning to GIVEN and no transaction yet, create one
    if (status === 'GIVEN' && !transaction_id) {
      const staff = db.prepare('SELECT * FROM staff WHERE id = ?').get(current.staff_id);
      const advCat = db.prepare("SELECT id FROM categories WHERE category_name = 'Salary Advance'").get();
      const categoryId = advCat ? advCat.id : null;
      const today = new Date().toISOString().slice(0, 10);
      const monthYear = today.slice(0, 7);

      let systemStmt = db.prepare("SELECT id FROM statements WHERE bank_name = 'SYSTEM' AND month_year = ?").get(monthYear);
      if (!systemStmt) {
        db.prepare("INSERT INTO statements (file_name, month_year, bank_name, status) VALUES ('System Generated', ?, 'SYSTEM', 'PROCESSED')").run(monthYear);
        systemStmt = db.prepare("SELECT id FROM statements WHERE bank_name = 'SYSTEM' AND month_year = ?").get(monthYear);
      }

      const txResult = db.prepare(`
        INSERT INTO transactions (statement_id, transaction_date, merchant_name, description, transaction_type, amount, category_id, status, notes, reference_type, reference_id)
        VALUES (?, ?, ?, ?, 'DEBIT', ?, ?, 'CATEGORIZED', ?, 'salary_advance', ?)
      `).run(
        systemStmt.id, today,
        `Salary Advance - ${staff.name}`,
        `Advance to ${staff.name} (${staff.employee_id})`,
        current.amount, categoryId,
        notes || `Salary advance to ${staff.name}`,
        req.params.id,
      );

      transaction_id = txResult.lastInsertRowid;
    }

    db.prepare(`
      UPDATE salary_advances SET status = ?, notes = ?, transaction_id = ?,
        date_given = CASE WHEN ? = 'GIVEN' AND date_given IS NULL THEN date('now') ELSE date_given END,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      status || current.status,
      notes !== undefined ? notes : current.notes,
      transaction_id,
      status || current.status,
      req.params.id,
    );

    const updated = db.prepare('SELECT * FROM salary_advances WHERE id = ?').get(req.params.id);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
