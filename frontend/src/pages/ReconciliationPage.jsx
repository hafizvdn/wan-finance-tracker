import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { reconciliationAPI } from '../services/api';

export default function ReconciliationPage() {
  const { t } = useTranslation();
  const [statements, setStatements] = useState([]);
  const [selectedStatement, setSelectedStatement] = useState(null);
  const [validationData, setValidationData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchStatements();
  }, []);

  async function fetchStatements() {
    try {
      const res = await reconciliationAPI.getStatements();
      if (res.data && res.data.success) {
        setStatements(res.data.data);
      }
    } catch (err) {
      console.error('Failed to fetch statements:', err);
    }
  }

  async function handleSelectStatement(statementId) {
    setSelectedStatement(statementId);
    setLoading(true);
    try {
      const res = await reconciliationAPI.validate(statementId);
      if (res.data && res.data.success) {
        setValidationData(res.data);
      }
    } catch (err) {
      console.error('Failed to validate:', err);
    } finally {
      setLoading(false);
    }
  }

  if (!selectedStatement || !validationData) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h2 className="text-headline-md font-headline">{t('reconciliation.title')}</h2>
          <p className="text-body-lg text-on-surface-variant mt-1">
            {t('reconciliation.subtitle')}
          </p>
        </div>

        <div className="card">
          <label className="block text-body-lg font-semibold text-on-surface mb-2">
            {t('reconciliation.selectStatement')}
          </label>
          <select
            onChange={(e) => handleSelectStatement(e.target.value)}
            value=""
            className="w-full px-4 py-2 border-2 border-outline rounded bg-surface text-on-surface text-body-md focus:border-primary focus:outline-none"
          >
            <option value="">{t('reconciliation.chooseStatement')}</option>
            {statements.map((stmt) => (
              <option key={stmt.id} value={stmt.id}>
                {stmt.month_year} - {stmt.bank_name} ({stmt.transaction_count} transactions)
              </option>
            ))}
          </select>
        </div>

        {statements.length === 0 && (
          <div className="card bg-surface-container-low p-6 text-center">
            <p className="text-on-surface-variant">{t('reconciliation.noStatementsAvailable')}</p>
          </div>
        )}
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-on-surface-variant text-body-lg">{t('reconciliation.validating')}</p>
      </div>
    );
  }

  const { statement, bank_summary, system_summary, validation } = validationData;
  const isReconciled = validation.is_reconciled;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-headline-md font-headline">{t('reconciliation.title')}</h2>
          <p className="text-body-lg text-on-surface-variant mt-1">
            {statement.month_year} - {statement.bank_name}
          </p>
        </div>
        <button
          onClick={() => setSelectedStatement(null)}
          className="px-4 py-2 border-2 border-outline rounded text-on-surface hover:bg-surface-container-low"
        >
          {t('reconciliation.changeStatement')}
        </button>
      </div>

      {/* Status Card */}
      <div
        className={`card border-2 p-6 ${
          isReconciled ? 'bg-[#c8e6c9] border-[#4CAF50]' : 'bg-[#ffdad6] border-[#F44336]'
        }`}
      >
        <div className="flex items-center gap-4">
          <div className="text-4xl">
            {isReconciled ? '✅' : '❌'}
          </div>
          <div className="flex-1">
            <h3 className="text-headline-md font-headline text-on-surface">
              {isReconciled ? t('reconciliation.fullyReconciled') : t('reconciliation.reconciliationFailed')}
            </h3>
            <p className="text-body-lg text-on-surface mt-1">
              {isReconciled
                ? t('reconciliation.successMessage')
                : t('reconciliation.failureMessage')}
            </p>
          </div>
        </div>
      </div>

      {/* Comparison Table */}
      <div className="card">
        <h3 className="text-headline-sm font-headline mb-4">{t('reconciliation.importValidation')}</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-body-sm">
            <thead>
              <tr>
                <th className="px-4 py-2 font-semibold bg-surface-container-low border-b-2 border-outline">{t('reconciliation.metric')}</th>
                <th className="px-4 py-2 font-semibold bg-surface-container-low border-b-2 border-outline text-right">{t('reconciliation.bankStatement')}</th>
                <th className="px-4 py-2 font-semibold bg-surface-container-low border-b-2 border-outline text-right">{t('reconciliation.systemImport')}</th>
                <th className="px-4 py-2 font-semibold bg-surface-container-low border-b-2 border-outline text-center">{t('reconciliation.status')}</th>
              </tr>
            </thead>
            <tbody>
              <tr className={validation.credits_match ? 'bg-[#f0f9ff]' : 'bg-[#fff3e0]'}>
                <td className="px-4 py-3 font-semibold">{t('reconciliation.totalCredits')}</td>
                <td className="px-4 py-3 text-right font-mono">RM {bank_summary.total_credits.toFixed(2)}</td>
                <td className="px-4 py-3 text-right font-mono">RM {system_summary.total_credits.toFixed(2)}</td>
                <td className="px-4 py-3 text-center">
                  {validation.credits_match ? '✅' : '❌'}
                </td>
              </tr>
              <tr className={validation.debits_match ? 'bg-[#f0f9ff]' : 'bg-[#fff3e0]'}>
                <td className="px-4 py-3 font-semibold">{t('reconciliation.totalDebits')}</td>
                <td className="px-4 py-3 text-right font-mono">RM {bank_summary.total_debits.toFixed(2)}</td>
                <td className="px-4 py-3 text-right font-mono">RM {system_summary.total_debits.toFixed(2)}</td>
                <td className="px-4 py-3 text-center">
                  {validation.debits_match ? '✅' : '❌'}
                </td>
              </tr>
              <tr className={validation.count_match ? 'bg-[#f0f9ff]' : 'bg-[#fff3e0]'}>
                <td className="px-4 py-3 font-semibold">{t('reconciliation.totalTransactions')}</td>
                <td className="px-4 py-3 text-right font-mono">{bank_summary.total_transactions}</td>
                <td className="px-4 py-3 text-right font-mono">{system_summary.total_transactions}</td>
                <td className="px-4 py-3 text-center">
                  {validation.count_match ? '✅' : '❌'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Details */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <DetailCard
          label={t('reconciliation.creditCount')}
          bank={bank_summary.credit_count}
          system={system_summary.credit_count}
          match={bank_summary.credit_count === system_summary.credit_count}
        />
        <DetailCard
          label={t('reconciliation.debitCount')}
          bank={bank_summary.debit_count}
          system={system_summary.debit_count}
          match={bank_summary.debit_count === system_summary.debit_count}
        />
        <DetailCard
          label={t('reconciliation.uploadDate')}
          bank={new Date(statement.upload_date).toLocaleDateString()}
          system={new Date(statement.upload_date).toLocaleDateString()}
          match={true}
        />
      </div>

      {!isReconciled && (
        <div className="card bg-[#fff3e0] border-2 border-[#FF9800] p-4">
          <h4 className="font-semibold text-on-surface mb-2">⚠️ {t('reconciliation.discrepanciesFound')}</h4>
          <ul className="text-body-sm text-on-surface-variant space-y-1">
            {validation.credit_difference !== 0 && (
              <li>• {t('reconciliation.creditDifference')}: RM {Math.abs(validation.credit_difference).toFixed(2)}</li>
            )}
            {validation.debit_difference !== 0 && (
              <li>• {t('reconciliation.debitDifference')}: RM {Math.abs(validation.debit_difference).toFixed(2)}</li>
            )}
            {validation.count_difference !== 0 && (
              <li>• {t('reconciliation.transactionCountDifference')}: {Math.abs(validation.count_difference)}</li>
            )}
          </ul>
        </div>
      )}

      {/* Action Button */}
      <div className="flex gap-3">
        <button
          onClick={() => setSelectedStatement(null)}
          className="px-4 py-2 border-2 border-outline rounded text-on-surface hover:bg-surface-container-low"
        >
          {t('reconciliation.checkAnotherStatement')}
        </button>
      </div>
    </div>
  );
}

function DetailCard({ label, bank, system, match }) {
  return (
    <div className="card">
      <p className="text-label-bold text-on-surface-variant uppercase tracking-widest mb-2">{label}</p>
      <div className="space-y-2">
        <div>
          <p className="text-body-sm text-on-surface-variant">Bank</p>
          <p className="font-semibold text-on-surface">{bank}</p>
        </div>
        <div>
          <p className="text-body-sm text-on-surface-variant">System</p>
          <p className="font-semibold text-on-surface">{system}</p>
        </div>
        <div className="text-right">
          <p className="text-2xl">{match ? '✅' : '❌'}</p>
        </div>
      </div>
    </div>
  );
}
