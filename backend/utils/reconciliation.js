import { getDb } from '../database.js';

export function findMatchingPayrollTransaction(amount, bankTransactionDate, bankStatementMonth) {
  const db = getDb();

  // PHASE 1: Try to match salary advances
  // Advances are paid on the EXACT same date they are created
  const advances = db.prepare(`
    SELECT id FROM transactions
    WHERE reference_type = 'salary_advance'
    AND transaction_type = 'DEBIT'
    AND amount = ?
    AND transaction_date = ?
  `).all(amount, bankTransactionDate);

  if (advances.length === 1) {
    return advances[0].id; // exact match on advance
  }
  if (advances.length > 1) {
    return 'NEEDS_REVIEW'; // ambiguous advance matches
  }

  // PHASE 2: Try to match payroll records
  // Payroll for month X is paid on days 1-3 of month X+1
  // If statement is for 2024-01, payroll was paid 2024-02-01 to 2024-02-03
  const stmtDate = new Date(bankStatementMonth + '-01');
  const nextMonth = new Date(stmtDate.getFullYear(), stmtDate.getMonth() + 1, 1);

  // Format dates as YYYY-MM-DD
  const dateFrom = nextMonth.toISOString().substring(0, 7) + '-01';
  const dateTo = nextMonth.toISOString().substring(0, 7) + '-03';

  const payrolls = db.prepare(`
    SELECT id FROM transactions
    WHERE reference_type = 'payroll_record'
    AND transaction_type = 'DEBIT'
    AND amount = ?
    AND transaction_date BETWEEN ? AND ?
  `).all(amount, dateFrom, dateTo);

  if (payrolls.length === 0) {
    return null; // no match - proceed with new transaction
  }
  if (payrolls.length === 1) {
    return payrolls[0].id; // exact match on payroll
  }
  // multiple matches - ambiguous, needs manual review
  return 'NEEDS_REVIEW';
}
