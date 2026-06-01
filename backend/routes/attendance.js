import { Router } from 'express';
import { getDb } from '../database.js';

const router = Router();

// POST /api/payroll/attendance - Record single attendance
router.post('/', (req, res, next) => {
  try {
    const db = getDb();
    const { staff_id, date, status, check_in, check_out, leave_type, notes, created_by } = req.body;

    if (!staff_id || !date || !status) {
      return res.status(400).json({ success: false, error: 'staff_id, date, and status are required' });
    }

    const validStatuses = ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, error: `status must be one of: ${validStatuses.join(', ')}` });
    }

    // Check if record exists (for upsert)
    const existing = db.prepare('SELECT id FROM attendance_records WHERE staff_id = ? AND date = ?').get(staff_id, date);

    if (existing) {
      db.prepare(`
        UPDATE attendance_records SET status = ?, check_in = ?, check_out = ?, leave_type = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
        WHERE staff_id = ? AND date = ?
      `).run(status, check_in || null, check_out || null, leave_type || null, notes || null, staff_id, date);
    } else {
      db.prepare(`
        INSERT INTO attendance_records (staff_id, date, status, check_in, check_out, leave_type, notes, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(staff_id, date, status, check_in || null, check_out || null, leave_type || null, notes || null, created_by || 'admin');
    }

    // If ON_LEAVE with leave_type and it's a new insert, increment used balance
    if (status === 'ON_LEAVE' && leave_type && !existing) {
      const year = new Date(date).getFullYear();
      const bal = db.prepare('SELECT id FROM leave_balance WHERE staff_id = ? AND year = ? AND leave_type = ?').get(staff_id, year, leave_type);
      if (bal) {
        db.prepare('UPDATE leave_balance SET used = used + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(bal.id);
      }
    }

    const created = db.prepare('SELECT * FROM attendance_records WHERE staff_id = ? AND date = ?').get(staff_id, date);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

// POST /api/payroll/attendance/bulk - Bulk attendance
router.post('/bulk', (req, res, next) => {
  try {
    const db = getDb();
    const { date, records: staffRecords } = req.body;

    if (!date || !Array.isArray(staffRecords) || staffRecords.length === 0) {
      return res.status(400).json({ success: false, error: 'date and records array are required' });
    }

    const results = [];
    const bulkInsert = db.transaction(() => {
      for (const record of staffRecords) {
        const { staff_id, status, leave_type } = record;
        if (!staff_id || !status) {
          results.push({ staff_id, error: 'staff_id and status required' });
          continue;
        }

        const existing = db.prepare('SELECT id FROM attendance_records WHERE staff_id = ? AND date = ?').get(staff_id, date);

        if (existing) {
          db.prepare(`
            UPDATE attendance_records SET status = ?, leave_type = ?, updated_at = CURRENT_TIMESTAMP
            WHERE staff_id = ? AND date = ?
          `).run(status, leave_type || null, staff_id, date);
        } else {
          db.prepare(`
            INSERT INTO attendance_records (staff_id, date, status, leave_type, created_by)
            VALUES (?, ?, ?, ?, 'admin')
          `).run(staff_id, date, status, leave_type || null);

          if (status === 'ON_LEAVE' && leave_type) {
            const year = new Date(date).getFullYear();
            const bal = db.prepare('SELECT id FROM leave_balance WHERE staff_id = ? AND year = ? AND leave_type = ?').get(staff_id, year, leave_type);
            if (bal) {
              db.prepare('UPDATE leave_balance SET used = used + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(bal.id);
            }
          }
        }

        results.push({ staff_id, success: true });
      }
    });

    bulkInsert();

    res.json({ success: true, message: `Bulk attendance processed for ${results.filter(r => r.success).length} staff`, results });
  } catch (err) {
    next(err);
  }
});

// GET /api/payroll/attendance
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const { staff_id, month, date: singleDate } = req.query;

    let where = [];
    let params = [];

    if (staff_id) {
      where.push('a.staff_id = ?');
      params.push(staff_id);
    }
    if (month) {
      where.push("a.date LIKE ?");
      params.push(`${month}%`);
    }
    if (singleDate) {
      where.push('a.date = ?');
      params.push(singleDate);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const records = db.prepare(`
      SELECT a.*, s.name as staff_name, s.employee_id
      FROM attendance_records a
      JOIN staff s ON s.id = a.staff_id
      ${whereClause}
      ORDER BY a.date DESC, s.name ASC
    `).all(...params);

    res.json({ success: true, data: records });
  } catch (err) {
    next(err);
  }
});

// PUT /api/payroll/attendance/:id
router.put('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const { status, check_in, check_out, leave_type, notes } = req.body;

    const current = db.prepare('SELECT * FROM attendance_records WHERE id = ?').get(req.params.id);
    if (!current) {
      return res.status(404).json({ success: false, error: 'Attendance record not found' });
    }

    db.prepare(`
      UPDATE attendance_records SET status = ?, check_in = ?, check_out = ?, leave_type = ?, notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `).run(
      status || current.status,
      check_in !== undefined ? check_in : current.check_in,
      check_out !== undefined ? check_out : current.check_out,
      leave_type !== undefined ? leave_type : current.leave_type,
      notes !== undefined ? notes : current.notes,
      req.params.id,
    );

    const updated = db.prepare('SELECT * FROM attendance_records WHERE id = ?').get(req.params.id);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/payroll/attendance/:id
router.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const record = db.prepare('SELECT * FROM attendance_records WHERE id = ?').get(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, error: 'Attendance record not found' });
    }

    // If was ON_LEAVE, restore leave balance
    if (record.status === 'ON_LEAVE' && record.leave_type) {
      const year = new Date(record.date).getFullYear();
      db.prepare(
        'UPDATE leave_balance SET used = MAX(0, used - 1), updated_at = CURRENT_TIMESTAMP WHERE staff_id = ? AND year = ? AND leave_type = ?'
      ).run(record.staff_id, year, record.leave_type);
    }

    db.prepare('DELETE FROM attendance_records WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'Attendance record deleted' });
  } catch (err) {
    next(err);
  }
});

export default router;
