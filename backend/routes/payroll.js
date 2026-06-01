import { Router } from 'express';
import { getDb } from '../database.js';
import { getDayWeight } from '../utils/workSchedule.js';

const router = Router();

// Helper: Get working days for a month
function getWorkingDays(db, monthYear) {
  const config = db.prepare('SELECT working_days FROM payroll_config WHERE month_year = ?').get(monthYear);
  return config ? config.working_days : 26;
}

// Helper: Calculate payroll for a single staff member
function calculatePayrollForStaff(db, staffId, monthYear) {
  const staff = db.prepare('SELECT base_salary FROM staff WHERE id = ?').get(staffId);
  if (!staff) throw new Error(`Staff ${staffId} not found`);

  const workingDays = getWorkingDays(db, monthYear);
  const dailyRate = staff.base_salary / workingDays;

  // Total OT
  const otResult = db.prepare(
    "SELECT COALESCE(SUM(calculated_amount), 0) as total FROM overtime_records WHERE staff_id = ? AND date LIKE ?"
  ).get(staffId, `${monthYear}%`);
  const totalOvertime = otResult.total;

  // Absences (weighted by day of week: Fri=0, Sat=0.5, Sun-Thu=1)
  const absenceRecords = db.prepare(
    "SELECT date FROM attendance_records WHERE staff_id = ? AND date LIKE ? AND status = 'ABSENT'"
  ).all(staffId, `${monthYear}%`);
  let absenceWeightedDays = 0;
  absenceRecords.forEach(record => {
    absenceWeightedDays += getDayWeight(record.date);
  });
  const absenceDeduction = Math.round(absenceWeightedDays * dailyRate * 100) / 100;

  // Half days (weighted by day of week: Fri=0, Sat=0.5, Sun-Thu=1)
  const halfDayRecords = db.prepare(
    "SELECT date FROM attendance_records WHERE staff_id = ? AND date LIKE ? AND status = 'HALF_DAY'"
  ).all(staffId, `${monthYear}%`);
  let halfDayWeightedDays = 0;
  halfDayRecords.forEach(record => {
    halfDayWeightedDays += getDayWeight(record.date);
  });
  const halfDayDeduction = Math.round(halfDayWeightedDays * (dailyRate / 2) * 100) / 100;

  // Advances (GIVEN but not yet DEDUCTED for this month or earlier)
  const advResult = db.prepare(
    "SELECT COALESCE(SUM(amount), 0) as total FROM salary_advances WHERE staff_id = ? AND status = 'GIVEN' AND date_requested <= ?"
  ).get(staffId, `${monthYear}-31`);
  const advancesDeduction = advResult.total;

  // Calculate
  const grossSalary = Math.round((staff.base_salary + totalOvertime) * 100) / 100;
  const totalDeductions = Math.round((absenceDeduction + halfDayDeduction + advancesDeduction) * 100) / 100;
  const netSalary = Math.round((grossSalary - totalDeductions) * 100) / 100;

  return {
    base_salary: staff.base_salary,
    total_overtime: totalOvertime,
    allowances: 0,
    absence_days: absenceWeightedDays,
    absence_deduction: absenceDeduction,
    half_day_count: halfDayWeightedDays,
    half_day_deduction: halfDayDeduction,
    advances_deduction: advancesDeduction,
    other_deductions: 0,
    gross_salary: grossSalary,
    total_deductions: totalDeductions,
    net_salary: netSalary,
  };
}

