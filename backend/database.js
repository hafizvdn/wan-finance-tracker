import initSqlJs from 'sql.js';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = path.join(__dirname, '..', 'data', 'wan_advertising.db');

const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

let db = null;
let SQL = null;

// Auto-save interval
let saveTimer = null;

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (db) {
      const data = db.export();
      fs.writeFileSync(DB_PATH, Buffer.from(data));
    }
  }, 500);
}

function saveToDisk() {
  if (db) {
    const data = db.export();
    fs.writeFileSync(DB_PATH, Buffer.from(data));
  }
}

/**
 * Wrapper that gives a better-sqlite3-like API over sql.js
 */
class DbWrapper {
  constructor(sqlDb) {
    this._db = sqlDb;
  }

  prepare(sql) {
    return new StmtWrapper(this._db, sql);
  }

  exec(sql) {
    this._db.run(sql);
    scheduleSave();
  }

  pragma(p) {
    try { this._db.run(`PRAGMA ${p}`); } catch(e) { /* ignore */ }
  }

  transaction(fn) {
    return (...args) => {
      this._db.run('BEGIN TRANSACTION');
      try {
        fn(...args);
        this._db.run('COMMIT');
        scheduleSave();
      } catch (e) {
        this._db.run('ROLLBACK');
        throw e;
      }
    };
  }
}

class StmtWrapper {
  constructor(sqlDb, sql) {
    this._db = sqlDb;
    this._sql = sql;
  }

  run(...params) {
    const flatParams = this._flattenParams(params);
    this._db.run(this._sql, flatParams);
    scheduleSave();
    // Return info about the last operation
    const lastId = this._db.exec('SELECT last_insert_rowid() as id');
    const changes = this._db.exec('SELECT changes() as cnt');
    return {
      lastInsertRowid: lastId.length > 0 ? lastId[0].values[0][0] : 0,
      changes: changes.length > 0 ? changes[0].values[0][0] : 0,
    };
  }

  get(...params) {
    const flatParams = this._flattenParams(params);
    const stmt = this._db.prepare(this._sql);
    stmt.bind(flatParams);
    let result = null;
    if (stmt.step()) {
      result = stmt.getAsObject();
    }
    stmt.free();
    return result;
  }

  all(...params) {
    const flatParams = this._flattenParams(params);
    const results = [];
    const stmt = this._db.prepare(this._sql);
    stmt.bind(flatParams);
    while (stmt.step()) {
      results.push(stmt.getAsObject());
    }
    stmt.free();
    return results;
  }

  _flattenParams(params) {
    if (params.length === 0) return [];
    if (params.length === 1 && Array.isArray(params[0])) return params[0];
    return params;
  }
}

export async function initSql() {
  if (!SQL) {
    SQL = await initSqlJs();
  }
  return SQL;
}

export async function getDbAsync() {
  if (db) return new DbWrapper(db);
  await initSql();

  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  return new DbWrapper(db);
}

// Synchronous getter - only works after init
export function getDb() {
  if (!db) throw new Error('Database not initialized. Call initializeDatabase() first.');
  return new DbWrapper(db);
}

