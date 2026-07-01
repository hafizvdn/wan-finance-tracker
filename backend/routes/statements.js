import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import pdf from 'pdf-parse';
import { getDb } from '../database.js';
import { parseStatementPDF as parsePublicBank } from '../utils/pdfParser.js';
import { parseStatementPDF as parseMuamalat } from '../utils/pdfParserMuamalat.js';
import { suggestCategory, loadRules } from '../utils/categorizer.js';
import { findMatchingPayrollTransaction } from '../utils/reconciliation.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = Router();

// Determine upload directory: use APP_USER_DATA if set (Electron),
// otherwise use project-relative path (development)
const baseDir = process.env.APP_USER_DATA || path.join(__dirname, '..', '..');
const uploadsDir = path.join(baseDir, 'uploads', 'statements');

const storage = multer.diskStorage({
  destination: uploadsDir,
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}_${file.originalname}`;
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'));
    }
  },
  limits: { fileSize: 50 * 1024 * 1024 },
});

// POST /api/statements/upload
router.post('/upload', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No file uploaded' });
    }

    const filePath = req.file.path;
    const fileName = req.file.originalname;
    const requestedBankType = req.body.bank_type || 'PUBLIC_BANK'; // ✅ GET FROM USER

    // ═══════════════════════════════════════════════════════════════
    // 🛡️ LAYER 1 & 2: FILE HASH & MONTH DUPLICATE DETECTION
    // ═══════════════════════════════════════════════════════════════
    // Read file buffer from disk for hash calculation
    const fileBuffer = fs.readFileSync(filePath);
    const fileHash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
    const db = getDb();

    // Check Layer 1: Exact file duplicate (by hash)
    const existingByHash = db.prepare(
      'SELECT id, file_name, month_year FROM statements WHERE file_hash = ?'
    ).get(fileHash);

    if (existingByHash) {
      fs.unlinkSync(filePath); // Clean up uploaded file
      return res.status(400).json({
        success: false,
        error: `This exact file was already uploaded (${existingByHash.month_year} — ${existingByHash.file_name})`,
        duplicate: true,
        existing_statement_id: existingByHash.id
      });
    }

    let parsed;
    let bankType = requestedBankType;

    // ✅ USE USER'S SELECTED BANK WITH FALLBACK
    console.log(`📄 Parsing PDF as ${bankType}...`);
    try {
      if (bankType === 'BANK_MUAMALAT') {
        parsed = await parseMuamalat(filePath);
      } else if (bankType === 'PUBLIC_BANK') {
        parsed = await parsePublicBank(filePath);
      } else {
        throw new Error(`Unknown bank type: ${bankType}`);
      }
      console.log(`✅ Parsed successfully: ${parsed.transactions.length} transactions found`);
    } catch (parseErr) {
      // If parsing fails with selected bank, try the other one as fallback
      console.warn(`⚠️ Failed to parse as ${bankType}, trying fallback...`, parseErr.message);
      try {
        const fallbackBank = bankType === 'BANK_MUAMALAT' ? 'PUBLIC_BANK' : 'BANK_MUAMALAT';
        if (fallbackBank === 'BANK_MUAMALAT') {
          parsed = await parseMuamalat(filePath);
        } else {
          parsed = await parsePublicBank(filePath);
        }
        bankType = fallbackBank;
        console.log(`✅ Fallback parsing succeeded: ${parsed.transactions.length} transactions found`);
      } catch (fallbackErr) {
        throw new Error(`Unable to parse PDF as ${requestedBankType} or fallback. Please verify the file is a valid bank statement.`);
      }
    }

    // ✅ REST OF CODE STAYS THE SAME
    if (parsed.transactions.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'No transactions found in the PDF. Ensure this is a valid bank statement.',
      });
    }

    let monthYear = parsed.monthYear;
    if (!monthYear && parsed.transactions.length > 0) {
      const firstDate = parsed.transactions[0].transaction_date;
      monthYear = firstDate.substring(0, 7);
    }
    if (!monthYear) {
      monthYear = new Date().toISOString().substring(0, 7);
    }

    if (req.body.month_year) {
      monthYear = req.body.month_year;
    }

    // ═══════════════════════════════════════════════════════════════
    // 🛡️ LAYER 2: CHECK BY MONTH + BANK (allow force override)
    // ═══════════════════════════════════════════════════════════════
    const existingByMonth = db.prepare(
      'SELECT id, file_name FROM statements WHERE month_year = ? AND bank_name = ?'
    ).get(monthYear, parsed.bankName);

    const forceUpload = req.query.force === 'true';

    if (existingByMonth && !forceUpload) {
      fs.unlinkSync(filePath); // Clean up uploaded file
      return res.status(400).json({
        success: false,
        error: `A statement for ${monthYear} from ${parsed.bankName} already exists`,
        duplicate: true,
        warning: true,
        existing_statement_id: existingByMonth.id
      });
    }

    const storedFileName = req.file.filename; // e.g. "1234567890_statement.pdf"

    const stmtResult = db.prepare(`
      INSERT INTO statements (file_name, stored_file_name, month_year, bank_name, account_number, account_holder,
        opening_balance, closing_balance, total_withdrawals, total_deposits, file_hash, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PROCESSED')
    `).run(
      fileName,
      storedFileName,
      monthYear,
      parsed.bankName,
      parsed.accountNumber || '',
      parsed.accountHolder || '',
      parsed.openingBalance,
      parsed.closingBalance,
      parsed.totalWithdrawals,
      parsed.totalDeposits,
      fileHash
    );

    const statementId = stmtResult.lastInsertRowid;

    loadRules();

    const insertTx = db.prepare(`
      INSERT INTO transactions (statement_id, transaction_date, merchant_name, description,
        transaction_type, amount, balance_after, reference_no, category_id, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const updateStatementId = db.prepare(`
      UPDATE transactions SET statement_id = ? WHERE id = ?
    `);

    let imported = 0;
    let autoCategorized = 0;
    let matched = 0;
    let flagged = 0;
    let skipped = 0; // Layer 3: Duplicate transaction counter

    const insertAll = db.transaction(() => {
      for (const tx of parsed.transactions) {
        // Try to match against existing payroll/advance transactions
        // Pass: amount, bank transaction date (for advance matching), statement month (for payroll window)
        const matchResult = findMatchingPayrollTransaction(tx.amount, tx.transaction_date, monthYear);

        if (matchResult === 'NEEDS_REVIEW') {
          // Multiple matches found - skip this transaction, flag for manual review
          flagged++;
          continue;
        }

        if (matchResult !== null) {
          // Exact match found - update existing payroll transaction's statement_id
          updateStatementId.run(statementId, matchResult);
          matched++;
          continue;
        }

        // ═══════════════════════════════════════════════════════════════
        // 🛡️ LAYER 3: TRANSACTION DEDUPLICATION
        // ═══════════════════════════════════════════════════════════════
        const existingTx = db.prepare(`
          SELECT id FROM transactions
          WHERE transaction_date = ?
          AND amount = ?
          AND transaction_type = ?
          AND merchant_name = ?
          AND (reference_no = ? OR (reference_no IS NULL AND ? IS NULL))
        `).get(tx.transaction_date, tx.amount, tx.transaction_type, tx.merchant_name, tx.reference_no || null, tx.reference_no || null);

        if (existingTx) {
          // Transaction already exists - skip it silently
          skipped++;
          continue;
        }

        // No match - create new transaction as usual
        const suggestion = suggestCategory(tx.merchant_name, tx.description);
        const categoryId = suggestion ? suggestion.category_id : null;
        const status = suggestion ? 'CATEGORIZED' : 'UNCATEGORIZED';

        insertTx.run(
          statementId,
          tx.transaction_date,
          tx.merchant_name,
          tx.description || '',
          tx.transaction_type,
          tx.amount,
          tx.balance_after,
          tx.reference_no || '',
          categoryId,
          status
        );

        imported++;
        if (suggestion) autoCategorized++;
      }
    });

    insertAll();

    // Calculate and store credit/debit counts from original statement
    const creditCount = parsed.transactions.filter(t => t.transaction_type === 'CREDIT').length;
    const debitCount = parsed.transactions.filter(t => t.transaction_type === 'DEBIT').length;

    db.prepare(`
      UPDATE statements
      SET credit_count = ?, debit_count = ?
      WHERE id = ?
    `).run(creditCount, debitCount, statementId);

    res.json({
      success: true,
      data: {
        statement_id: Number(statementId),
        file_name: fileName,
        month_year: monthYear,
        bank_type: bankType,
        bank_name: parsed.bankName,
        matched,
        new: imported,
        flagged,
        skipped,
        parse_warnings: (parsed.warnings && parsed.warnings.length) || 0,
        parse_rejected: (parsed.rejected && parsed.rejected.total) || 0,
        auto_categorized: autoCategorized,
        uncategorized: imported - autoCategorized,
        opening_balance: parsed.openingBalance,
        closing_balance: parsed.closingBalance,
      },
    });
  } catch (err) {
    console.error('❌ Upload error:', {
      message: err.message,
      code: err.code,
      stack: err.stack
    });
    next(err);
  }
});

