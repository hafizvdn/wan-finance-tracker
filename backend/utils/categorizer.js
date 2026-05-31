import { getDb } from '../database.js';

let cachedRules = null;

export function loadRules() {
  const db = getDb();
  cachedRules = db.prepare(`
    SELECT cr.keyword, cr.priority, cr.category_id, c.category_name
    FROM category_rules cr
    JOIN categories c ON c.id = cr.category_id
    WHERE c.is_active = 1
    ORDER BY cr.priority DESC
  `).all();
  return cachedRules;
}

export function getRules() {
  if (!cachedRules) loadRules();
  return cachedRules;
}

export function invalidateCache() {
  cachedRules = null;
}

/**
 * Auto-suggest a category for a transaction based on keyword matching.
 * Returns { category_id, category_name, confidence } or null.
 */
export function suggestCategory(merchantName, description = '') {
  const rules = getRules();
  const searchText = `${merchantName} ${description}`.toUpperCase();

  for (const rule of rules) {
    if (searchText.includes(rule.keyword.toUpperCase())) {
      return {
        category_id: rule.category_id,
        category_name: rule.category_name,
        confidence: rule.priority,
      };
    }
  }

  return null;
}

/**
 * Auto-categorize a batch of transactions.
 */
export function autoCategorizeTransactions(transactions) {
  return transactions.map((tx) => {
    const suggestion = suggestCategory(tx.merchant_name, tx.description);
    return {
      ...tx,
      suggested_category: suggestion,
    };
  });
}

export default { suggestCategory, autoCategorizeTransactions, loadRules, invalidateCache };
