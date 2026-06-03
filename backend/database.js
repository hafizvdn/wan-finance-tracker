import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Determine DB path: use APP_USER_DATA env var if set (Electron packaged app),
// otherwise use project-relative path (development)
const dbPath = process.env.APP_USER_DATA
  ? path.join(process.env.APP_USER_DATA, 'wan_advertising.db')
  : path.join(__dirname, '..', 'data', 'wan_advertising.db');

const dataDir = path.dirname(dbPath);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

let db = null;

export function getDb() {
  if (!db) {
    throw new Error('Database not initialized. Call initializeDatabase() first.');
  }
  return db;
}

export async function initializeDatabase() {
  if (db) return db;

  // Open database (creates if doesn't exist)
  db = new Database(dbPath);

  // Enable foreign keys
  db.pragma('foreign_keys = ON');

  // Create tables
  db.exec(`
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
      file_hash TEXT UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.exec(`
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

  db.exec(`
    CREATE TABLE IF NOT EXISTS category_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL,
      keyword TEXT NOT NULL,
      priority INTEGER DEFAULT 0,
      FOREIGN KEY (category_id) REFERENCES categories(id)
    )
  `);

  db.exec(`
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
      reference_type TEXT,
      reference_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (statement_id) REFERENCES statements(id),
      FOREIGN KEY (category_id) REFERENCES categories(id)
    )
  `);

  db.exec(`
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

  // Note: staff_payments table is LEGACY and no longer used.
  // The payroll module (payroll_records) replaced it.
  // Keeping the table definition here for backward compatibility with old data,
  // but no new records should be inserted into this table.

  db.exec(`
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

  db.exec(`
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

  db.exec(`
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

  db.exec(`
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

  db.exec(`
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

  db.exec(`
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

  db.exec(`
    CREATE TABLE IF NOT EXISTS payroll_config (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      month_year TEXT UNIQUE NOT NULL,
      working_days INTEGER DEFAULT 26,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create indexes
  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(transaction_date)',
    'CREATE INDEX IF NOT EXISTS idx_tx_merchant ON transactions(merchant_name)',
    'CREATE INDEX IF NOT EXISTS idx_tx_category ON transactions(category_id)',
    'CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status)',
    'CREATE INDEX IF NOT EXISTS idx_tx_statement ON transactions(statement_id)',
    'CREATE INDEX IF NOT EXISTS idx_tx_archived ON transactions(is_archived)',
    'CREATE INDEX IF NOT EXISTS idx_tf_transaction ON transaction_files(transaction_id)',
    'CREATE INDEX IF NOT EXISTS idx_cr_keyword ON category_rules(keyword)',
    'CREATE INDEX IF NOT EXISTS idx_cr_category ON category_rules(category_id)',
    'CREATE INDEX IF NOT EXISTS idx_staff_status ON staff(status)',
    'CREATE INDEX IF NOT EXISTS idx_staff_department ON staff(department)',
    'CREATE INDEX IF NOT EXISTS idx_attendance_staff_date ON attendance_records(staff_id, date)',
    'CREATE INDEX IF NOT EXISTS idx_overtime_staff_date ON overtime_records(staff_id, date)',
    'CREATE INDEX IF NOT EXISTS idx_advances_staff_status ON salary_advances(staff_id, status)',
    'CREATE INDEX IF NOT EXISTS idx_advances_transaction ON salary_advances(transaction_id)',
    'CREATE INDEX IF NOT EXISTS idx_leave_staff_year ON leave_balance(staff_id, year)',
    'CREATE INDEX IF NOT EXISTS idx_payroll_staff_month ON payroll_records(staff_id, month_year)',
    'CREATE INDEX IF NOT EXISTS idx_payroll_status ON payroll_records(status)',
    'CREATE INDEX IF NOT EXISTS idx_payroll_transaction ON payroll_records(transaction_id)',
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_statements_file_hash ON statements(file_hash)',
  ];

  for (const idx of indexes) {
    try {
      db.exec(idx);
    } catch (e) {
      console.warn(`Index creation failed: ${idx}`, e.message);
    }
  }

  // Seed categories
  const categoryCount = db.prepare('SELECT COUNT(*) as cnt FROM categories').get();
  if (categoryCount.cnt === 0) {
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
      ['Salary Advance', 'Staff salary advance payments', '#FFA726', 1],
    ];

    const insertCat = db.transaction(() => {
      const stmt = db.prepare(
        'INSERT INTO categories (category_name, description, color_code, is_staff_related) VALUES (?, ?, ?, ?)'
      );
      for (const cat of categories) {
        stmt.run(...cat);
      }
    });
    insertCat();
  }

  // Seed category rules
  const ruleCount = db.prepare('SELECT COUNT(*) as cnt FROM category_rules').get();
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

    const insertRules = db.transaction(() => {
      const stmt = db.prepare(
        'INSERT INTO category_rules (category_id, keyword, priority) VALUES (?, ?, ?)'
      );
      for (const rule of rules) {
        stmt.run(...rule);
      }
    });
    insertRules();
  }

  console.log(`Database initialized successfully at: ${dbPath}`);
  return db;
}

export default { getDb, initializeDatabase };