// POST /api/statements/:id/reparse
// Re-runs the parser on the stored PDF. Preserves category/notes on existing transactions.
// Updates: transaction_type, merchant_name, description, reference_no (parser improvements).
// Inserts new transactions that were previously missed.
router.post('/:id/reparse', async (req, res, next) => {
  try {
    const db = getDb();
    const stmt = db.prepare('SELECT * FROM statements WHERE id = ?').get(req.params.id);
    if (!stmt) return res.status(404).json({ success: false, error: 'Statement not found' });

    // Locate the stored PDF
    let filePath = null;
    if (stmt.stored_file_name) {
      filePath = path.join(uploadsDir, stmt.stored_file_name);
    } else {
      const files = fs.readdirSync(uploadsDir);
      const match = files.find((f) => f.endsWith(`_${stmt.file_name}`));
      if (match) filePath = path.join(uploadsDir, match);
    }
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: 'Original PDF file not found on disk. Cannot re-parse.' });
    }

    // Re-run parser
    let parsed;
    if (stmt.bank_name === 'Bank Muamalat') {
      parsed = await parseMuamalat(filePath);
    } else {
      parsed = await parsePublicBank(filePath);
    }

    // Build lookup of existing transactions keyed by date+amount+balance_after
    const existing = db.prepare('SELECT * FROM transactions WHERE statement_id = ?').all(stmt.id);
    const byBalance = new Map();
    const byRef     = new Map();
    for (const tx of existing) {
      if (tx.balance_after != null) {
        byBalance.set(`${tx.transaction_date}|${tx.amount}|${tx.balance_after}`, tx);
      }
      if (tx.reference_no) {
        byRef.set(`${tx.transaction_date}|${tx.amount}|${tx.reference_no}`, tx);
      }
    }

    let updated = 0, inserted = 0, unchanged = 0;

    const doReparse = db.transaction(() => {
      for (const newTx of parsed.transactions) {
        // Try to match existing transaction
        const balKey = `${newTx.transaction_date}|${newTx.amount}|${newTx.balance_after}`;
        const refKey  = `${newTx.transaction_date}|${newTx.amount}|${newTx.reference_no}`;
        const match   = byBalance.get(balKey) || byRef.get(refKey);

        if (match) {
          // Matched — update parser-derived fields, preserve user fields (category, notes, status)
          const typeChanged     = match.transaction_type !== newTx.transaction_type;
          const merchantChanged = match.merchant_name    !== newTx.merchant_name;
          const refChanged      = match.reference_no     !== (newTx.reference_no || null);

          if (typeChanged || merchantChanged || refChanged) {
            db.prepare(`
              UPDATE transactions
              SET transaction_type = ?, merchant_name = ?, description = ?, reference_no = ?,
                  updated_at = CURRENT_TIMESTAMP
              WHERE id = ?
            `).run(
              newTx.transaction_type,
              newTx.merchant_name,
              newTx.description || match.description,
              newTx.reference_no || null,
              match.id
            );
            updated++;
          } else {
            unchanged++;
          }
          // Mark as matched so we don't double-process
          byBalance.delete(balKey);
          byRef.delete(refKey);
        } else {
          // New transaction missed by previous parse — insert it
          db.prepare(`
            INSERT INTO transactions
              (statement_id, transaction_date, merchant_name, description, transaction_type,
               amount, balance_after, reference_no, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'UNCATEGORIZED')
          `).run(
            stmt.id,
            newTx.transaction_date,
            newTx.merchant_name,
            newTx.description || '',
            newTx.transaction_type,
            newTx.amount,
            newTx.balance_after ?? null,
            newTx.reference_no || null
          );
          inserted++;
        }
      }
    });

    doReparse();

    // Refresh statement totals
    const allActive = db.prepare(
      'SELECT transaction_type, amount FROM transactions WHERE statement_id = ? AND is_archived = 0'
    ).all(stmt.id);
    const credits = allActive.filter((t) => t.transaction_type === 'CREDIT');
    const debits  = allActive.filter((t) => t.transaction_type === 'DEBIT');
    db.prepare(`
      UPDATE statements
      SET credit_count = ?, debit_count = ?, total_deposits = ?, total_withdrawals = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      credits.length, debits.length,
      Math.round(credits.reduce((s, t) => s + t.amount, 0) * 100) / 100,
      Math.round(debits.reduce((s, t) => s + t.amount, 0) * 100) / 100,
      stmt.id
    );

    res.json({ success: true, data: { updated, inserted, unchanged, total: parsed.transactions.length } });
  } catch (err) {
    next(err);
  }
});

// ✅ REST OF ROUTES UNCHANGED
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const statements = db.prepare(`
      SELECT s.*,
        (SELECT COUNT(*) FROM transactions WHERE statement_id = s.id) as transaction_count,
        (SELECT COUNT(*) FROM transactions WHERE statement_id = s.id AND status = 'CATEGORIZED') as categorized_count
      FROM statements s
      ORDER BY s.month_year DESC, s.created_at DESC
    `).all();

    res.json({ success: true, data: statements });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const statement = db.prepare(`
      SELECT s.*,
        (SELECT COUNT(*) FROM transactions WHERE statement_id = s.id) as transaction_count,
        (SELECT COUNT(*) FROM transactions WHERE statement_id = s.id AND status = 'CATEGORIZED') as categorized_count
      FROM statements s WHERE s.id = ?
    `).get(req.params.id);

    if (!statement) {
      return res.status(404).json({ success: false, error: 'Statement not found' });
    }

    res.json({ success: true, data: statement });
  } catch (err) {
    next(err);
  }
});

// GET /api/statements/:id/pdf  — serve the original uploaded PDF
router.get('/:id/pdf', (req, res, next) => {
  try {
    const db = getDb();
    const stmt = db.prepare('SELECT file_name, stored_file_name FROM statements WHERE id = ?').get(req.params.id);
    if (!stmt) return res.status(404).json({ success: false, error: 'Statement not found' });

    // Prefer stored_file_name (new uploads); fall back to scanning directory for legacy uploads
    let filePath = null;
    if (stmt.stored_file_name) {
      filePath = path.join(uploadsDir, stmt.stored_file_name);
    } else {
      // Legacy: scan uploads dir for a file ending with _<file_name>
      const files = fs.readdirSync(uploadsDir);
      const match = files.find((f) => f.endsWith(`_${stmt.file_name}`));
      if (match) filePath = path.join(uploadsDir, match);
    }

    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: 'PDF file not found on disk' });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${stmt.file_name}"`);
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const statementId = req.params.id;

    const statement = db.prepare('SELECT * FROM statements WHERE id = ?').get(statementId);
    if (!statement) {
      return res.status(404).json({ success: false, error: 'Statement not found' });
    }

    const deleteCascade = db.transaction(() => {
      // Collect all transaction IDs belonging to this statement
      const txIds = db
        .prepare('SELECT id FROM transactions WHERE statement_id = ?')
        .all(statementId)
        .map((r) => r.id);

      // Delete all child records for each transaction
      const delFiles = db.prepare('DELETE FROM transaction_files WHERE transaction_id = ?');
      for (const txId of txIds) {
        delFiles.run(txId);
      }

      // Now safe to delete the transactions and the statement
      db.prepare('DELETE FROM transactions WHERE statement_id = ?').run(statementId);
      db.prepare('DELETE FROM statements WHERE id = ?').run(statementId);
    });

    deleteCascade();

    res.json({ success: true, deleted: statementId });
  } catch (err) {
    next(err);
  }
});

export default router;