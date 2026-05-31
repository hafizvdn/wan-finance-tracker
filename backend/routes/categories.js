import { Router } from 'express';
import { getDb } from '../database.js';
import { invalidateCache } from '../utils/categorizer.js';

const router = Router();

// GET /api/categories
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const categories = db.prepare(`
      SELECT c.*,
        (SELECT COUNT(*) FROM transactions WHERE category_id = c.id) as transaction_count
      FROM categories c
      WHERE c.is_active = 1
      ORDER BY c.id
    `).all();

    res.json({ success: true, data: categories });
  } catch (err) {
    next(err);
  }
});

// POST /api/categories
router.post('/', (req, res, next) => {
  try {
    const db = getDb();
    const { category_name, description, color_code, is_staff_related } = req.body;

    if (!category_name) {
      return res.status(400).json({ success: false, error: 'Category name is required' });
    }

    const result = db.prepare(`
      INSERT INTO categories (category_name, description, color_code, is_staff_related)
      VALUES (?, ?, ?, ?)
    `).run(category_name, description || '', color_code || '#CCCCCC', is_staff_related ? 1 : 0);

    invalidateCache();

    res.json({ success: true, data: { id: Number(result.lastInsertRowid) } });
  } catch (err) {
    next(err);
  }
});

// GET /api/categories/rules
router.get('/rules', (req, res, next) => {
  try {
    const db = getDb();
    const rules = db.prepare(`
      SELECT cr.*, c.category_name
      FROM category_rules cr
      JOIN categories c ON c.id = cr.category_id
      ORDER BY cr.priority DESC
    `).all();

    res.json({ success: true, data: rules });
  } catch (err) {
    next(err);
  }
});

// POST /api/categories/rules
router.post('/rules', (req, res, next) => {
  try {
    const db = getDb();
    const { category_id, keyword, priority } = req.body;

    db.prepare(`
      INSERT INTO category_rules (category_id, keyword, priority)
      VALUES (?, ?, ?)
    `).run(category_id, keyword.toUpperCase(), priority || 50);

    invalidateCache();

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
