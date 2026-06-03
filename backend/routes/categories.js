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
        (SELECT COUNT(*) FROM transactions WHERE category_id = c.id) as transaction_count,
        (SELECT COUNT(*) FROM category_rules WHERE category_id = c.id) as rules_count
      FROM categories c
      WHERE c.is_active = 1 OR (SELECT COUNT(*) FROM transactions WHERE category_id = c.id) > 0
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

// PUT /api/categories/:id - Update Category
router.put('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const { category_name, description, color_code, is_staff_related, is_active } = req.body;

    const existing = db.prepare('SELECT id FROM categories WHERE category_name = ? AND id != ?').get(category_name, id);
    if (existing) {
      return res.status(400).json({ success: false, error: 'Category name must be unique' });
    }

    db.prepare(`
      UPDATE categories
      SET category_name=?, description=?, color_code=?, is_staff_related=?, is_active=?
      WHERE id=?
    `).run(category_name, description || '', color_code || '#CCCCCC', is_staff_related ? 1 : 0, is_active ? 1 : 0, id);

    invalidateCache();
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/categories/:id - Soft Delete
router.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const { id } = req.params;

    db.prepare(`UPDATE categories SET is_active=0 WHERE id=?`).run(id);
    invalidateCache();
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// PUT /api/categories/rules/:id - Update Rule
router.put('/rules/:id', (req, res, next) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const { keyword, priority, category_id } = req.body;

    db.prepare(`
      UPDATE category_rules
      SET keyword=?, priority=?, category_id=?
      WHERE id=?
    `).run(keyword.toUpperCase(), priority || 50, category_id, id);

    invalidateCache();
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/categories/rules/:id
router.delete('/rules/:id', (req, res, next) => {
  try {
    const db = getDb();
    const { id } = req.params;
    db.prepare(`DELETE FROM category_rules WHERE id=?`).run(id);
    invalidateCache();
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
