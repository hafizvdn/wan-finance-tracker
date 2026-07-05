import { Router } from 'express';
import { getDb } from '../database.js';
import { detectStaffPayment, PAYMENT_TYPES, computeSalaryMonth } from '../utils/staffDetect.js';

const router = Router();

// GET /api/transactions
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const {
      statement_id,
      month_year,
      year,
      category_id,
      status,
      search,
      transaction_type,
      page = 1,
      limit = 50,
      sort_by = 'transaction_date',
      sort_order = 'ASC',
    } = req.query;

    let where = [];
    let params = [];

    // Exclude archived transactions by default (unless specifically requested)
    const showArchived = req.query.show_archived === 'true';
    if (!showArchived) {
      where.push('t.is_archived = 0');
    }

    if (statement_id) {
      where.push('t.statement_id = ?');
      params.push(statement_id);
    }

    if (month_year) {
      where.push("strftime('%Y-%m', t.transaction_date) = ?");
      params.push(month_year);
    } else if (year) {
      where.push("strftime('%Y', t.transaction_date) = ?");
      params.push(year);
    }

    if (category_id) {
      if (category_id === 'null' || category_id === 'uncategorized') {
        where.push('t.category_id IS NULL');
      } else {
        where.push('t.category_id = ?');
        params.push(category_id);
      }
    }

    if (status) {
      where.push('t.status = ?');
      params.push(status);
    }

    if (transaction_type) {
      where.push('t.transaction_type = ?');
      params.push(transaction_type);
    }

    if (search) {
      where.push('(t.merchant_name LIKE ? OR t.description LIKE ? OR t.notes LIKE ?)');
      const searchTerm = `%${search}%`;
      params.push(searchTerm, searchTerm, searchTerm);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    // Validate sort
    const allowedSorts = ['transaction_date', 'amount', 'merchant_name', 'status', 'created_at'];
    const safeSortBy = allowedSorts.includes(sort_by) ? sort_by : 'transaction_date';
    const safeSortOrder = sort_order.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';

    const offset = (parseInt(page) - 1) * parseInt(limit);

    const countQuery = `SELECT COUNT(*) as total FROM transactions t ${whereClause}`;
    const total = db.prepare(countQuery).get(...params).total;

    const dataQuery = `
      SELECT t.*, c.category_name, c.color_code, c.is_staff_related,
        s.month_year, s.bank_name
      FROM transactions t
      LEFT JOIN categories c ON t.category_id = c.id
      LEFT JOIN statements s ON t.statement_id = s.id
      ${whereClause}
      ORDER BY t.${safeSortBy} ${safeSortOrder}
      LIMIT ? OFFSET ?
    `;

    const transactions = db.prepare(dataQuery).all(...params, parseInt(limit), offset);

    // Attach a staff-payment suggestion (person + type) derived from the merchant
    // line, so the Transactions page can pre-fill those fields when a salary
    // category is chosen. Cheap string parsing; harmless for non-staff rows.
    const withSuggest = transactions.map((t) => {
      const s = detectStaffPayment(t.merchant_name);
      return { ...t, suggested_staff_name: s.staff_name, suggested_payment_type: s.payment_type };
    });

    res.json({
      success: true,
      data: withSuggest,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        total_pages: Math.ceil(total / parseInt(limit)),
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/transactions/stats — categorization progress for the current scope
// (month / year / statement). Ignores search & status filters so the bar reflects
// overall progress, not the filtered subset. Must be defined before '/:id'.
router.get('/stats', (req, res, next) => {
  try {
    const db = getDb();
    const { statement_id, month_year, year } = req.query;
    const where = ['t.is_archived = 0'];
    const params = [];
    if (statement_id) { where.push('t.statement_id = ?'); params.push(statement_id); }
    if (month_year) { where.push("strftime('%Y-%m', t.transaction_date) = ?"); params.push(month_year); }
    else if (year) { where.push("strftime('%Y', t.transaction_date) = ?"); params.push(year); }

    const row = db.prepare(`
      SELECT COUNT(*) as total,
             SUM(CASE WHEN t.category_id IS NULL THEN 1 ELSE 0 END) as uncategorized
      FROM transactions t
      WHERE ${where.join(' AND ')}
    `).get(...params);

    const total = row.total || 0;
    const uncategorized = row.uncategorized || 0;
    res.json({ success: true, data: { total, uncategorized, categorized: total - uncategorized } });
  } catch (err) {
    next(err);
  }
});

// GET /api/transactions/:id
router.get('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const transaction = db.prepare(`
      SELECT t.*, c.category_name, c.color_code, c.is_staff_related,
        s.month_year, s.bank_name
      FROM transactions t
      LEFT JOIN categories c ON t.category_id = c.id
      LEFT JOIN statements s ON t.statement_id = s.id
      WHERE t.id = ?
    `).get(req.params.id);

    if (!transaction) {
      return res.status(404).json({ success: false, error: 'Transaction not found' });
    }

    // Get attached files
    const files = db.prepare(
      'SELECT * FROM transaction_files WHERE transaction_id = ?'
    ).all(req.params.id);

    res.json({ success: true, data: { ...transaction, files } });
  } catch (err) {
    next(err);
  }
});

// PUT /api/transactions/:id
router.put('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const { category_id, notes, status, transaction_type, payment_type, staff_name, salary_month } = req.body;

    const tx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(req.params.id);
    if (!tx) {
      return res.status(404).json({ success: false, error: 'Transaction not found' });
    }

    const newCategoryId = category_id !== undefined ? category_id : tx.category_id;
    const newNotes = notes !== undefined ? notes : tx.notes;
    let newStatus = status || tx.status;
    const newType = (transaction_type === 'DEBIT' || transaction_type === 'CREDIT')
      ? transaction_type
      : tx.transaction_type;

    // Auto-set status based on categorization. Clearing the category (null)
    // marks the transaction uncategorized again.
    if (category_id !== undefined) {
      newStatus = category_id ? 'CATEGORIZED' : 'UNCATEGORIZED';
    }

    // Staff-payment fields only apply to staff-related categories. If the chosen
    // category isn't staff-related, clear them so stale data can't linger.
    let isStaffCategory = 0;
    if (newCategoryId) {
      const cat = db.prepare('SELECT is_staff_related FROM categories WHERE id = ?').get(newCategoryId);
      isStaffCategory = cat ? cat.is_staff_related : 0;
    }
    let newPaymentType = payment_type !== undefined ? payment_type : tx.payment_type;
    let newStaffName = staff_name !== undefined ? staff_name : tx.staff_name;
    let newSalaryMonth = salary_month !== undefined ? salary_month : tx.salary_month;
    if (!isStaffCategory) {
      newPaymentType = null;
      newStaffName = null;
      newSalaryMonth = null;
    } else {
      if (newPaymentType && !PAYMENT_TYPES.includes(newPaymentType)) {
        newPaymentType = 'SALARY'; // guard against unexpected values
      }
      // Default the salary period from the type + payment date if not set.
      if (!newSalaryMonth) {
        newSalaryMonth = computeSalaryMonth(newPaymentType, tx.transaction_date);
      }
    }

    db.prepare(`
      UPDATE transactions
      SET category_id = ?, notes = ?, status = ?, transaction_type = ?,
          payment_type = ?, staff_name = ?, salary_month = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(newCategoryId, newNotes, newStatus, newType, newPaymentType, newStaffName, newSalaryMonth, req.params.id);

    const updated = db.prepare(`
      SELECT t.*, c.category_name, c.color_code
      FROM transactions t
      LEFT JOIN categories c ON t.category_id = c.id
      WHERE t.id = ?
    `).get(req.params.id);

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// PUT /api/transactions/bulk/categorize
router.put('/bulk/categorize', (req, res, next) => {
  try {
    const db = getDb();
    const { transaction_ids, category_id } = req.body;

    if (!Array.isArray(transaction_ids) || transaction_ids.length === 0) {
      return res.status(400).json({ success: false, error: 'No transaction IDs provided' });
    }

    const update = db.prepare(`
      UPDATE transactions
      SET category_id = ?, status = 'CATEGORIZED', updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    const updateAll = db.transaction(() => {
      for (const id of transaction_ids) {
        update.run(category_id, id);
      }
    });

    updateAll();

    res.json({ success: true, updated: transaction_ids.length });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/transactions/:id
// ARCHIVE (Soft Delete) - Mark transaction as archived instead of permanent deletion
router.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const id = req.params.id;

    const tx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(id);
    if (!tx) {
      return res.status(404).json({ success: false, error: 'Transaction not found' });
    }

    // Archive the transaction instead of deleting it
    db.prepare(`
      UPDATE transactions
      SET is_archived = 1, archived_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(id);

    res.json({ success: true, archived: id });
  } catch (err) {
    next(err);
  }
});

// RESTORE - Unarchive a transaction
router.post('/:id/restore', (req, res, next) => {
  try {
    const db = getDb();
    const id = req.params.id;

    const tx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(id);
    if (!tx) {
      return res.status(404).json({ success: false, error: 'Transaction not found' });
    }

    if (!tx.is_archived) {
      return res.status(400).json({ success: false, error: 'Transaction is not archived' });
    }

    // Restore the transaction
    db.prepare(`
      UPDATE transactions
      SET is_archived = 0, archived_at = NULL
      WHERE id = ?
    `).run(id);

    res.json({ success: true, restored: id });
  } catch (err) {
    next(err);
  }
});

// POST /api/transactions/bulk/delete - Archive multiple transactions
router.post('/bulk/delete', (req, res, next) => {
  try {
    const db = getDb();
    const { transaction_ids } = req.body;

    if (!Array.isArray(transaction_ids) || transaction_ids.length === 0) {
      return res.status(400).json({ success: false, error: 'No transaction IDs provided' });
    }

    const archiveBulk = db.transaction(() => {
      const archiveTx = db.prepare(`
        UPDATE transactions
        SET is_archived = 1, archived_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `);

      for (const id of transaction_ids) {
        archiveTx.run(id);
      }
    });

    archiveBulk();

    res.json({ success: true, archived: transaction_ids.length });
  } catch (err) {
    next(err);
  }
});

export default router;
