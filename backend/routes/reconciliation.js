import express from 'express';
import { getDb } from '../database.js';

const router = express.Router();

// GET /api/reconciliation/statements
router.get('/statements', (req, res) => {
  try {
    const db = getDb();
    const statements = db.prepare(`
      SELECT id, month_year, bank_name, upload_date,
             (SELECT COUNT(*) FROM transactions WHERE statement_id = statements.id) as transaction_count
      FROM statements
      ORDER BY upload_date DESC
    `).all();

    res.json({ success: true, data: statements });
  } catch (error) {
    console.error('Error fetching statements:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/reconciliation/validate?statement_id=xxx
router.get('/validate', (req, res) => {
  try {
    const { statement_id } = req.query;
    if (!statement_id) {
      return res.status(400).json({ error: 'statement_id required' });
    }

    const db = getDb();

    const statement = db.prepare('SELECT * FROM statements WHERE id = ?').get(statement_id);
    if (!statement) {
      return res.status(404).json({ error: 'Statement not found' });
    }

    // Get all transactions from this statement (including archived for original count)
    const allTransactions = db.prepare(`
      SELECT * FROM transactions
      WHERE statement_id = ?
      ORDER BY transaction_date ASC
    `).all(statement_id);

    // Get only active (non-archived) transactions for system summary
    const activeTransactions = allTransactions.filter(t => !t.is_archived);

    // Calculate summary from active imported transactions
    const credits = activeTransactions.filter(t => t.transaction_type === 'CREDIT');
    const debits = activeTransactions.filter(t => t.transaction_type === 'DEBIT');

    const systemSummary = {
      total_credits: credits.reduce((sum, t) => sum + t.amount, 0),
      total_debits: debits.reduce((sum, t) => sum + t.amount, 0),
      credit_count: credits.length,
      debit_count: debits.length,
      total_transactions: activeTransactions.length,
    };

    // Parse statement summary (stored during upload)
    // Note: total_deposits = credits, total_withdrawals = debits
    // For bank summary: use stored counts if available, otherwise calculate from ALL transactions (including archived)
    // This preserves the ORIGINAL bank statement counts even when transactions are deleted
    const allCredits = allTransactions.filter(t => t.transaction_type === 'CREDIT');
    const allDebits = allTransactions.filter(t => t.transaction_type === 'DEBIT');

    const bankSummary = {
      total_credits: statement.total_deposits || 0,
      total_debits: statement.total_withdrawals || 0,
      credit_count: statement.credit_count || allCredits.length,
      debit_count: statement.debit_count || allDebits.length,
      total_transactions: (statement.credit_count || allCredits.length) + (statement.debit_count || allDebits.length),
    };

    // Check if they match (within RM0.01 tolerance for rounding)
    const creditsMatch = Math.abs(bankSummary.total_credits - systemSummary.total_credits) < 0.01;
    const debitsMatch = Math.abs(bankSummary.total_debits - systemSummary.total_debits) < 0.01;
    const countMatch = bankSummary.total_transactions === systemSummary.total_transactions;

    const isReconciled = creditsMatch && debitsMatch && countMatch;

    res.json({
      success: true,
      statement: {
        id: statement.id,
        month_year: statement.month_year,
        bank_name: statement.bank_name,
        upload_date: statement.upload_date,
      },
      bank_summary: bankSummary,
      system_summary: systemSummary,
      validation: {
        credits_match: creditsMatch,
        debits_match: debitsMatch,
        count_match: countMatch,
        is_reconciled: isReconciled,
        credit_difference: bankSummary.total_credits - systemSummary.total_credits,
        debit_difference: bankSummary.total_debits - systemSummary.total_debits,
        count_difference: bankSummary.total_transactions - systemSummary.total_transactions,
      },
    });
  } catch (error) {
    console.error('Reconciliation error:', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
