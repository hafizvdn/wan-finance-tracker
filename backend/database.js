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

  // Note: the legacy `staff_payments` table has been fully removed from the app.
  // The payroll module (payroll_records) replaced it. It is no longer created,
  // referenced, or written to anywhere in the codebase.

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

  // Schema changes are applied via the versioned migration runner below
  // (see MIGRATIONS / PRAGMA user_version at the end of this function).

  // ── Category definitions (Malay) ────────────────────────────────────────────
  const CATEGORIES = [
    // [name, description, color, is_staff_related]
    ['Hasil Perniagaan',       'Duit masuk dari client, bayaran projek, invois',              '#4CAF50', 0],
    ['Gaji Pekerja Tetap',     'Gaji bulanan, elaun, bonus pekerja tetap',                    '#F44336', 1],
    ['Upah Pekerja Part Time', 'Bayaran harian, upah ikut projek, kontraktor',                '#FF9800', 1],
    ['Operasi & Lapangan',     'Minyak lori, duit makan, elaun pemasangan, toll, parking',    '#2196F3', 0],
    ['Pembelian & Bekalan',    'Bahan mentah, alatan, stok jual semula, bekalan pejabat, spare part', '#FF5722', 0],
    ['Caruman Wajib',          'KWSP, PERKESO, caruman berkanun',                             '#9C27B0', 0],
    ['Utiliti',                'Elektrik, air, internet, telefon',                            '#00BCD4', 0],
    ['Sewa & Hartanah',        'Sewa premis, deposit pejabat',                                '#795548', 0],
    ['Cukai & Kerajaan',       'LHDN, duti setem, SST, bayaran kerajaan',                    '#607D8B', 0],
    ['Pindahan & Lain-lain',   'Pindahan dalaman, bayaran balik, transaksi tidak dikenalpasti','#9E9E9E', 0],
  ];

  // ── Category rules: [category_name, keyword, priority] ──────────────────────
  const RULES_BY_NAME = [
    // Hasil Perniagaan — credit/income markers
    ['Hasil Perniagaan', 'INVOIS',          100],
    ['Hasil Perniagaan', 'CLIENT',          100],
    ['Hasil Perniagaan', 'PAYMENT RECEIVE', 95],
    ['Hasil Perniagaan', 'BAYARAN MASUK',   95],

    // Gaji Pekerja Tetap
    ['Gaji Pekerja Tetap', 'SALARY',        100],
    ['Gaji Pekerja Tetap', 'GAJI',          100],
    ['Gaji Pekerja Tetap', 'PAYROLL',       100],
    ['Gaji Pekerja Tetap', 'ELAUN',         90],
    ['Gaji Pekerja Tetap', 'BONUS',         90],

    // Upah Pekerja Part Time
    ['Upah Pekerja Part Time', 'UPAH',       100],
    ['Upah Pekerja Part Time', 'FREELANCE',  95],
    ['Upah Pekerja Part Time', 'FREELANCER', 95],
    ['Upah Pekerja Part Time', 'KONTRAKTOR', 95],
    ['Upah Pekerja Part Time', 'PART TIME',  95],
    ['Upah Pekerja Part Time', 'DESIGNER',   85],

    // Operasi & Lapangan
    ['Operasi & Lapangan', 'PETROL',     90],
    ['Operasi & Lapangan', 'PETRONAS',   90],
    ['Operasi & Lapangan', 'SHELL',      90],
    ['Operasi & Lapangan', 'FUEL',       90],
    ['Operasi & Lapangan', 'MINYAK',     90],
    ['Operasi & Lapangan', 'TOLL',       85],
    ['Operasi & Lapangan', 'PARKING',    85],
    ['Operasi & Lapangan', 'GRAB',       80],
    ['Operasi & Lapangan', 'MAKAN',      80],
    ['Operasi & Lapangan', 'FOOD',       75],
    ['Operasi & Lapangan', 'NILE',       75],
    ['Operasi & Lapangan', 'PEMASANGAN', 85],

    // Pembelian & Bekalan
    ['Pembelian & Bekalan', 'PEMBELIAN',   95],
    ['Pembelian & Bekalan', 'BEKALAN',     95],
    ['Pembelian & Bekalan', 'STOK',        90],
    ['Pembelian & Bekalan', 'BAHAN',       85],
    ['Pembelian & Bekalan', 'ALATAN',      85],
    ['Pembelian & Bekalan', 'PERALATAN',   85],
    ['Pembelian & Bekalan', 'SPARE PART',  90],
    ['Pembelian & Bekalan', 'KOMPONEN',    85],
    ['Pembelian & Bekalan', 'TONER',       80],
    ['Pembelian & Bekalan', 'STATIONERY',  80],
    ['Pembelian & Bekalan', 'HARDWARE',    80],

    // Caruman Wajib
    ['Caruman Wajib', 'KWSP',                  100],
    ['Caruman Wajib', 'EPF',                   100],
    ['Caruman Wajib', 'PERKESO',               100],
    ['Caruman Wajib', 'SOCSO',                 100],
    ['Caruman Wajib', 'KUMPULAN WANG SIMPANAN', 100],

    // Utiliti
    ['Utiliti', 'TNB',      90],
    ['Utiliti', 'TENAGA',   90],
    ['Utiliti', 'TELEKOM',  90],
    ['Utiliti', 'CELCOM',   90],
    ['Utiliti', 'MAXIS',    90],
    ['Utiliti', 'DIGI',     90],
    ['Utiliti', 'U MOBILE', 90],
    ['Utiliti', 'INTERNET', 85],
    ['Utiliti', 'ELEKTRIK', 85],

    // Sewa & Hartanah
    ['Sewa & Hartanah', 'SEWA',    100],
    ['Sewa & Hartanah', 'RENT',    100],
    ['Sewa & Hartanah', 'DEPOSIT', 85],

    // Cukai & Kerajaan
    ['Cukai & Kerajaan', 'LHDN',       100],
    ['Cukai & Kerajaan', 'STAMP DUTY', 100],
    ['Cukai & Kerajaan', 'SST DR',     100],
    ['Cukai & Kerajaan', 'SST',         95],
    ['Cukai & Kerajaan', 'CUKAI',       95],

    // Pindahan & Lain-lain (low priority — catches the rest)
    ['Pindahan & Lain-lain', 'PINDAHAN',  50],
    ['Pindahan & Lain-lain', 'TRANSFER',  40],
    ['Pindahan & Lain-lain', 'REFUND',    50],
    ['Pindahan & Lain-lain', 'BAYARAN BALIK', 55],
  ];

  // ── Versioned migration runner ───────────────────────────────────────────────
  // Uses SQLite's built-in PRAGMA user_version as a monotonic schema version.
  // Each migration runs exactly once, in order, all inside a single transaction.
  // IMPORTANT: migrations must NEVER destroy user data (categorizations, notes…).
  const MIGRATIONS = [
    // v1 — baseline: ensure statements.stored_file_name exists on older DBs
    (d) => {
      try { d.exec('ALTER TABLE statements ADD COLUMN stored_file_name TEXT'); } catch (_) {}
    },

    // v2 — seed/upsert categories + rules idempotently.
    //      Replaces the old boot-time reseed that wiped transactions.category_id.
    //      Existing categories are updated in place (never deleted), so manual
    //      transaction categorizations are preserved.
    (d) => {
      const upsertCat = d.prepare(`
        INSERT INTO categories (category_name, description, color_code, is_staff_related)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(category_name) DO UPDATE SET
          description      = excluded.description,
          color_code       = excluded.color_code,
          is_staff_related = excluded.is_staff_related
      `);
      for (const cat of CATEGORIES) upsertCat.run(...cat);

      // Rules carry no user data — safe to rebuild against current category ids.
      const catMap = new Map(
        d.prepare('SELECT id, category_name FROM categories').all().map(r => [r.category_name, r.id])
      );
      d.exec('DELETE FROM category_rules');
      const insertRule = d.prepare(
        'INSERT INTO category_rules (category_id, keyword, priority) VALUES (?, ?, ?)'
      );
      for (const [name, keyword, priority] of RULES_BY_NAME) {
        const id = catMap.get(name);
        if (id) insertRule.run(id, keyword, priority);
      }
    },

    // v3 — staff-payment tagging. Adds a payment_type (SALARY / ADVANCE / BALANCE)
    //      and a normalised staff_name to each transaction, so salary payments can
    //      be grouped per person even when staff change month to month or are paid
    //      weekly. Also stops treating statutory contributions (KWSP / PERKESO) as
    //      staff salary, so they no longer appear in the Staff Payroll summary.
    (d) => {
      try { d.exec('ALTER TABLE transactions ADD COLUMN payment_type TEXT'); } catch (_) {}
      try { d.exec('ALTER TABLE transactions ADD COLUMN staff_name TEXT'); } catch (_) {}
      try { d.exec("UPDATE categories SET is_staff_related = 0 WHERE category_name = 'Caruman Wajib'"); } catch (_) {}
    },

    // v4 — salary month: which work-month a staff payment is FOR. Salary/balance
    //      are paid the following month and advances within the same month, so the
    //      payment date alone doesn't tell you the salary period.
    (d) => {
      try { d.exec('ALTER TABLE transactions ADD COLUMN salary_month TEXT'); } catch (_) {}
    },
  ];

  const runMigrations = db.transaction(() => {
    const from = db.pragma('user_version', { simple: true });
    for (let i = from; i < MIGRATIONS.length; i++) {
      MIGRATIONS[i](db);
      db.pragma(`user_version = ${i + 1}`);
    }
    return { from, to: MIGRATIONS.length };
  });
  const { from, to } = runMigrations();
  if (from !== to) {
    console.log(`Migrations applied: user_version ${from} -> ${to}.`);
  } else {
    console.log(`No migrations needed (user_version = ${to}).`);
  }

  console.log(`Database initialized successfully at: ${dbPath}`);
  return db;
}

export default { getDb, initializeDatabase };
