import { Router } from 'express';
import { getDb } from '../database.js';

const router = Router();

// GET /api/payroll/staff - List all staff
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const { status, department, search, month } = req.query;

    let where = [];
    let params = [];

    if (status && status !== 'ALL') {
      where.push('status = ?');
      params.push(status);
    } else if (!status) {
      where.push("status = 'ACTIVE'");
    }

    if (department) {
      where.push('department = ?');
      params.push(department);
    }

    if (search) {
      where.push('(name LIKE ? OR employee_id LIKE ? OR email LIKE ?)');
      const s = `%${search}%`;
      params.push(s, s, s);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const currentMonth = month || new Date().toISOString().slice(0, 7);
    const staff = db.prepare(`
      SELECT s.*,
        COALESCE((
          SELECT SUM(amount) FROM salary_advances
          WHERE staff_id = s.id
          AND status = 'GIVEN'
          AND strftime('%Y-%m', date_given) = ?
        ), 0) as total_advances
      FROM staff s ${whereClause} ORDER BY employee_id ASC
    `).all(currentMonth, ...params);

    res.json({ success: true, data: staff, total: staff.length });
  } catch (err) {
    next(err);
  }
});

// POST /api/payroll/staff - Create new staff
router.post('/', (req, res, next) => {
  try {
    const db = getDb();
    const {
      employee_id, name, ic_number, phone, email, address,
      emergency_contact, position, department, join_date, base_salary,
      bank_account_number, bank_name,
    } = req.body;

    if (!employee_id || !name || !base_salary || base_salary <= 0) {
      return res.status(400).json({
        success: false, error: 'employee_id, name, and base_salary (> 0) are required',
      });
    }

    db.prepare(`
      INSERT INTO staff (
        employee_id, name, ic_number, phone, email, address,
        emergency_contact, position, department, join_date, base_salary,
        bank_account_number, bank_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      employee_id, name, ic_number || null, phone || null, email || null, address || null,
      emergency_contact || null, position || null, department || null, join_date || null,
      base_salary, bank_account_number || null, bank_name || null,
    );

    const created = db.prepare('SELECT * FROM staff WHERE employee_id = ?').get(employee_id);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    if (err.message && err.message.includes('UNIQUE')) {
      return res.status(400).json({ success: false, error: 'Employee ID already exists' });
    }
    next(err);
  }
});

// GET /api/payroll/staff/:id - Single staff with summary
router.get('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const staff = db.prepare('SELECT * FROM staff WHERE id = ?').get(req.params.id);
    if (!staff) {
      return res.status(404).json({ success: false, error: 'Staff not found' });
    }

    const currentMonth = new Date().toISOString().slice(0, 7);
    const year = new Date().getFullYear();

    const advances = db.prepare(
      "SELECT COALESCE(SUM(amount), 0) as total FROM salary_advances WHERE staff_id = ? AND status IN ('GIVEN', 'PENDING')"
    ).get(req.params.id);

    const leave = db.prepare(
      'SELECT leave_type, allocated, used, (allocated - used) as remaining FROM leave_balance WHERE staff_id = ? AND year = ?'
    ).all(req.params.id, year);

    const recentPayroll = db.prepare(
      'SELECT month_year, status, net_salary FROM payroll_records WHERE staff_id = ? ORDER BY month_year DESC LIMIT 1'
    ).get(req.params.id);

    // Current month OT summary
    const otSummary = db.prepare(
      "SELECT COALESCE(SUM(total_hours), 0) as total_hours, COALESCE(SUM(calculated_amount), 0) as total_amount FROM overtime_records WHERE staff_id = ? AND date LIKE ?"
    ).get(req.params.id, `${currentMonth}%`);

    // Current month attendance summary
    const attendanceSummary = db.prepare(
      "SELECT status, COUNT(*) as count FROM attendance_records WHERE staff_id = ? AND date LIKE ? GROUP BY status"
    ).all(req.params.id, `${currentMonth}%`);

    res.json({
      success: true,
      data: {
        ...staff,
        current_advances: advances.total || 0,
        leave_balance: leave,
        recent_payroll: recentPayroll || null,
        current_month_ot: otSummary,
        current_month_attendance: attendanceSummary,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/payroll/staff/:id - Update staff
router.put('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const updates = req.body;
    const allowedFields = [
      'name', 'ic_number', 'phone', 'email', 'address', 'emergency_contact',
      'position', 'department', 'base_salary', 'status',
      'bank_account_number', 'bank_name', 'join_date',
    ];

    const fields = [];
    const values = [];
    for (const key of allowedFields) {
      if (updates[key] !== undefined) {
        fields.push(`${key} = ?`);
        values.push(updates[key]);
      }
    }

    if (fields.length === 0) {
      return res.status(400).json({ success: false, error: 'No valid fields to update' });
    }

    fields.push('updated_at = CURRENT_TIMESTAMP');
    values.push(req.params.id);

    db.prepare(`UPDATE staff SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    const updated = db.prepare('SELECT * FROM staff WHERE id = ?').get(req.params.id);

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/payroll/staff/:id - Soft delete
router.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    db.prepare("UPDATE staff SET status = 'INACTIVE', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(req.params.id);
    res.json({ success: true, message: 'Staff set to INACTIVE' });
  } catch (err) {
    next(err);
  }
});

export default router;
