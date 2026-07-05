import { Router } from 'express';
import { getDb } from '../database.js';

const router = Router();

// GET /api/dashboard
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const { month_year, year, statement_id } = req.query;

    let dateFilter = '';
    let params = [];

    if (statement_id) {
      dateFilter = "WHERE t.statement_id = ?";
      params = [statement_id];
    } else if (month_year) {
      dateFilter = "WHERE strftime('%Y-%m', t.transaction_date) = ?";
      params = [month_year];
    } else if (year) {
      dateFilter = "WHERE strftime('%Y', t.transaction_date) = ?";
      params = [year];
    }

    const catJoinFilter = statement_id
      ? "AND t.statement_id = ?"
      : month_year
      ? "AND strftime('%Y-%m', t.transaction_date) = ?"
      : year
      ? "AND strftime('%Y', t.transaction_date) = ?"
      : '';

    // Summary totals
    const totals = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN t.transaction_type = 'CREDIT' THEN t.amount ELSE 0 END), 0) as total_income,
        COALESCE(SUM(CASE WHEN t.transaction_type = 'DEBIT' THEN t.amount ELSE 0 END), 0) as total_expenses,
        COUNT(*) as total_transactions,
        COUNT(CASE WHEN t.status = 'CATEGORIZED' THEN 1 END) as categorized_count,
        COUNT(CASE WHEN t.status = 'UNCATEGORIZED' THEN 1 END) as uncategorized_count,
        COUNT(CASE WHEN t.status = 'FLAGGED' THEN 1 END) as flagged_count
      FROM transactions t
      ${dateFilter}
    `).get(...params);

    // Category breakdown
    const categoryBreakdown = db.prepare(`
      SELECT
        c.id, c.category_name, c.color_code, c.is_staff_related,
        COALESCE(SUM(t.amount), 0) as total_amount,
        COUNT(t.id) as count
      FROM categories c
      LEFT JOIN transactions t ON t.category_id = c.id ${catJoinFilter}
      WHERE c.is_active = 1
      GROUP BY c.id
      HAVING total_amount > 0
      ORDER BY total_amount DESC
    `).all(...params);

    // Available months
    const months = db.prepare(`
      SELECT DISTINCT strftime('%Y-%m', transaction_date) as month_year
      FROM transactions
      ORDER BY month_year DESC
    `).all();

    // Recent transactions
    const recent = db.prepare(`
      SELECT t.*, c.category_name, c.color_code
      FROM transactions t
      LEFT JOIN categories c ON t.category_id = c.id
      ${dateFilter}
      ORDER BY t.transaction_date DESC, t.id DESC
      LIMIT 10
    `).all(...params);

    // Staff salary total (for the period)
    const staffTotal = db.prepare(`
      SELECT
        COALESCE(SUM(t.amount), 0) as total_staff_salary,
        COUNT(DISTINCT t.merchant_name) as staff_count
      FROM transactions t
      JOIN categories c ON t.category_id = c.id
      WHERE c.is_staff_related = 1
      ${catJoinFilter}
    `).get(...params);

    res.json({
      success: true,
      data: {
        summary: {
          total_income: totals.total_income,
          total_expenses: totals.total_expenses,
          net_profit: totals.total_income - totals.total_expenses,
          total_transactions: totals.total_transactions,
          categorized: totals.categorized_count,
          uncategorized: totals.uncategorized_count,
          flagged: totals.flagged_count,
          staff_salary_total: staffTotal.total_staff_salary,
          staff_count: staffTotal.staff_count,
        },
        category_breakdown: categoryBreakdown,
        available_months: months.map((m) => m.month_year),
        recent_transactions: recent,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
