import { Router } from 'express';
import { getDb } from '../database.js';

const router = Router();

// GET /api/transactions
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const {
      statement_id,
      month_year,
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

    if (statement_id) {
      where.push('t.statement_id = ?');
      params.push(statement_id);
    }

    if (month_year) {
      where.push("strftime('%Y-%m', t.transaction_date) = ?");
      params.push(month_year);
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

    res.json({
      success: true,
      data: transactions,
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
    const { category_id, notes, status } = req.body;

    const tx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(req.params.id);
    if (!tx) {
      return res.status(404).json({ success: false, error: 'Transaction not found' });
    }

    const newCategoryId = category_id !== undefined ? category_id : tx.category_id;
    const newNotes = notes !== undefined ? notes : tx.notes;
    let newStatus = status || tx.status;

    // Auto-set status based on categorization
    if (category_id !== undefined && category_id !== null) {
      newStatus = 'CATEGORIZED';
    }

    db.prepare(`
      UPDATE transactions
      SET category_id = ?, notes = ?, status = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(newCategoryId, newNotes, newStatus, req.params.id);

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
router.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const id = req.params.id;

    const tx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(id);
    if (!tx) {
      return res.status(404).json({ success: false, error: 'Transaction not found' });
    }

    const deleteTx = db.transaction(() => {
      db.prepare('DELETE FROM transaction_files WHERE transaction_id = ?').run(id);
      db.prepare('DELETE FROM staff_payments WHERE transaction_id = ?').run(id);
      db.prepare('DELETE FROM transactions WHERE id = ?').run(id);
    });

    deleteTx();

    res.json({ success: true, deleted: id });
  } catch (err) {
    next(err);
  }
});

// POST /api/transactions/bulk/delete
router.post('/bulk/delete', (req, res, next) => {
  try {
    const db = getDb();
    const { transaction_ids } = req.body;

    if (!Array.isArray(transaction_ids) || transaction_ids.length === 0) {
      return res.status(400).json({ success: false, error: 'No transaction IDs provided' });
    }

    const deleteBulk = db.transaction(() => {
      const delFiles = db.prepare('DELETE FROM transaction_files WHERE transaction_id = ?');
      const delStaff = db.prepare('DELETE FROM staff_payments WHERE transaction_id = ?');
      const delTx = db.prepare('DELETE FROM transactions WHERE id = ?');

      for (const id of transaction_ids) {
        delFiles.run(id);
        delStaff.run(id);
        delTx.run(id);
      }
    });

    deleteBulk();

    res.json({ success: true, deleted: transaction_ids.length });
  } catch (err) {
    next(err);
  }
});

export default router;
