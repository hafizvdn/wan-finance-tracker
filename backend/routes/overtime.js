import { Router } from 'express';
import { getDb } from '../database.js';

const router = Router();

// POST /api/payroll/overtime - Record OT
router.post('/', (req, res, next) => {
  try {
    const db = getDb();
    const { staff_id, date, start_time, end_time, total_hours, multiplier = 1.5, notes } = req.body;

    if (!staff_id || !date || !total_hours || total_hours <= 0 || total_hours > 24) {
      return res.status(400).json({ success: false, error: 'staff_id, date, and valid total_hours (0-24) are required' });
    }

    const validMultipliers = [1.5, 2.0, 3.0];
    if (!validMultipliers.includes(Number(multiplier))) {
      return res.status(400).json({ success: false, error: `multiplier must be one of: ${validMultipliers.join(', ')}` });
    }

    const staff = db.prepare('SELECT base_salary FROM staff WHERE id = ?').get(staff_id);
    if (!staff) {
      return res.status(404).json({ success: false, error: 'Staff not found' });
    }

    // Get working days for the month
    const monthYear = date.slice(0, 7);
    const config = db.prepare('SELECT working_days FROM payroll_config WHERE month_year = ?').get(monthYear);
    const workingDays = config ? config.working_days : 26;

    const dailyRate = staff.base_salary / workingDays;
    const hourlyRate = dailyRate / 8;
    const calculatedAmount = Math.round(total_hours * hourlyRate * Number(multiplier) * 100) / 100;

    const result = db.prepare(`
      INSERT INTO overtime_records (staff_id, date, start_time, end_time, total_hours, multiplier, calculated_amount, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(staff_id, date, start_time || '', end_time || '', total_hours, Number(multiplier), calculatedAmount, notes || null);

    const created = db.prepare('SELECT * FROM overtime_records WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

// GET /api/payroll/overtime
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const { staff_id, month } = req.query;

    let where = [];
    let params = [];

    if (staff_id) {
      where.push('o.staff_id = ?');
      params.push(staff_id);
    }
    if (month) {
      where.push("o.date LIKE ?");
      params.push(`${month}%`);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const records = db.prepare(`
      SELECT o.*, s.name as staff_name, s.employee_id
      FROM overtime_records o
      JOIN staff s ON s.id = o.staff_id
      ${whereClause}
      ORDER BY o.date DESC
    `).all(...params);

    const totalHours = records.reduce((sum, r) => sum + (r.total_hours || 0), 0);
    const totalAmount = records.reduce((sum, r) => sum + (r.calculated_amount || 0), 0);

    res.json({
      success: true,
      data: records,
      summary: { total_hours: totalHours, total_amount: Math.round(totalAmount * 100) / 100, record_count: records.length },
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/payroll/overtime/:id
router.put('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const { total_hours, multiplier, notes } = req.body;

    const current = db.prepare('SELECT * FROM overtime_records WHERE id = ?').get(req.params.id);
    if (!current) {
      return res.status(404).json({ success: false, error: 'OT record not found' });
    }

    // Recalculate amount
    const staff = db.prepare('SELECT base_salary FROM staff WHERE id = ?').get(current.staff_id);
    const monthYear = current.date.slice(0, 7);
    const config = db.prepare('SELECT working_days FROM payroll_config WHERE month_year = ?').get(monthYear);
    const workingDays = config ? config.working_days : 26;
    const dailyRate = staff.base_salary / workingDays;
    const hourlyRate = dailyRate / 8;

    const newHours = total_hours || current.total_hours;
    const newMultiplier = multiplier ? Number(multiplier) : current.multiplier;
    const calculatedAmount = Math.round(newHours * hourlyRate * newMultiplier * 100) / 100;

    db.prepare(`
      UPDATE overtime_records SET total_hours = ?, multiplier = ?, calculated_amount = ?, notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `).run(newHours, newMultiplier, calculatedAmount, notes !== undefined ? notes : current.notes, req.params.id);

    const updated = db.prepare('SELECT * FROM overtime_records WHERE id = ?').get(req.params.id);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/payroll/overtime/:id
router.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const record = db.prepare('SELECT * FROM overtime_records WHERE id = ?').get(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, error: 'OT record not found' });
    }
    db.prepare('DELETE FROM overtime_records WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'OT record deleted' });
  } catch (err) {
    next(err);
  }
});

export default router;