// GET /api/payroll/dashboard
router.get('/dashboard', (req, res, next) => {
  try {
    const db = getDb();
    const { month } = req.query;
    const currentMonth = month || new Date().toISOString().slice(0, 7);

    const payrolls = db.prepare('SELECT * FROM payroll_records WHERE month_year = ?').all(currentMonth);

    const totalStaff = db.prepare("SELECT COUNT(*) as count FROM staff WHERE status = 'ACTIVE'").get().count;

    const totalGross = payrolls.reduce((s, p) => s + (p.gross_salary || 0), 0);
    const totalDeductions = payrolls.reduce((s, p) => s + (p.total_deductions || 0), 0);
    const totalNet = payrolls.reduce((s, p) => s + (p.net_salary || 0), 0);
    const paidCount = payrolls.filter(p => p.status === 'PAID').length;
    const unpaidCount = payrolls.filter(p => p.status !== 'PAID').length;

    const totalOT = payrolls.reduce((s, p) => s + (p.total_overtime || 0), 0);
    const totalAbsence = payrolls.reduce((s, p) => s + (p.absence_deduction || 0), 0);
    const totalAdvances = payrolls.reduce((s, p) => s + (p.advances_deduction || 0), 0);
    const totalHalfDays = payrolls.reduce((s, p) => s + (p.half_day_deduction || 0), 0);

    // Monthly trend (last 6 months)
    const monthlyTrend = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const m = d.toISOString().slice(0, 7);
      const mPayrolls = db.prepare('SELECT COALESCE(SUM(net_salary), 0) as total, COUNT(*) as count FROM payroll_records WHERE month_year = ?').get(m);
      monthlyTrend.push({ month: m, net: mPayrolls.total, count: mPayrolls.count });
    }

    // Available months
    const availableMonths = db.prepare("SELECT DISTINCT month_year FROM payroll_records ORDER BY month_year DESC").all().map(r => r.month_year);

    res.json({
      success: true,
      data: {
        month: currentMonth,
        total_staff: totalStaff,
        total_gross_payroll: Math.round(totalGross * 100) / 100,
        total_deductions: Math.round(totalDeductions * 100) / 100,
        total_net_payroll: Math.round(totalNet * 100) / 100,
        paid_count: paidCount,
        unpaid_count: unpaidCount,
        payroll_count: payrolls.length,
        breakdown: {
          overtime_total: Math.round(totalOT * 100) / 100,
          absence_total: Math.round(totalAbsence * 100) / 100,
          advances_total: Math.round(totalAdvances * 100) / 100,
          half_days_total: Math.round(totalHalfDays * 100) / 100,
        },
        charts: { monthly_trend: monthlyTrend },
        available_months: availableMonths,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/payroll/generate - Calculate payroll
router.post('/generate', (req, res, next) => {
  try {
    const db = getDb();
    const { month_year, staff_ids, working_days } = req.body;

    if (!month_year) {
      return res.status(400).json({ success: false, error: 'month_year is required (format: "2025-01")' });
    }

    // Save working days config if provided
    if (working_days) {
      const existing = db.prepare('SELECT id FROM payroll_config WHERE month_year = ?').get(month_year);
      if (existing) {
        db.prepare('UPDATE payroll_config SET working_days = ?, updated_at = CURRENT_TIMESTAMP WHERE month_year = ?').run(working_days, month_year);
      } else {
        db.prepare('INSERT INTO payroll_config (month_year, working_days) VALUES (?, ?)').run(month_year, working_days);
      }
    }

    // Get staff to process
    let staffToProcess;
    if (staff_ids && Array.isArray(staff_ids) && staff_ids.length > 0) {
      const placeholders = staff_ids.map(() => '?').join(',');
      staffToProcess = db.prepare(`SELECT id, name, employee_id FROM staff WHERE status = 'ACTIVE' AND id IN (${placeholders})`).all(...staff_ids);
    } else {
      staffToProcess = db.prepare("SELECT id, name, employee_id FROM staff WHERE status = 'ACTIVE'").all();
    }

    if (staffToProcess.length === 0) {
      return res.status(400).json({ success: false, error: 'No active staff found to process' });
    }

    const results = [];

    const generateAll = db.transaction(() => {
      for (const s of staffToProcess) {
        try {
          const calc = calculatePayrollForStaff(db, s.id, month_year);

          const existing = db.prepare('SELECT id, status FROM payroll_records WHERE staff_id = ? AND month_year = ?').get(s.id, month_year);

          if (existing) {
            // Don't overwrite PAID records
            if (existing.status === 'PAID') {
              results.push({ staff_id: s.id, staff_name: s.name, skipped: true, reason: 'Already PAID' });
              continue;
            }

            db.prepare(`
              UPDATE payroll_records SET
                base_salary = ?, total_overtime = ?, allowances = ?,
                absence_days = ?, absence_deduction = ?, half_day_count = ?, half_day_deduction = ?,
                advances_deduction = ?, other_deductions = ?,
                gross_salary = ?, total_deductions = ?, net_salary = ?,
                status = 'CALCULATED', calculated_by = 'system', calculated_at = CURRENT_TIMESTAMP,
                updated_at = CURRENT_TIMESTAMP
              WHERE staff_id = ? AND month_year = ?
            `).run(
              calc.base_salary, calc.total_overtime, calc.allowances,
              calc.absence_days, calc.absence_deduction, calc.half_day_count, calc.half_day_deduction,
              calc.advances_deduction, calc.other_deductions,
              calc.gross_salary, calc.total_deductions, calc.net_salary,
              s.id, month_year,
            );
          } else {
            db.prepare(`
              INSERT INTO payroll_records (
                staff_id, month_year, base_salary, total_overtime, allowances,
                absence_days, absence_deduction, half_day_count, half_day_deduction,
                advances_deduction, other_deductions,
                gross_salary, total_deductions, net_salary,
                status, calculated_by, calculated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CALCULATED', 'system', CURRENT_TIMESTAMP)
            `).run(
              s.id, month_year,
              calc.base_salary, calc.total_overtime, calc.allowances,
              calc.absence_days, calc.absence_deduction, calc.half_day_count, calc.half_day_deduction,
              calc.advances_deduction, calc.other_deductions,
              calc.gross_salary, calc.total_deductions, calc.net_salary,
            );
          }

          results.push({ staff_id: s.id, staff_name: s.name, employee_id: s.employee_id, success: true, net_salary: calc.net_salary });
        } catch (e) {
          results.push({ staff_id: s.id, staff_name: s.name, success: false, error: e.message });
        }
      }
    });

    generateAll();

    const successCount = results.filter(r => r.success).length;
    const totalNet = results.filter(r => r.success).reduce((s, r) => s + r.net_salary, 0);

    res.json({
      success: true,
      message: `Payroll calculated for ${successCount} staff`,
      data: { month_year, processed: successCount, total_net_payroll: Math.round(totalNet * 100) / 100, results },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/payroll/records
router.get('/records', (req, res, next) => {
  try {
    const db = getDb();
    const { month, status } = req.query;

    let where = [];
    let params = [];

    if (month) { where.push('pr.month_year = ?'); params.push(month); }
    if (status) { where.push('pr.status = ?'); params.push(status); }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const records = db.prepare(`
      SELECT pr.*, s.name as staff_name, s.employee_id, s.position, s.department
      FROM payroll_records pr
      JOIN staff s ON s.id = pr.staff_id
      ${whereClause}
      ORDER BY pr.month_year DESC, s.name ASC
    `).all(...params);

    const summary = {
      total_net: Math.round(records.reduce((s, r) => s + (r.net_salary || 0), 0) * 100) / 100,
      staff_count: records.length,
      paid_count: records.filter(r => r.status === 'PAID').length,
      unpaid_count: records.filter(r => r.status !== 'PAID').length,
    };

    res.json({ success: true, data: records, summary });
  } catch (err) {
    next(err);
  }
});

// GET /api/payroll/records/:id
router.get('/records/:id', (req, res, next) => {
  try {
    const db = getDb();
    const record = db.prepare(`
      SELECT pr.*, s.name as staff_name, s.employee_id, s.position, s.department, s.base_salary as current_base_salary
      FROM payroll_records pr
      JOIN staff s ON s.id = pr.staff_id
      WHERE pr.id = ?
    `).get(req.params.id);

    if (!record) {
      return res.status(404).json({ success: false, error: 'Payroll record not found' });
    }

    res.json({ success: true, data: record });
  } catch (err) {
    next(err);
  }
});

// PUT /api/payroll/records/:id
router.put('/records/:id', (req, res, next) => {
  try {
    const db = getDb();
    const { status, notes, approved_by, allowances, other_deductions } = req.body;

    const current = db.prepare('SELECT * FROM payroll_records WHERE id = ?').get(req.params.id);
    if (!current) {
      return res.status(404).json({ success: false, error: 'Payroll record not found' });
    }

    // If changing allowances or other_deductions, recalculate net
    let newAllowances = allowances !== undefined ? Number(allowances) : current.allowances;
    let newOtherDeductions = other_deductions !== undefined ? Number(other_deductions) : current.other_deductions;
    let newGross = current.base_salary + current.total_overtime + newAllowances;
    let newTotalDeductions = current.absence_deduction + current.half_day_deduction + current.advances_deduction + newOtherDeductions;
    let newNet = Math.round((newGross - newTotalDeductions) * 100) / 100;

    const newStatus = status || current.status;
    const approvedBy = newStatus === 'APPROVED' ? (approved_by || 'admin') : current.approved_by;

    db.prepare(`
      UPDATE payroll_records SET
        status = ?, notes = ?, allowances = ?, other_deductions = ?,
        gross_salary = ?, total_deductions = ?, net_salary = ?,
        approved_by = ?,
        approved_at = CASE WHEN ? = 'APPROVED' THEN CURRENT_TIMESTAMP ELSE approved_at END,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      newStatus, notes !== undefined ? notes : current.notes,
      newAllowances, newOtherDeductions,
      newGross, newTotalDeductions, newNet,
      approvedBy, newStatus, req.params.id,
    );

    const updated = db.prepare(`
      SELECT pr.*, s.name as staff_name, s.employee_id
      FROM payroll_records pr JOIN staff s ON s.id = pr.staff_id
      WHERE pr.id = ?
    `).get(req.params.id);

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// POST /api/payroll/records/:id/mark-paid
router.post('/records/:id/mark-paid', (req, res, next) => {
  try {
    const db = getDb();
    const { payment_date, payment_method = 'BANK_TRANSFER', paid_by } = req.body;

    const record = db.prepare('SELECT * FROM payroll_records WHERE id = ?').get(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, error: 'Payroll record not found' });
    }
    if (record.status === 'PAID') {
      return res.status(400).json({ success: false, error: 'Payroll is already marked as PAID' });
    }
    if (!payment_date) {
      return res.status(400).json({ success: false, error: 'payment_date is required' });
    }

    const staff = db.prepare('SELECT * FROM staff WHERE id = ?').get(record.staff_id);

    // Find Staff Salary category
    const salCat = db.prepare("SELECT id FROM categories WHERE category_name = 'Staff Salary'").get();
    const categoryId = salCat ? salCat.id : 1;

    // Find or create system statement for the payment month
    const monthYear = payment_date.slice(0, 7);
    let systemStmt = db.prepare("SELECT id FROM statements WHERE bank_name = 'SYSTEM' AND month_year = ?").get(monthYear);
    if (!systemStmt) {
      db.prepare("INSERT INTO statements (file_name, month_year, bank_name, status) VALUES ('System Generated', ?, 'SYSTEM', 'PROCESSED')").run(monthYear);
      systemStmt = db.prepare("SELECT id FROM statements WHERE bank_name = 'SYSTEM' AND month_year = ?").get(monthYear);
    }

    // Create finance transaction
    const txResult = db.prepare(`
      INSERT INTO transactions (statement_id, transaction_date, merchant_name, description, transaction_type, amount, category_id, status, notes, reference_type, reference_id)
      VALUES (?, ?, ?, ?, 'DEBIT', ?, ?, 'CATEGORIZED', ?, 'payroll_record', ?)
    `).run(
      systemStmt.id, payment_date,
      `Salary - ${staff.name}`,
      `Salary payment to ${staff.name} (${staff.employee_id}) for ${record.month_year}`,
      record.net_salary, categoryId,
      `Net salary: RM${record.net_salary.toFixed(2)} | Method: ${payment_method}`,
      req.params.id,
    );

    const transaction_id = txResult.lastInsertRowid;

    // Update payroll record
    db.prepare(`
      UPDATE payroll_records SET
        status = 'PAID', payment_date = ?, payment_method = ?, transaction_id = ?,
        paid_by = ?, paid_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(payment_date, payment_method, transaction_id, paid_by || 'admin', req.params.id);

    // Mark all related advances as DEDUCTED
    db.prepare(
      "UPDATE salary_advances SET status = 'DEDUCTED', updated_at = CURRENT_TIMESTAMP WHERE staff_id = ? AND status = 'GIVEN' AND date_requested <= ?"
    ).run(record.staff_id, `${record.month_year}-31`);

    res.json({
      success: true,
      message: 'Payroll marked as PAID',
      data: { payroll_record_id: Number(req.params.id), transaction_id: Number(transaction_id), net_salary_paid: record.net_salary },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/payroll/config
router.get('/config', (req, res, next) => {
  try {
    const db = getDb();
    const { month } = req.query;
    if (month) {
      const config = db.prepare('SELECT * FROM payroll_config WHERE month_year = ?').get(month);
      res.json({ success: true, data: config || { month_year: month, working_days: 26 } });
    } else {
      const configs = db.prepare('SELECT * FROM payroll_config ORDER BY month_year DESC').all();
      res.json({ success: true, data: configs });
    }
  } catch (err) {
    next(err);
  }
});

// POST /api/payroll/config
router.post('/config', (req, res, next) => {
  try {
    const db = getDb();
    const { month_year, working_days, notes } = req.body;

    if (!month_year || !working_days || working_days <= 0 || working_days > 31) {
      return res.status(400).json({ success: false, error: 'month_year and valid working_days (1-31) required' });
    }

    const existing = db.prepare('SELECT id FROM payroll_config WHERE month_year = ?').get(month_year);
    if (existing) {
      db.prepare('UPDATE payroll_config SET working_days = ?, notes = ?, updated_at = CURRENT_TIMESTAMP WHERE month_year = ?').run(working_days, notes || null, month_year);
    } else {
      db.prepare('INSERT INTO payroll_config (month_year, working_days, notes) VALUES (?, ?, ?)').run(month_year, working_days, notes || null);
    }

    const saved = db.prepare('SELECT * FROM payroll_config WHERE month_year = ?').get(month_year);
    res.json({ success: true, data: saved });
  } catch (err) {
    next(err);
  }
});

// GET /api/payroll/leave/:staffId/:year
router.get('/leave/:staffId/:year', (req, res, next) => {
  try {
    const db = getDb();
    const balances = db.prepare(
      'SELECT leave_type, allocated, used, (allocated - used) as remaining FROM leave_balance WHERE staff_id = ? AND year = ?'
    ).all(req.params.staffId, req.params.year);

    res.json({ success: true, data: balances });
  } catch (err) {
    next(err);
  }
});

// POST /api/payroll/leave/:staffId
router.post('/leave/:staffId', (req, res, next) => {
  try {
    const db = getDb();
    const { year, leave_type, allocated } = req.body;

    if (!year || !leave_type || allocated === undefined) {
      return res.status(400).json({ success: false, error: 'year, leave_type, and allocated are required' });
    }

    const existing = db.prepare('SELECT id FROM leave_balance WHERE staff_id = ? AND year = ? AND leave_type = ?').get(req.params.staffId, year, leave_type);
    if (existing) {
      db.prepare('UPDATE leave_balance SET allocated = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(allocated, existing.id);
    } else {
      db.prepare('INSERT INTO leave_balance (staff_id, year, leave_type, allocated) VALUES (?, ?, ?, ?)').run(req.params.staffId, year, leave_type, allocated);
    }

    const saved = db.prepare('SELECT leave_type, allocated, used, (allocated - used) as remaining FROM leave_balance WHERE staff_id = ? AND year = ? AND leave_type = ?').get(req.params.staffId, year, leave_type);
    res.json({ success: true, data: saved });
  } catch (err) {
    next(err);
  }
});

export default router;
