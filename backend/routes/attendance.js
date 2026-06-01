import { Router } from 'express';
import { getDb } from '../database.js';
import { countWorkingDays } from '../utils/workSchedule.js';

const router = Router();

// POST /api/payroll/attendance - Record single attendance
router.post('/', (req, res, next) => {
  try {
    const db = getDb();
    const { staff_id, date, status, check_in, check_out, leave_type, notes, created_by } = req.body;

    if (!staff_id || !date || !status) {
      return res.status(400).json({ success: false, error: 'staff_id, date, and status are required' });
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ success: false, error: 'date must be in YYYY-MM-DD format' });
    }

    const dateObj = new Date(date);
    if (dateObj.toISOString().slice(0, 10) !== date) {
      return res.status(400).json({ success: false, error: 'invalid date' });
    }

    const today = new Date().toISOString().slice(0, 10);
    if (date > today) {
      return res.status(400).json({ success: false, error: 'cannot mark attendance for future dates' });
    }

    const validStatuses = ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, error: `status must be one of: ${validStatuses.join(', ')}` });
    }

    const validLeaveTypes = ['AL', 'MC', 'UNPAID'];
    if (status === 'ON_LEAVE' && leave_type && !validLeaveTypes.includes(leave_type)) {
      return res.status(400).json({ success: false, error: `leave_type must be one of: ${validLeaveTypes.join(', ')}` });
    }

    const staff = db.prepare('SELECT id, status FROM staff WHERE id = ?').get(staff_id);
    if (!staff || staff.status !== 'ACTIVE') {
      return res.status(400).json({ success: false, error: 'staff member not found or inactive' });
    }

    if (status === 'ON_LEAVE' && leave_type) {
      const year = new Date(date).getFullYear();
      const balance = db.prepare('SELECT used, allocated FROM leave_balance WHERE staff_id = ? AND year = ? AND leave_type = ?').get(staff_id, year, leave_type);
      if (!balance || balance.used >= balance.allocated) {
        return res.status(400).json({ success: false, error: `insufficient ${leave_type} leave balance` });
      }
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

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ success: false, error: 'date must be in YYYY-MM-DD format' });
    }

    const dateObj = new Date(date);
    if (dateObj.toISOString().slice(0, 10) !== date) {
      return res.status(400).json({ success: false, error: 'invalid date' });
    }

    const today = new Date().toISOString().slice(0, 10);
    if (date > today) {
      return res.status(400).json({ success: false, error: 'cannot mark attendance for future dates' });
    }

    const validStatuses = ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE'];
    const validLeaveTypes = ['AL', 'MC', 'UNPAID'];

    const results = [];
    const bulkInsert = db.transaction(() => {
      for (const record of staffRecords) {
        const { staff_id, status, leave_type } = record;
        if (!staff_id || !status) {
          results.push({ staff_id, error: 'staff_id and status required' });
          continue;
        }

        if (!validStatuses.includes(status)) {
          results.push({ staff_id, error: `status must be one of: ${validStatuses.join(', ')}` });
          continue;
        }

        if (status === 'ON_LEAVE' && leave_type && !validLeaveTypes.includes(leave_type)) {
          results.push({ staff_id, error: `leave_type must be one of: ${validLeaveTypes.join(', ')}` });
          continue;
        }

        const staff = db.prepare('SELECT id, status FROM staff WHERE id = ?').get(staff_id);
        if (!staff || staff.status !== 'ACTIVE') {
          results.push({ staff_id, error: 'staff member not found or inactive' });
          continue;
        }

        if (status === 'ON_LEAVE' && leave_type) {
          const year = new Date(date).getFullYear();
          const balance = db.prepare('SELECT used, allocated FROM leave_balance WHERE staff_id = ? AND year = ? AND leave_type = ?').get(staff_id, year, leave_type);
          if (!balance || balance.used >= balance.allocated) {
            results.push({ staff_id, error: `insufficient ${leave_type} leave balance` });
            continue;
          }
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

// GET /api/payroll/attendance/summary
router.get('/summary', (req, res, next) => {
  try {
    const db = getDb();
    const { month } = req.query;

    if (!month) {
      return res.status(400).json({ success: false, error: 'month parameter is required (YYYY-MM format)' });
    }

    if (!/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ success: false, error: 'month must be in YYYY-MM format' });
    }

    const [year, monthNum] = month.split('-');
    const daysInMonth = new Date(year, parseInt(monthNum), 0).getDate();
    const totalWorkingDays = countWorkingDays(month);

    // Get today's attendance count
    const today = new Date().toISOString().slice(0, 10);
    const presentToday = db.prepare(`
      SELECT COUNT(DISTINCT staff_id) as count
      FROM attendance_records
      WHERE date = ? AND status = 'PRESENT'
    `).get(today)?.count || 0;

    // Get absences this month
    const absencesMonth = db.prepare(`
      SELECT COUNT(*) as count
      FROM attendance_records
      WHERE date LIKE ? AND status = 'ABSENT'
    `).get(`${month}%`)?.count || 0;

    // Get all records for this month to calculate average attendance
    const monthRecords = db.prepare(`
      SELECT DISTINCT staff_id, date, status
      FROM attendance_records
      WHERE date LIKE ?
      ORDER BY date, staff_id
    `).all(`${month}%`);

    // Count staff with at least one present day this month
    const staffWithPresent = new Set();
    monthRecords.forEach(r => {
      if (r.status === 'PRESENT' || r.status === 'LATE') {
        staffWithPresent.add(r.staff_id);
      }
    });

    // Get total active staff
    const totalStaff = db.prepare(`
      SELECT COUNT(*) as count FROM staff WHERE status = 'ACTIVE'
    `).get()?.count || 1;

    const avgRate = totalStaff > 0 ? Math.round((staffWithPresent.size / totalStaff) * 100) : 0;

    // Calculate unmarked days (working days with no records)
    const datesWithRecords = new Set();
    monthRecords.forEach(r => {
      datesWithRecords.add(r.date);
    });

    let unmarkedDays = 0;
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, parseInt(monthNum) - 1, day);
      const dayOfWeek = d.getDay();
      const dateStr = `${month}-${String(day).padStart(2, '0')}`;

      if (dayOfWeek !== 5 && !datesWithRecords.has(dateStr)) {
        unmarkedDays++;
      }
    }

    res.json({
      success: true,
      data: {
        total_working_days: totalWorkingDays,
        avg_rate: avgRate,
        present_today: presentToday,
        absences_this_month: absencesMonth,
        unmarked_days: unmarkedDays,
      },
    });
  } catch (err) {
    console.error('Attendance summary error:', err.message, err.stack);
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
      if (!/^\d{4}-\d{2}$/.test(month)) {
        return res.status(400).json({ success: false, error: 'month must be in YYYY-MM format' });
      }
      where.push("a.date LIKE ?");
      params.push(`${month}%`);
    }
    if (singleDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(singleDate)) {
        return res.status(400).json({ success: false, error: 'date must be in YYYY-MM-DD format' });
      }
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

    const validStatuses = ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE'];
    if (status && !validStatuses.includes(status)) {
      return res.status(400).json({ success: false, error: `status must be one of: ${validStatuses.join(', ')}` });
    }

    const validLeaveTypes = ['AL', 'MC', 'UNPAID'];
    if (leave_type && !validLeaveTypes.includes(leave_type)) {
      return res.status(400).json({ success: false, error: `leave_type must be one of: ${validLeaveTypes.join(', ')}` });
    }

    const newStatus = status || current.status;
    const newLeaveType = leave_type !== undefined ? leave_type : current.leave_type;

    const year = new Date(current.date).getFullYear();

    if (newStatus === 'ON_LEAVE' && newLeaveType && newStatus !== current.status) {
      const balance = db.prepare('SELECT used, allocated FROM leave_balance WHERE staff_id = ? AND year = ? AND leave_type = ?').get(current.staff_id, year, newLeaveType);
      if (!balance || balance.used >= balance.allocated) {
        return res.status(400).json({ success: false, error: `insufficient ${newLeaveType} leave balance` });
      }
      db.prepare('UPDATE leave_balance SET used = used + 1, updated_at = CURRENT_TIMESTAMP WHERE staff_id = ? AND year = ? AND leave_type = ?').run(current.staff_id, year, newLeaveType);
    } else if (current.status === 'ON_LEAVE' && current.leave_type && newStatus !== 'ON_LEAVE') {
      db.prepare('UPDATE leave_balance SET used = MAX(0, used - 1), updated_at = CURRENT_TIMESTAMP WHERE staff_id = ? AND year = ? AND leave_type = ?').run(current.staff_id, year, current.leave_type);
    }

    db.prepare(`
      UPDATE attendance_records SET status = ?, check_in = ?, check_out = ?, leave_type = ?, notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `).run(
      newStatus,
      check_in !== undefined ? check_in : current.check_in,
      check_out !== undefined ? check_out : current.check_out,
      newLeaveType,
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
