# AGENT: Implement Staff Payroll Management Module

You are implementing the **Staff Payroll Management Module** for the WAN Advertising Financial Tracking System.

**Status**: APPROVED by user. Begin immediately with Phase 1.

---

## PHASE 1: DATABASE & BACKEND (Days 1-5)

### STEP 1: Create Database Tables

**File to modify**: `backend/database.js`

**Add these 7 tables to the `initializeDatabase()` function**. Use SQLite-compatible SQL.

#### TABLE 1: `staff`
```sql
CREATE TABLE IF NOT EXISTS staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  ic_number TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  emergency_contact TEXT,
  position TEXT,
  department TEXT,
  join_date DATE,
  base_salary REAL NOT NULL CHECK (base_salary > 0),
  status TEXT DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  bank_account_number TEXT,
  bank_name TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_staff_status ON staff(status);
CREATE INDEX IF NOT EXISTS idx_staff_department ON staff(department);
```

#### TABLE 2: `attendance_records`
```sql
CREATE TABLE IF NOT EXISTS attendance_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  staff_id INTEGER NOT NULL,
  date DATE NOT NULL,
  check_in TEXT,
  check_out TEXT,
  status TEXT NOT NULL CHECK (status IN ('PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE')),
  leave_type TEXT,
  notes TEXT,
  created_by TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  UNIQUE (staff_id, date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_staff_date ON attendance_records(staff_id, date);
```

#### TABLE 3: `overtime_records`
```sql
CREATE TABLE IF NOT EXISTS overtime_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  staff_id INTEGER NOT NULL,
  date DATE NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  total_hours REAL NOT NULL CHECK (total_hours > 0 AND total_hours <= 24),
  multiplier REAL DEFAULT 1.5 CHECK (multiplier IN (1.5, 2.0, 3.0)),
  calculated_amount REAL,
  notes TEXT,
  created_by TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_overtime_staff_date ON overtime_records(staff_id, date);
```

#### TABLE 4: `salary_advances`
```sql
CREATE TABLE IF NOT EXISTS salary_advances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  staff_id INTEGER NOT NULL,
  amount REAL NOT NULL CHECK (amount > 0),
  date_requested DATE NOT NULL,
  date_given DATE,
  status TEXT DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'GIVEN', 'DEDUCTED')),
  notes TEXT,
  transaction_id INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_advances_staff_status ON salary_advances(staff_id, status);
```

#### TABLE 5: `leave_balance`
```sql
CREATE TABLE IF NOT EXISTS leave_balance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  staff_id INTEGER NOT NULL,
  year INTEGER NOT NULL,
  leave_type TEXT NOT NULL,
  allocated INTEGER DEFAULT 0 CHECK (allocated >= 0),
  used INTEGER DEFAULT 0 CHECK (used >= 0),
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  UNIQUE (staff_id, year, leave_type)
);

CREATE INDEX IF NOT EXISTS idx_leave_staff_year ON leave_balance(staff_id, year);
```

#### TABLE 6: `payroll_records`
```sql
CREATE TABLE IF NOT EXISTS payroll_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  staff_id INTEGER NOT NULL,
  month_year TEXT NOT NULL,
  
  base_salary REAL,
  total_overtime REAL DEFAULT 0,
  allowances REAL DEFAULT 0,
  
  absence_days INTEGER DEFAULT 0,
  absence_deduction REAL DEFAULT 0,
  half_day_count INTEGER DEFAULT 0,
  half_day_deduction REAL DEFAULT 0,
  advances_deduction REAL DEFAULT 0,
  other_deductions REAL DEFAULT 0,
  
  gross_salary REAL,
  total_deductions REAL,
  net_salary REAL,
  
  status TEXT DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'CALCULATED', 'APPROVED', 'PAID')),
  payment_date DATE,
  payment_method TEXT CHECK (payment_method IN ('BANK_TRANSFER', 'CASH', 'CHEQUE')),
  transaction_id INTEGER,
  notes TEXT,
  
  calculated_by TEXT,
  calculated_at DATETIME,
  approved_by TEXT,
  approved_at DATETIME,
  paid_by TEXT,
  paid_at DATETIME,
  
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE,
  FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE SET NULL,
  UNIQUE (staff_id, month_year)
);

CREATE INDEX IF NOT EXISTS idx_payroll_staff_month ON payroll_records(staff_id, month_year);
CREATE INDEX IF NOT EXISTS idx_payroll_status ON payroll_records(status);
```

#### TABLE 7: `payroll_config`
```sql
CREATE TABLE IF NOT EXISTS payroll_config (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month_year TEXT UNIQUE NOT NULL,
  working_days INTEGER DEFAULT 26 CHECK (working_days > 0 AND working_days <= 31),
  daily_rate_formula TEXT DEFAULT 'BASE_SALARY / WORKING_DAYS',
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

#### MODIFY: `transactions` table
```sql
ALTER TABLE transactions ADD COLUMN reference_type TEXT;
-- Values: 'bank_statement', 'payroll_record', 'salary_advance'
```

---

### STEP 2: Create Backend Route Files

Create these 5 new files in `backend/routes/`. All use ESM syntax.

---

#### FILE: `backend/routes/staff.js`

```javascript
import express from 'express';
import { db } from '../database.js';

const router = express.Router();