export async function initializeDatabase() {
  const wrapper = await getDbAsync();

  wrapper.exec(`
    CREATE TABLE IF NOT EXISTS statements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_name TEXT NOT NULL,
      upload_date DATETIME DEFAULT CURRENT_TIMESTAMP,
      month_year TEXT NOT NULL,
      bank_name TEXT NOT NULL DEFAULT 'Bank Muamalat',
      account_number TEXT,
      account_holder TEXT,
      opening_balance REAL,
      closing_balance REAL,
      total_withdrawals REAL,
      total_deposits REAL,
      credit_count INTEGER DEFAULT 0,
      debit_count INTEGER DEFAULT 0,
      status TEXT DEFAULT 'PROCESSED',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Migration: Add credit_count and debit_count if they don't exist
  try {
    wrapper.exec(`ALTER TABLE statements ADD COLUMN credit_count INTEGER DEFAULT 0`);
  } catch (e) { /* column already exists */ }
  try {
    wrapper.exec(`ALTER TABLE statements ADD COLUMN debit_count INTEGER DEFAULT 0`);
  } catch (e) { /* column already exists */ }


  wrapper.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_name TEXT NOT NULL UNIQUE,
      description TEXT,
      color_code TEXT,
      icon TEXT,
      is_staff_related BOOLEAN DEFAULT 0,
      is_active BOOLEAN DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  wrapper.exec(`
    CREATE TABLE IF NOT EXISTS category_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL,
      keyword TEXT NOT NULL,
      priority INTEGER DEFAULT 0,
      FOREIGN KEY (category_id) REFERENCES categories(id)
    )
  `);

  wrapper.exec(`
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      statement_id INTEGER NOT NULL,
      transaction_date DATE NOT NULL,
      merchant_name TEXT NOT NULL,
      description TEXT,
      transaction_type TEXT NOT NULL,
      amount REAL NOT NULL,
      balance_after REAL,
      reference_no TEXT,
      category_id INTEGER,
      status TEXT DEFAULT 'UNCATEGORIZED',
      notes TEXT,
      is_archived BOOLEAN DEFAULT 0,
      archived_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (statement_id) REFERENCES statements(id),
      FOREIGN KEY (category_id) REFERENCES categories(id)
    )
  `);

  // Migration: Add is_archived and archived_at if they don't exist
  try {
    wrapper.exec(`ALTER TABLE transactions ADD COLUMN is_archived BOOLEAN DEFAULT 0`);
  } catch (e) { /* column already exists */ }
  try {
    wrapper.exec(`ALTER TABLE transactions ADD COLUMN archived_at DATETIME`);
  } catch (e) { /* column already exists */ }

  wrapper.exec(`
    CREATE TABLE IF NOT EXISTS transaction_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id INTEGER NOT NULL,
      file_path TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_type TEXT,
      file_size INTEGER,
      mime_type TEXT,
      uploaded_date DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (transaction_id) REFERENCES transactions(id)
    )
  `);

  wrapper.exec(`
    CREATE TABLE IF NOT EXISTS staff_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id INTEGER NOT NULL,
      staff_name TEXT NOT NULL,
      staff_id TEXT,
      payment_month TEXT NOT NULL,
      salary_amount REAL NOT NULL,
      notes TEXT,
      FOREIGN KEY (transaction_id) REFERENCES transactions(id)
    )
  `);

  // Indexes
  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(transaction_date)',
    'CREATE INDEX IF NOT EXISTS idx_tx_merchant ON transactions(merchant_name)',
    'CREATE INDEX IF NOT EXISTS idx_tx_category ON transactions(category_id)',
    'CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status)',
    'CREATE INDEX IF NOT EXISTS idx_tx_statement ON transactions(statement_id)',
    'CREATE INDEX IF NOT EXISTS idx_tf_transaction ON transaction_files(transaction_id)',
    'CREATE INDEX IF NOT EXISTS idx_sp_staff_month ON staff_payments(staff_name, payment_month)',
  ];
  for (const idx of indexes) {
    try { wrapper.exec(idx); } catch(e) { /* ignore if exists */ }
  }

  // Seed categories
  const count = wrapper.prepare('SELECT COUNT(*) as cnt FROM categories').get();
  if (count.cnt === 0) {
    const categories = [
      ['Staff Salary', 'Monthly salary payments (10+ staff)', '#FF6B6B', 1],
      ['Media Buying', 'Google Ads, Facebook, TikTok, digital marketing', '#4ECDC4', 0],
      ['Freelancer', 'Freelance designers, content creators, etc', '#FFE66D', 0],
      ['Office Rent', 'Office space rental and maintenance', '#95E1D3', 0],
      ['Utilities', 'Internet, phone, electricity, water', '#F38181', 0],
      ['Equipment', 'Computers, cameras, software licenses', '#AA96DA', 0],
      ['Office Supplies', 'Stationery, printing, office materials, meals', '#FCBAD3', 0],
      ['Transport', 'Vehicle, fuel, parking, courier', '#A8DADC', 0],
      ['Professional Fees', 'Accountant, lawyer, consultants', '#B8E0D2', 0],
      ['Banking', 'Bank fees, interest, charges', '#D6E0F0', 0],
      ['Other', 'Miscellaneous expenses', '#ECEFF1', 0],
      ['Income', 'Client payments, revenue, deposits', '#C8E6C9', 0],
    ];

    const insertCat = wrapper.transaction(() => {
      for (const cat of categories) {
        wrapper.prepare(
          'INSERT INTO categories (category_name, description, color_code, is_staff_related) VALUES (?, ?, ?, ?)'
        ).run(...cat);
      }
    });
    insertCat();
  }

  // Seed category rules
  const ruleCount = wrapper.prepare('SELECT COUNT(*) as cnt FROM category_rules').get();
  if (ruleCount.cnt === 0) {
    const rules = [
      [1, 'SALARY', 100], [1, 'GAJI', 100], [1, 'PAYROLL', 100],
      [2, 'GOOGLE', 90], [2, 'FACEBOOK', 90], [2, 'TIKTOK', 90], [2, 'META', 90],
      [3, 'DESIGNER', 85], [3, 'FREELANCER', 85], [3, 'FREELANCE', 85],
      [4, 'RENT', 80], [4, 'SEWA', 80],
      [5, 'U MOBILE', 80], [5, 'INTERNET', 80], [5, 'TELEKOM', 80], [5, 'TENAGA', 80],
      [5, 'CELCOM', 80], [5, 'MAXIS', 80], [5, 'DIGI', 80],
      [6, 'ADOBE', 75], [6, 'MICROSOFT', 75], [6, 'SOFTWARE', 75],
      [7, 'NILE', 70], [7, 'FOOD', 70], [7, 'STATIONERY', 70],
      [8, 'REDBUS', 65], [8, 'FUEL', 65], [8, 'PETROL', 65],
      [8, 'PETRONAS', 65], [8, 'SHELL', 65], [8, 'GRAB', 65], [8, 'PARKING', 65],
      [10, 'BANK FEE', 50], [10, 'SERVICE CHARGE', 50], [10, 'INTEREST', 50],
      [12, 'DEPOSIT', 40], [12, 'TRANSFER IN', 40],
    ];

    const insertRules = wrapper.transaction(() => {
      for (const rule of rules) {
        wrapper.prepare(
          'INSERT INTO category_rules (category_id, keyword, priority) VALUES (?, ?, ?)'
        ).run(...rule);
      }
    });
    insertRules();
  }

  // ========== PAYROLL MODULE TABLES ==========

  wrapper.exec(`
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
      base_salary REAL NOT NULL,
      status TEXT DEFAULT 'ACTIVE',
      bank_account_number TEXT,
      bank_name TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  wrapper.exec(`
    CREATE TABLE IF NOT EXISTS attendance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id INTEGER NOT NULL,
      date DATE NOT NULL,
      check_in TEXT,
      check_out TEXT,
      status TEXT NOT NULL,
      leave_type TEXT,
      notes TEXT,
      created_by TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (staff_id) REFERENCES staff(id),
      UNIQUE (staff_id, date)
    )
  `);

  wrapper.exec(`
    CREATE TABLE IF NOT EXISTS overtime_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id INTEGER NOT NULL,
      date DATE NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      total_hours REAL NOT NULL,
      multiplier REAL DEFAULT 1.5,
      calculated_amount REAL,
      notes TEXT,
      created_by TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (staff_id) REFERENCES staff(id)
    )
  `);

  wrapper.exec(`
    CREATE TABLE IF NOT EXISTS salary_advances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      date_requested DATE NOT NULL,
      date_given DATE,
      status TEXT DEFAULT 'PENDING',
      notes TEXT,
      transaction_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (staff_id) REFERENCES staff(id),
      FOREIGN KEY (transaction_id) REFERENCES transactions(id)
    )
  `);

  wrapper.exec(`
    CREATE TABLE IF NOT EXISTS leave_balance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id INTEGER NOT NULL,
      year INTEGER NOT NULL,
      leave_type TEXT NOT NULL,
      allocated INTEGER DEFAULT 0,
      used INTEGER DEFAULT 0,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (staff_id) REFERENCES staff(id),
      UNIQUE (staff_id, year, leave_type)
    )
  `);

  wrapper.exec(`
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
      status TEXT DEFAULT 'DRAFT',
      payment_date DATE,
      payment_method TEXT,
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
      FOREIGN KEY (staff_id) REFERENCES staff(id),
      FOREIGN KEY (transaction_id) REFERENCES transactions(id),
      UNIQUE (staff_id, month_year)
    )
  `);

  wrapper.exec(`
    CREATE TABLE IF NOT EXISTS payroll_config (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      month_year TEXT UNIQUE NOT NULL,
      working_days INTEGER DEFAULT 26,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Payroll module indexes
  const payrollIndexes = [
    'CREATE INDEX IF NOT EXISTS idx_staff_status ON staff(status)',
    'CREATE INDEX IF NOT EXISTS idx_staff_department ON staff(department)',
    'CREATE INDEX IF NOT EXISTS idx_attendance_staff_date ON attendance_records(staff_id, date)',
    'CREATE INDEX IF NOT EXISTS idx_overtime_staff_date ON overtime_records(staff_id, date)',
    'CREATE INDEX IF NOT EXISTS idx_advances_staff_status ON salary_advances(staff_id, status)',
    'CREATE INDEX IF NOT EXISTS idx_leave_staff_year ON leave_balance(staff_id, year)',
    'CREATE INDEX IF NOT EXISTS idx_payroll_staff_month ON payroll_records(staff_id, month_year)',
    'CREATE INDEX IF NOT EXISTS idx_payroll_status ON payroll_records(status)',
  ];
  for (const idx of payrollIndexes) {
    try { wrapper.exec(idx); } catch(e) { /* ignore */ }
  }

  // Add reference columns to transactions table (safe to run multiple times)
  try { wrapper.exec('ALTER TABLE transactions ADD COLUMN reference_type TEXT'); } catch(e) { /* already exists */ }
  try { wrapper.exec('ALTER TABLE transactions ADD COLUMN reference_id INTEGER'); } catch(e) { /* already exists */ }

  // Add file_hash column to statements table for duplicate detection
  try { wrapper.exec('ALTER TABLE statements ADD COLUMN file_hash TEXT'); } catch(e) { /* already exists */ }
  try { wrapper.exec('CREATE UNIQUE INDEX idx_statements_file_hash ON statements(file_hash)'); } catch(e) { /* already exists */ }

  // Seed "Salary Advance" category if it doesn't exist
  const advCatCount = wrapper.prepare("SELECT COUNT(*) as cnt FROM categories WHERE category_name = 'Salary Advance'").get();
  if (advCatCount.cnt === 0) {
    wrapper.prepare(
      'INSERT INTO categories (category_name, description, color_code, is_staff_related) VALUES (?, ?, ?, ?)'
    ).run('Salary Advance', 'Staff salary advance payments', '#FFA726', 1);
  }

  saveToDisk();
  console.log('Database initialized successfully.');
  return wrapper;
}

export { saveToDisk };
export default { getDb, getDbAsync, initializeDatabase, saveToDisk };
