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
      status TEXT DEFAULT 'PROCESSED',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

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
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (statement_id) REFERENCES statements(id),
      FOREIGN KEY (category_id) REFERENCES categories(id)
    )
  `);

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

  saveToDisk();
  console.log('Database initialized successfully.');
  return wrapper;
}

export { saveToDisk };
export default { getDb, getDbAsync, initializeDatabase, saveToDisk };