// GET /api/payroll/staff - List all staff with filters
router.get('/', (req, res) => {
  try {
    const { status = 'ACTIVE', department, search } = req.query;
    let query = 'SELECT * FROM staff WHERE 1=1';
    const params = [];

    if (status && status !== 'ALL') {
      query += ' AND status = ?';
      params.push(status);
    }

    if (department) {
      query += ' AND department = ?';
      params.push(department);
    }

    if (search) {
      query += ' AND (name LIKE ? OR employee_id LIKE ? OR email LIKE ?)';
      const searchParam = `%${search}%`;
      params.push(searchParam, searchParam, searchParam);
    }

    query += ' ORDER BY employee_id ASC';

    const staff = db.exec(query, params);
    res.json({ success: true, data: staff, total: staff.length });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/payroll/staff - Create new staff
router.post('/', (req, res) => {
  try {
    const {
      employee_id,
      name,
      ic_number,
      phone,
      email,
      address,
      emergency_contact,
      position,
      department,
      join_date,
      base_salary,
      bank_account_number,
      bank_name,
    } = req.body;

    // Validation
    if (!employee_id || !name || !base_salary || base_salary <= 0) {
      return res.status(400).json({
        success: false,
        message: 'employee_id, name, and base_salary (> 0) are required',
      });
    }

    const query = `
      INSERT INTO staff (
        employee_id, name, ic_number, phone, email, address,
        emergency_contact, position, department, join_date, base_salary,
        bank_account_number, bank_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const params = [
      employee_id,
      name,
      ic_number || null,
      phone || null,
      email || null,
      address || null,
      emergency_contact || null,
      position || null,
      department || null,
      join_date || null,
      base_salary,
      bank_account_number || null,
      bank_name || null,
    ];

    db.run(query, params);
    const created = db.exec('SELECT * FROM staff WHERE employee_id = ?', [
      employee_id,
    ]);

    res.status(201).json({
      success: true,
      message: 'Staff created successfully',
      data: created[0],
    });
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      return res.status(400).json({
        success: false,
        message: 'employee_id already exists',
      });
    }
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/payroll/staff/:id - Get single staff with summary
router.get('/:id', (req, res) => {
  try {
    const { id } = req.params;
    const staff = db.exec('SELECT * FROM staff WHERE id = ?', [id]);

    if (!staff.length) {
      return res.status(404).json({ success: false, message: 'Staff not found' });
    }

    const currentMonth = new Date().toISOString().slice(0, 7); // "2025-01"

    // Get current advances
    const advances = db.exec(
      'SELECT SUM(amount) as total FROM salary_advances WHERE staff_id = ? AND status IN ("GIVEN", "PENDING")',
      [id]
    );

    // Get leave balance
    const year = new Date().getFullYear();
    const leave = db.exec(
      'SELECT leave_type, allocated, used FROM leave_balance WHERE staff_id = ? AND year = ?',
      [id, year]
    );

    // Get recent payroll
    const payroll = db.exec(
      'SELECT month_year FROM payroll_records WHERE staff_id = ? ORDER BY month_year DESC LIMIT 1',
      [id]
    );

    res.json({
      success: true,
      data: {
        ...staff[0],
        current_advances: advances[0]?.total || 0,
        leave_balance: leave,
        recent_payroll: payroll[0]?.month_year || null,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/payroll/staff/:id - Update staff
router.put('/:id', (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const allowedFields = [
      'name',
      'phone',
      'email',
      'address',
      'position',
      'department',
      'base_salary',
      'status',
      'bank_account_number',
      'bank_name',
    ];

    const fields = Object.keys(updates)
      .filter((key) => allowedFields.includes(key))
      .map((key) => `${key} = ?`);

    if (fields.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid fields to update',
      });
    }

    const values = Object.keys(updates)
      .filter((key) => allowedFields.includes(key))
      .map((key) => updates[key]);

    const query = `UPDATE staff SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
    values.push(id);

    db.run(query, values);
    const updated = db.exec('SELECT * FROM staff WHERE id = ?', [id]);

    res.json({
      success: true,
      message: 'Staff updated successfully',
      data: updated[0],
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// DELETE /api/payroll/staff/:id - Soft delete (set INACTIVE)
router.delete('/:id', (req, res) => {
  try {
    const { id } = req.params;

    db.run('UPDATE staff SET status = "INACTIVE", updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
      id,
    ]);

    res.json({
      success: true,
      message: 'Staff set to INACTIVE',
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
```

---

#### FILE: `backend/routes/attendance.js`

```javascript
import express from 'express';
import { db } from '../database.js';

const router = express.Router();

// POST /api/payroll/attendance - Record single attendance
router.post('/', (req, res) => {
  try {
    const { staff_id, date, status, check_in, check_out, leave_type, notes, created_by } =
      req.body;

    // Validation
    if (!staff_id || !date || !status) {
      return res.status(400).json({
        success: false,
        message: 'staff_id, date, and status are required',
      });
    }

    const validStatuses = ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'ON_LEAVE'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `status must be one of: ${validStatuses.join(', ')}`,
      });
    }

    // Check if date is not in future
    if (new Date(date) > new Date()) {
      return res.status(400).json({
        success: false,
        message: 'Attendance date cannot be in the future',
      });
    }

    const query = `
      INSERT INTO attendance_records (
        staff_id, date, status, check_in, check_out, leave_type, notes, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(staff_id, date) DO UPDATE SET
        status = excluded.status,
        check_in = excluded.check_in,
        check_out = excluded.check_out,
        leave_type = excluded.leave_type,
        notes = excluded.notes,
        updated_at = CURRENT_TIMESTAMP
    `;

    const params = [
      staff_id,
      date,
      status,
      check_in || null,
      check_out || null,
      leave_type || null,
      notes || null,
      created_by || 'system',
    ];

    db.run(query, params);

    // If ON_LEAVE, decrement leave balance
    if (status === 'ON_LEAVE' && leave_type) {
      const year = new Date(date).getFullYear();
      db.run(
        'UPDATE leave_balance SET used = used + 1 WHERE staff_id = ? AND year = ? AND leave_type = ?',
        [staff_id, year, leave_type]
      );
    }

    const created = db.exec(
      'SELECT * FROM attendance_records WHERE staff_id = ? AND date = ?',
      [staff_id, date]
    );

    res.status(201).json({
      success: true,
      message: 'Attendance recorded',
      data: created[0],
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/payroll/attendance/bulk - Bulk attendance
router.post('/bulk', (req, res) => {
  try {
    const { date, staff_records } = req.body;

    if (!date || !Array.isArray(staff_records) || staff_records.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'date and staff_records array are required',
      });
    }

    const results = [];
    for (const record of staff_records) {
      const { staff_id, status, leave_type } = record;

      if (!staff_id || !status) {
        results.push({
          staff_id,
          error: 'staff_id and status required',
        });
        continue;
      }

      const query = `
        INSERT INTO attendance_records (
          staff_id, date, status, leave_type
        ) VALUES (?, ?, ?, ?)
        ON CONFLICT(staff_id, date) DO UPDATE SET
          status = excluded.status,
          leave_type = excluded.leave_type,
          updated_at = CURRENT_TIMESTAMP
      `;

      try {
        db.run(query, [staff_id, date, status, leave_type || null]);

        if (status === 'ON_LEAVE' && leave_type) {
          const year = new Date(date).getFullYear();
          db.run(
            'UPDATE leave_balance SET used = used + 1 WHERE staff_id = ? AND year = ? AND leave_type = ?',
            [staff_id, year, leave_type]
          );
        }

        results.push({ staff_id, success: true });
      } catch (e) {
        results.push({ staff_id, error: e.message });
      }
    }

    res.json({
      success: true,
      message: 'Bulk attendance processed',
      results,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/payroll/attendance - Fetch attendance records
router.get('/', (req, res) => {
  try {
    const { staff_id, month } = req.query;

    let query = 'SELECT * FROM attendance_records WHERE 1=1';
    const params = [];

    if (staff_id) {
      query += ' AND staff_id = ?';
      params.push(staff_id);
    }

    if (month) {
      query += " AND date LIKE ?";
      params.push(`${month}%`);
    }

    query += ' ORDER BY date DESC';

    const records = db.exec(query, params);
    res.json({ success: true, data: records });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/payroll/attendance/:id - Update attendance
router.put('/:id', (req, res) => {
  try {
    const { id } = req.params;
    const { status, check_in, check_out, leave_type, notes } = req.body;

    const current = db.exec('SELECT * FROM attendance_records WHERE id = ?', [id]);
    if (!current.length) {
      return res.status(404).json({
        success: false,
        message: 'Attendance record not found',
      });
    }

    const query = `
      UPDATE attendance_records SET
        status = ?, check_in = ?, check_out = ?, leave_type = ?, notes = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `;

    db.run(query, [
      status || current[0].status,
      check_in || current[0].check_in,
      check_out || current[0].check_out,
      leave_type || current[0].leave_type,
      notes || current[0].notes,
      id,
    ]);

    const updated = db.exec('SELECT * FROM attendance_records WHERE id = ?', [id]);
    res.json({
      success: true,
      message: 'Attendance updated',
      data: updated[0],
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// DELETE /api/payroll/attendance/:id - Remove record
router.delete('/:id', (req, res) => {
  try {
    const { id } = req.params;

    const record = db.exec('SELECT * FROM attendance_records WHERE id = ?', [id]);
    if (!record.length) {
      return res.status(404).json({
        success: false,
        message: 'Attendance record not found',
      });
    }

    // If was ON_LEAVE, restore leave balance
    if (record[0].status === 'ON_LEAVE' && record[0].leave_type) {
      const year = new Date(record[0].date).getFullYear();
      db.run(
        'UPDATE leave_balance SET used = MAX(0, used - 1) WHERE staff_id = ? AND year = ? AND leave_type = ?',
        [record[0].staff_id, year, record[0].leave_type]
      );
    }

    db.run('DELETE FROM attendance_records WHERE id = ?', [id]);

    res.json({
      success: true,
      message: 'Attendance record deleted',
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
```

---

#### FILE: `backend/routes/overtime.js`

```javascript
import express from 'express';
import { db } from '../database.js';

const router = express.Router();

// Helper: Calculate OT amount
function calculateOTAmount(totalHours, hourlyRate, multiplier) {
  return totalHours * hourlyRate * multiplier;
}

// POST /api/payroll/overtime - Record OT
router.post('/', (req, res) => {
  try {
    const { staff_id, date, start_time, end_time, total_hours, multiplier = 1.5, notes } =
      req.body;

    // Validation
    if (!staff_id || !date || !total_hours || total_hours <= 0 || total_hours > 24) {
      return res.status(400).json({
        success: false,
        message: 'staff_id, date, and valid total_hours (0-24) are required',
      });
    }

    const validMultipliers = [1.5, 2.0, 3.0];
    if (!validMultipliers.includes(multiplier)) {
      return res.status(400).json({
        success: false,
        message: `multiplier must be one of: ${validMultipliers.join(', ')}`,
      });
    }

    // Get staff base salary to calculate hourly rate
    const staff = db.exec('SELECT base_salary FROM staff WHERE id = ?', [staff_id]);
    if (!staff.length) {
      return res.status(404).json({
        success: false,
        message: 'Staff not found',
      });
    }

    // Get working days for the month
    const monthYear = date.slice(0, 7);
    let workingDays = 26; // default
    const config = db.exec('SELECT working_days FROM payroll_config WHERE month_year = ?', [
      monthYear,
    ]);
    if (config.length) {
      workingDays = config[0].working_days;
    }

    const dailyRate = staff[0].base_salary / workingDays;
    const hourlyRate = dailyRate / 8;
    const calculatedAmount = calculateOTAmount(total_hours, hourlyRate, multiplier);

    const query = `
      INSERT INTO overtime_records (
        staff_id, date, start_time, end_time, total_hours, multiplier, calculated_amount, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;

    db.run(query, [
      staff_id,
      date,
      start_time || null,
      end_time || null,
      total_hours,
      multiplier,
      calculatedAmount,
      notes || null,
    ]);

    const created = db.exec(
      'SELECT * FROM overtime_records WHERE staff_id = ? AND date = ? ORDER BY id DESC LIMIT 1',
      [staff_id, date]
    );

    res.status(201).json({
      success: true,
      message: 'OT recorded',
      data: created[0],
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/payroll/overtime - Fetch OT records
router.get('/', (req, res) => {
  try {
    const { staff_id, month } = req.query;

    let query = 'SELECT * FROM overtime_records WHERE 1=1';
    const params = [];

    if (staff_id) {
      query += ' AND staff_id = ?';
      params.push(staff_id);
    }

    if (month) {
      query += " AND date LIKE ?";
      params.push(`${month}%`);
    }

    query += ' ORDER BY date DESC';

    const records = db.exec(query, params);

    // Calculate summary
    const totalHours = records.reduce((sum, r) => sum + r.total_hours, 0);
    const totalAmount = records.reduce((sum, r) => sum + r.calculated_amount, 0);

    res.json({
      success: true,
      data: records,
      summary: {
        total_hours: totalHours,
        total_amount: totalAmount,
        record_count: records.length,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/payroll/overtime/:id - Update OT
router.put('/:id', (req, res) => {
  try {
    const { id } = req.params;
    const { total_hours, multiplier, notes } = req.body;

    const current = db.exec('SELECT * FROM overtime_records WHERE id = ?', [id]);
    if (!current.length) {
      return res.status(404).json({
        success: false,
        message: 'OT record not found',
      });
    }

    // Recalculate if hours/multiplier changed
    let calculatedAmount = current[0].calculated_amount;
    if (total_hours || multiplier) {
      const staff = db.exec('SELECT base_salary FROM staff WHERE id = ?', [
        current[0].staff_id,
      ]);
      const monthYear = current[0].date.slice(0, 7);
      let workingDays = 26;
      const config = db.exec('SELECT working_days FROM payroll_config WHERE month_year = ?', [
        monthYear,
      ]);
      if (config.length) {
        workingDays = config[0].working_days;
      }

      const dailyRate = staff[0].base_salary / workingDays;
      const hourlyRate = dailyRate / 8;
      calculatedAmount = calculateOTAmount(
        total_hours || current[0].total_hours,
        hourlyRate,
        multiplier || current[0].multiplier
      );
    }

    const query = `
      UPDATE overtime_records SET
        total_hours = ?, multiplier = ?, calculated_amount = ?, notes = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `;

    db.run(query, [
      total_hours || current[0].total_hours,
      multiplier || current[0].multiplier,
      calculatedAmount,
      notes !== undefined ? notes : current[0].notes,
      id,
    ]);

    const updated = db.exec('SELECT * FROM overtime_records WHERE id = ?', [id]);
    res.json({
      success: true,
      message: 'OT updated',
      data: updated[0],
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// DELETE /api/payroll/overtime/:id - Delete OT
router.delete('/:id', (req, res) => {
  try {
    const { id } = req.params;

    const record = db.exec('SELECT * FROM overtime_records WHERE id = ?', [id]);
    if (!record.length) {
      return res.status(404).json({
        success: false,
        message: 'OT record not found',
      });
    }

    db.run('DELETE FROM overtime_records WHERE id = ?', [id]);

    res.json({
      success: true,
      message: 'OT record deleted',
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
```

---

#### FILE: `backend/routes/advances.js`

```javascript
import express from 'express';
import { db } from '../database.js';

const router = express.Router();

// POST /api/payroll/advances - Create advance
router.post('/', (req, res) => {
  try {
    const { staff_id, amount, date_requested, status = 'PENDING', notes } = req.body;

    // Validation
    if (!staff_id || !amount || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'staff_id and valid amount are required',
      });
    }

    // Check if advance > 50% of base salary
    const staff = db.exec('SELECT base_salary FROM staff WHERE id = ?', [staff_id]);
    if (!staff.length) {
      return res.status(404).json({
        success: false,
        message: 'Staff not found',
      });
    }

    if (amount > staff[0].base_salary * 0.5) {
      return res.status(400).json({
        success: false,
        message: 'Advance cannot exceed 50% of base salary',
      });
    }

    let transaction_id = null;

    // If status is GIVEN, create Finance transaction immediately
    if (status === 'GIVEN') {
      const today = new Date().toISOString().slice(0, 10);

      const transQuery = `
        INSERT INTO transactions (
          category, amount, reference_type, date, status, notes
        ) VALUES (?, ?, ?, ?, ?, ?)
      `;

      db.run(transQuery, [
        'Salary Advance',
        -amount, // negative = money out
        'salary_advance',
        today,
        'COMPLETE',
        `Advance to ${staff[0].name || `Staff ${staff_id}`}`,
      ]);

      const trans = db.exec(
        'SELECT id FROM transactions WHERE category = ? AND amount = ? AND reference_type = ? ORDER BY id DESC LIMIT 1',
        ['Salary Advance', -amount, 'salary_advance']
      );

      if (trans.length) {
        transaction_id = trans[0].id;
      }
    }

    const query = `
      INSERT INTO salary_advances (
        staff_id, amount, date_requested, date_given, status, notes, transaction_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `;

    const dateGiven = status === 'GIVEN' ? new Date().toISOString().slice(0, 10) : null;

    db.run(query, [
      staff_id,
      amount,
      date_requested || new Date().toISOString().slice(0, 10),
      dateGiven,
      status,
      notes || null,
      transaction_id,
    ]);

    const created = db.exec('SELECT * FROM salary_advances WHERE staff_id = ? ORDER BY id DESC LIMIT 1', [
      staff_id,
    ]);

    res.status(201).json({
      success: true,
      message: 'Advance created',
      data: created[0],
      transaction_created: !!transaction_id,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/payroll/advances - Fetch advances
router.get('/', (req, res) => {
  try {
    const { staff_id, status } = req.query;

    let query = 'SELECT * FROM salary_advances WHERE 1=1';
    const params = [];

    if (staff_id) {
      query += ' AND staff_id = ?';
      params.push(staff_id);
    }

    if (status) {
      query += ' AND status = ?';
      params.push(status);
    }

    query += ' ORDER BY date_requested DESC';

    const records = db.exec(query, params);

    // Calculate summary
    const totalGiven = records
      .filter((r) => ['GIVEN', 'DEDUCTED'].includes(r.status))
      .reduce((sum, r) => sum + r.amount, 0);
    const totalDeducted = records
      .filter((r) => r.status === 'DEDUCTED')
      .reduce((sum, r) => sum + r.amount, 0);
    const pending = records
      .filter((r) => ['PENDING', 'APPROVED', 'GIVEN'].includes(r.status))
      .reduce((sum, r) => sum + r.amount, 0);

    res.json({
      success: true,
      data: records,
      summary: {
        total_given: totalGiven,
        total_deducted: totalDeducted,
        pending,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/payroll/advances/:id - Update advance
router.put('/:id', (req, res) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;

    const current = db.exec('SELECT * FROM salary_advances WHERE id = ?', [id]);
    if (!current.length) {
      return res.status(404).json({
        success: false,
        message: 'Advance not found',
      });
    }

    let transaction_id = current[0].transaction_id;

    // If transitioning to GIVEN and not yet a transaction, create one
    if (status === 'GIVEN' && !transaction_id) {
      const staff = db.exec('SELECT name FROM staff WHERE id = ?', [current[0].staff_id]);

      const transQuery = `
        INSERT INTO transactions (
          category, amount, reference_type, date, status, notes
        ) VALUES (?, ?, ?, ?, ?, ?)
      `;

      db.run(transQuery, [
        'Salary Advance',
        -current[0].amount,
        'salary_advance',
        new Date().toISOString().slice(0, 10),
        'COMPLETE',
        `Advance to ${staff[0]?.name || 'Staff'}`,
      ]);

      const trans = db.exec(
        'SELECT id FROM transactions WHERE category = ? AND amount = ? ORDER BY id DESC LIMIT 1',
        ['Salary Advance', -current[0].amount]
      );

      if (trans.length) {
        transaction_id = trans[0].id;
      }
    }

    const query = `
      UPDATE salary_advances SET
        status = ?, notes = ?, transaction_id = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `;

    db.run(query, [
      status || current[0].status,
      notes !== undefined ? notes : current[0].notes,
      transaction_id,
      id,
    ]);

    const updated = db.exec('SELECT * FROM salary_advances WHERE id = ?', [id]);
    res.json({
      success: true,
      message: 'Advance updated',
      data: updated[0],
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
```

---

#### FILE: `backend/routes/payroll.js`

```javascript
import express from 'express';
import { db } from '../database.js';

const router = express.Router();

// Helper: Get working days for a month
function getWorkingDays(monthYear) {
  const config = db.exec('SELECT working_days FROM payroll_config WHERE month_year = ?', [
    monthYear,
  ]);
  return config.length ? config[0].working_days : 26;
}

// Helper: Calculate payroll for a single staff
function calculatePayrollForStaff(staffId, monthYear) {
  const staff = db.exec('SELECT base_salary FROM staff WHERE id = ?', [staffId]);
  if (!staff.length) throw new Error(`Staff ${staffId} not found`);

  const workingDays = getWorkingDays(monthYear);
  const dailyRate = staff[0].base_salary / workingDays;
  const hourlyRate = dailyRate / 8;

  // Get OT
  const otRecords = db.exec(
    "SELECT SUM(calculated_amount) as total FROM overtime_records WHERE staff_id = ? AND date LIKE ?",
    [staffId, `${monthYear}%`]
  );
  const totalOvertime = otRecords[0]?.total || 0;

  // Get absences
  const absenceRecords = db.exec(
    "SELECT COUNT(*) as count FROM attendance_records WHERE staff_id = ? AND date LIKE ? AND status = 'ABSENT'",
    [staffId, `${monthYear}%`]
  );
  const absenceDays = absenceRecords[0]?.count || 0;
  const absenceDeduction = absenceDays * dailyRate;

  // Get half days
  const halfDayRecords = db.exec(
    "SELECT COUNT(*) as count FROM attendance_records WHERE staff_id = ? AND date LIKE ? AND status = 'HALF_DAY'",
    [staffId, `${monthYear}%`]
  );
  const halfDayCount = halfDayRecords[0]?.count || 0;
  const halfDayDeduction = halfDayCount * (dailyRate / 2);

  // Get advances (GIVEN but not yet DEDUCTED)
  const advanceRecords = db.exec(
    "SELECT SUM(amount) as total FROM salary_advances WHERE staff_id = ? AND status IN ('GIVEN') AND date_requested LIKE ?",
    [staffId, `${monthYear}%`]
  );
  const advancesDeduction = advanceRecords[0]?.total || 0;

  // Calculate
  const grossSalary = staff[0].base_salary + totalOvertime;
  const totalDeductions = absenceDeduction + halfDayDeduction + advancesDeduction;
  const netSalary = grossSalary - totalDeductions;

  return {
    base_salary: staff[0].base_salary,
    total_overtime: totalOvertime,
    absence_days: absenceDays,
    absence_deduction: absenceDeduction,
    half_day_count: halfDayCount,
    half_day_deduction: halfDayDeduction,
    advances_deduction: advancesDeduction,
    other_deductions: 0,
    gross_salary: grossSalary,
    total_deductions: totalDeductions,
    net_salary: netSalary,
  };
}

// GET /api/payroll/dashboard - Dashboard metrics
router.get('/dashboard', (req, res) => {
  try {
    const { month } = req.query;
    const currentMonth = month || new Date().toISOString().slice(0, 7);

    // Get all payroll records for month
    const payrolls = db.exec('SELECT * FROM payroll_records WHERE month_year = ?', [
      currentMonth,
    ]);

    const totalStaff = db.exec('SELECT COUNT(*) as count FROM staff WHERE status = "ACTIVE"')[0]
      ?.count || 0;

    const totalGross = payrolls.reduce((sum, p) => sum + (p.gross_salary || 0), 0);
    const totalDeductions = payrolls.reduce((sum, p) => sum + (p.total_deductions || 0), 0);
    const totalNet = payrolls.reduce((sum, p) => sum + (p.net_salary || 0), 0);

    const paidCount = payrolls.filter((p) => p.status === 'PAID').length;
    const unpaidCount = payrolls.filter((p) => p.status !== 'PAID').length;

    // Get breakdown
    const totalOT = payrolls.reduce((sum, p) => sum + (p.total_overtime || 0), 0);
    const totalAbsence = payrolls.reduce((sum, p) => sum + (p.absence_deduction || 0), 0);
    const totalAdvances = payrolls.reduce((sum, p) => sum + (p.advances_deduction || 0), 0);
    const totalHalfDays = payrolls.reduce((sum, p) => sum + (p.half_day_deduction || 0), 0);

    // Monthly trend (last 3 months)
    const monthlyTrend = [];
    for (let i = 2; i >= 0; i--) {
      const date = new Date();
      date.setMonth(date.getMonth() - i);
      const m = date.toISOString().slice(0, 7);

      const monthPayrolls = db.exec('SELECT SUM(net_salary) as total FROM payroll_records WHERE month_year = ?', [
        m,
      ]);

      monthlyTrend.push({
        month: m,
        net: monthPayrolls[0]?.total || 0,
      });
    }

    res.json({
      success: true,
      data: {
        month: currentMonth,
        total_staff: totalStaff,
        total_gross_payroll: totalGross,
        total_deductions: totalDeductions,
        total_net_payroll: totalNet,
        paid_count: paidCount,
        unpaid_count: unpaidCount,
        breakdown: {
          overtime_total: totalOT,
          absence_total: totalAbsence,
          advances_total: totalAdvances,
          half_days_total: totalHalfDays,
        },
        charts: {
          monthly_trend: monthlyTrend,
        },
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/payroll/generate - Generate payroll for a month
router.post('/generate', (req, res) => {
  try {
    const { month_year, staff_ids, working_days } = req.body;

    if (!month_year) {
      return res.status(400).json({
        success: false,
        message: 'month_year is required (format: "2025-01")',
      });
    }

    // Update working_days config if provided
    if (working_days) {
      const existing = db.exec('SELECT id FROM payroll_config WHERE month_year = ?', [
        month_year,
      ]);
      if (existing.length) {
        db.run('UPDATE payroll_config SET working_days = ? WHERE month_year = ?', [
          working_days,
          month_year,
        ]);
      } else {
        db.run('INSERT INTO payroll_config (month_year, working_days) VALUES (?, ?)', [
          month_year,
          working_days,
        ]);
      }
    }

    // Get staff to process
    let staffToProcess;
    if (staff_ids && Array.isArray(staff_ids) && staff_ids.length > 0) {
      staffToProcess = db.exec(
        'SELECT id FROM staff WHERE status = "ACTIVE" AND id IN (' +
          staff_ids.map(() => '?').join(',') +
          ')',
        staff_ids
      );
    } else {
      staffToProcess = db.exec('SELECT id FROM staff WHERE status = "ACTIVE"');
    }

    const results = [];
    for (const staff of staffToProcess) {
      try {
        const calculation = calculatePayrollForStaff(staff.id, month_year);

        // Check if already exists
        const existing = db.exec(
          'SELECT id FROM payroll_records WHERE staff_id = ? AND month_year = ?',
          [staff.id, month_year]
        );

        if (existing.length) {
          // Update existing
          const updateQuery = `
            UPDATE payroll_records SET
              base_salary = ?, total_overtime = ?, absence_days = ?,
              absence_deduction = ?, half_day_count = ?, half_day_deduction = ?,
              advances_deduction = ?, gross_salary = ?, total_deductions = ?,
              net_salary = ?, status = 'CALCULATED',
              calculated_by = ?, calculated_at = CURRENT_TIMESTAMP
            WHERE staff_id = ? AND month_year = ?
          `;

          db.run(updateQuery, [
            calculation.base_salary,
            calculation.total_overtime,
            calculation.absence_days,
            calculation.absence_deduction,
            calculation.half_day_count,
            calculation.half_day_deduction,
            calculation.advances_deduction,
            calculation.gross_salary,
            calculation.total_deductions,
            calculation.net_salary,
            'system',
            staff.id,
            month_year,
          ]);
        } else {
          // Insert new
          const insertQuery = `
            INSERT INTO payroll_records (
              staff_id, month_year, base_salary, total_overtime, absence_days,
              absence_deduction, half_day_count, half_day_deduction,
              advances_deduction, gross_salary, total_deductions, net_salary,
              status, calculated_by, calculated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
          `;

          db.run(insertQuery, [
            staff.id,
            month_year,
            calculation.base_salary,
            calculation.total_overtime,
            calculation.absence_days,
            calculation.absence_deduction,
            calculation.half_day_count,
            calculation.half_day_deduction,
            calculation.advances_deduction,
            calculation.gross_salary,
            calculation.total_deductions,
            calculation.net_salary,
            'CALCULATED',
            'system',
          ]);
        }

        results.push({
          staff_id: staff.id,
          success: true,
          net_salary: calculation.net_salary,
        });
      } catch (e) {
        results.push({
          staff_id: staff.id,
          success: false,
          error: e.message,
        });
      }
    }

    const successCount = results.filter((r) => r.success).length;
    const totalNet = results
      .filter((r) => r.success)
      .reduce((sum, r) => sum + r.net_salary, 0);

    res.json({
      success: true,
      message: `Payroll calculated for ${successCount} staff`,
      data: {
        month_year,
        processed: successCount,
        total_net_payroll: totalNet,
        results,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/payroll/records - Fetch payroll records
router.get('/records', (req, res) => {
  try {
    const { month, status } = req.query;

    let query = 'SELECT * FROM payroll_records WHERE 1=1';
    const params = [];

    if (month) {
      query += ' AND month_year = ?';
      params.push(month);
    }

    if (status) {
      query += ' AND status = ?';
      params.push(status);
    }

    query += ' ORDER BY month_year DESC, created_at DESC';

    const records = db.exec(query, params);

    // Enrich with staff names
    const enriched = records.map((r) => {
      const staff = db.exec('SELECT name, employee_id FROM staff WHERE id = ?', [r.staff_id]);
      return {
        ...r,
        staff_name: staff[0]?.name || 'Unknown',
        employee_id: staff[0]?.employee_id || 'N/A',
      };
    });

    res.json({
      success: true,
      data: enriched,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/payroll/records/:id - Single payroll breakdown
router.get('/records/:id', (req, res) => {
  try {
    const { id } = req.params;

    const record = db.exec('SELECT * FROM payroll_records WHERE id = ?', [id]);
    if (!record.length) {
      return res.status(404).json({
        success: false,
        message: 'Payroll record not found',
      });
    }

    const staff = db.exec('SELECT name, employee_id, base_salary FROM staff WHERE id = ?', [
      record[0].staff_id,
    ]);

    res.json({
      success: true,
      data: {
        ...record[0],
        staff_name: staff[0]?.name,
        employee_id: staff[0]?.employee_id,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT /api/payroll/records/:id - Update payroll (approve, etc.)
router.put('/records/:id', (req, res) => {
  try {
    const { id } = req.params;
    const { status, notes, approved_by } = req.body;

    const current = db.exec('SELECT * FROM payroll_records WHERE id = ?', [id]);
    if (!current.length) {
      return res.status(404).json({
        success: false,
        message: 'Payroll record not found',
      });
    }

    const query = `
      UPDATE payroll_records SET
        status = ?, notes = ?, approved_by = ?, approved_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `;

    db.run(query, [
      status || current[0].status,
      notes !== undefined ? notes : current[0].notes,
      approved_by || current[0].approved_by,
      id,
    ]);

    const updated = db.exec('SELECT * FROM payroll_records WHERE id = ?', [id]);
    res.json({
      success: true,
      message: 'Payroll record updated',
      data: updated[0],
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/payroll/records/:id/mark-paid - Mark as PAID and create transaction
router.post('/records/:id/mark-paid', (req, res) => {
  try {
    const { id } = req.params;
    const { payment_date, payment_method = 'BANK_TRANSFER', paid_by } = req.body;

    const record = db.exec('SELECT * FROM payroll_records WHERE id = ?', [id]);
    if (!record.length) {
      return res.status(404).json({
        success: false,
        message: 'Payroll record not found',
      });
    }

    if (!payment_date) {
      return res.status(400).json({
        success: false,
        message: 'payment_date is required',
      });
    }

    const staff = db.exec('SELECT name, employee_id FROM staff WHERE id = ?', [
      record[0].staff_id,
    ]);

    // Create Finance transaction
    const transQuery = `
      INSERT INTO transactions (
        category, amount, reference_type, reference_id, date, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `;

    db.run(transQuery, [
      'Staff Salary',
      -record[0].net_salary, // negative = money out
      'payroll_record',
      id,
      payment_date,
      'COMPLETE',
      `Salary payment to ${staff[0]?.name || 'Staff'} for ${record[0].month_year}`,
    ]);

    // Get transaction ID
    const trans = db.exec(
      'SELECT id FROM transactions WHERE reference_type = ? AND reference_id = ? ORDER BY id DESC LIMIT 1',
      ['payroll_record', id]
    );

    const transaction_id = trans[0]?.id || null;

    // Update payroll record
    const updateQuery = `
      UPDATE payroll_records SET
        status = 'PAID',
        payment_date = ?,
        payment_method = ?,
        transaction_id = ?,
        paid_by = ?,
        paid_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `;

    db.run(updateQuery, [payment_date, payment_method, transaction_id, paid_by || 'system', id]);

    // Mark all related advances as DEDUCTED
    db.run(
      "UPDATE salary_advances SET status = 'DEDUCTED', updated_at = CURRENT_TIMESTAMP WHERE staff_id = ? AND status = 'GIVEN' AND date_requested LIKE ?",
      [record[0].staff_id, `${record[0].month_year}%`]
    );

    res.json({
      success: true,
      message: 'Payroll marked as PAID',
      data: {
        payroll_record_id: id,
        transaction_id,
        net_salary_paid: record[0].net_salary,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/payroll/config - Get working days config
router.get('/config', (req, res) => {
  try {
    const { month } = req.query;

    let query = 'SELECT * FROM payroll_config WHERE 1=1';
    const params = [];

    if (month) {
      query += ' AND month_year = ?';
      params.push(month);
    }

    query += ' ORDER BY month_year DESC';

    const configs = db.exec(query, params);
    res.json({ success: true, data: configs });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/payroll/config - Set working days
router.post('/config', (req, res) => {
  try {
    const { month_year, working_days, notes } = req.body;

    if (!month_year || !working_days || working_days <= 0 || working_days > 31) {
      return res.status(400).json({
        success: false,
        message: 'month_year and valid working_days (1-31) are required',
      });
    }

    const existing = db.exec('SELECT id FROM payroll_config WHERE month_year = ?', [month_year]);

    if (existing.length) {
      db.run('UPDATE payroll_config SET working_days = ?, notes = ? WHERE month_year = ?', [
        working_days,
        notes || null,
        month_year,
      ]);
    } else {
      db.run('INSERT INTO payroll_config (month_year, working_days, notes) VALUES (?, ?, ?)', [
        month_year,
        working_days,
        notes || null,
      ]);
    }

    const updated = db.exec('SELECT * FROM payroll_config WHERE month_year = ?', [month_year]);
    res.json({
      success: true,
      message: 'Config saved',
      data: updated[0],
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/payroll/leave/:staffId/:year - Get leave balance
router.get('/leave/:staffId/:year', (req, res) => {
  try {
    const { staffId, year } = req.params;

    const balances = db.exec(
      'SELECT leave_type, allocated, used, (allocated - used) as remaining FROM leave_balance WHERE staff_id = ? AND year = ?',
      [staffId, year]
    );

    res.json({
      success: true,
      data: balances,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/payroll/leave/:staffId - Set leave allocation
router.post('/leave/:staffId', (req, res) => {
  try {
    const { staffId } = req.params;
    const { year, leave_type, allocated } = req.body;

    if (!year || !leave_type || allocated === undefined || allocated < 0) {
      return res.status(400).json({
        success: false,
        message: 'year, leave_type, and allocated (>= 0) are required',
      });
    }

    const existing = db.exec(
      'SELECT id FROM leave_balance WHERE staff_id = ? AND year = ? AND leave_type = ?',
      [staffId, year, leave_type]
    );

    if (existing.length) {
      db.run('UPDATE leave_balance SET allocated = ? WHERE staff_id = ? AND year = ? AND leave_type = ?', [
        allocated,
        staffId,
        year,
        leave_type,
      ]);
    } else {
      db.run(
        'INSERT INTO leave_balance (staff_id, year, leave_type, allocated) VALUES (?, ?, ?, ?)',
        [staffId, year, leave_type, allocated]
      );
    }

    const updated = db.exec(
      'SELECT * FROM leave_balance WHERE staff_id = ? AND year = ? AND leave_type = ?',
      [staffId, year, leave_type]
    );

    res.json({
      success: true,
      message: 'Leave allocation saved',
      data: updated[0],
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
```

---

### STEP 3: Mount Routes in Server

**File to modify**: `backend/server.js`

Add at the top with other imports:
```javascript
import staffRouter from './routes/staff.js';
import attendanceRouter from './routes/attendance.js';
import overtimeRouter from './routes/overtime.js';
import advancesRouter from './routes/advances.js';
import payrollRouter from './routes/payroll.js';
```

Before `app.listen()`, add:
```javascript
// Payroll routes
app.use('/api/payroll/staff', staffRouter);
app.use('/api/payroll/attendance', attendanceRouter);
app.use('/api/payroll/overtime', overtimeRouter);
app.use('/api/payroll/advances', advancesRouter);
app.use('/api/payroll', payrollRouter);
```

---

## PHASE 2: FRONTEND API CLIENT (Day 5)

**File to modify**: `frontend/src/services/api.js`

Add these functions to the API client (follow your existing pattern):

```javascript
// STAFF API
export const staffAPI = {
  getAll: (filters) => api.get('/payroll/staff', { params: filters }),
  create: (data) => api.post('/payroll/staff', data),
  getById: (id) => api.get(`/payroll/staff/${id}`),
  update: (id, data) => api.put(`/payroll/staff/${id}`, data),
  delete: (id) => api.delete(`/payroll/staff/${id}`),
};

// ATTENDANCE API
export const attendanceAPI = {
  create: (data) => api.post('/payroll/attendance', data),
  bulkCreate: (data) => api.post('/payroll/attendance/bulk', data),
  getAll: (filters) => api.get('/payroll/attendance', { params: filters }),
  update: (id, data) => api.put(`/payroll/attendance/${id}`, data),
  delete: (id) => api.delete(`/payroll/attendance/${id}`),
};

// OVERTIME API
export const overtimeAPI = {
  create: (data) => api.post('/payroll/overtime', data),
  getAll: (filters) => api.get('/payroll/overtime', { params: filters }),
  update: (id, data) => api.put(`/payroll/overtime/${id}`, data),
  delete: (id) => api.delete(`/payroll/overtime/${id}`),
};

// ADVANCES API
export const advancesAPI = {
  create: (data) => api.post('/payroll/advances', data),
  getAll: (filters) => api.get('/payroll/advances', { params: filters }),
  update: (id, data) => api.put(`/payroll/advances/${id}`, data),
};

// PAYROLL API
export const payrollAPI = {
  getDashboard: (params) => api.get('/payroll/dashboard', { params }),
  generate: (data) => api.post('/payroll/generate', data),
  getRecords: (filters) => api.get('/payroll/records', { params: filters }),
  getRecordById: (id) => api.get(`/payroll/records/${id}`),
  updateRecord: (id, data) => api.put(`/payroll/records/${id}`, data),
  markAsPaid: (id, data) => api.post(`/payroll/records/${id}/mark-paid`, data),
  getConfig: (params) => api.get('/payroll/config', { params }),
  setConfig: (data) => api.post('/payroll/config', data),
  getLeaveBalance: (staffId, year) => api.get(`/payroll/leave/${staffId}/${year}`),
  setLeaveAllocation: (staffId, data) => api.post(`/payroll/leave/${staffId}`, data),
};
```

---

## PHASE 2: FRONTEND PAGES (Days 5-7)

Will provide detailed component code next. For now, create these placeholder pages:

1. `frontend/src/pages/StaffDirectory.jsx`
2. `frontend/src/pages/StaffProfile.jsx`
3. `frontend/src/pages/PayrollDashboard.jsx`
4. `frontend/src/pages/PayrollBreakdown.jsx`
5. `frontend/src/pages/AttendancePage.jsx`

---

## TESTING CHECKLIST (BEFORE SUBMITTING)

### Database Tests
- [ ] All 7 tables created successfully
- [ ] Foreign keys work (can't insert invalid staff_id)
- [ ] Unique constraints enforced (staff can't have 2 records for same date)
- [ ] Indexes created

### API Tests (Use Postman or curl)
- [ ] POST /api/payroll/staff → Creates staff
- [ ] GET /api/payroll/staff → Lists all staff
- [ ] POST /api/payroll/attendance → Records attendance
- [ ] POST /api/payroll/overtime → Records OT (auto-calculates amount)
- [ ] POST /api/payroll/advances?status=GIVEN → Creates Finance transaction immediately
- [ ] POST /api/payroll/generate → Calculates payroll correctly
  - Example: Base 3000, 1 day absent (daily rate 125), 10 OT hours @ 1.5x (RM 187.50 if hourly rate is 12.5)
  - Gross: 3000 + 187.50 = 3187.50
  - Deductions: 125 (absence) = 125
  - Net: 3062.50
- [ ] POST /api/payroll/records/:id/mark-paid → Creates Finance transaction AND updates advances to DEDUCTED

### Manual Testing
- [ ] Create 2 test staff
- [ ] Record attendance (1 absent, 1 present)
- [ ] Add OT for one staff
- [ ] Give advance to one staff (check Finance transaction created immediately)
- [ ] Generate payroll
- [ ] Approve payroll
- [ ] Mark as paid (check Finance transaction created, advances marked DEDUCTED)

---

## SUCCESS CRITERIA

- ✅ All 7 database tables created with correct schema
- ✅ All 25+ API endpoints working (CRUD for each module)
- ✅ Payroll calculation formula accurate
- ✅ Transactions created at correct times (advance GIVEN, payroll PAID)
- ✅ Finance integration working (can see salary transactions in existing Finance module)
- ✅ No data loss or constraint violations
- ✅ Error messages clear and helpful

---

**Ready to proceed?** Start with database.js modifications, then create the 5 route files, then mount them in server.js.

Report progress after each step.
