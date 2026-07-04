import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { reconciliationAPI } from '../services/api';

const fmt = (v) => `RM ${parseFloat(v || 0).toFixed(2)}`;
const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-MY', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';

export default function ReconciliationPage() {
  const navigate = useNavigate();
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(new Set());

  useEffect(() => {
    reconciliationAPI.getStatusAll()
      .then((res) => {
        if (res.data?.success) {
          const sorted = [...res.data.data].sort((a, b) => {
            if (a.is_reconciled !== b.is_reconciled) return a.is_reconciled ? 1 : -1;
            return b.month_year.localeCompare(a.month_year);
          });
          setData(sorted);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function toggleExpand(id) {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  const passed = data.filter((s) => s.is_reconciled).length;
  const failed = data.length - passed;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-on-surface-variant text-body-lg">Loading reconciliation data…</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div>
        <h2 className="text-headline-md font-headline">Reconciliation</h2>
        <p className="text-body-lg text-on-surface-variant mt-1">
          Bank statement totals vs system-imported totals for every statement
        </p>
      </div>

      {/* Overall summary */}
      <div className="grid grid-cols-3 gap-4">
        <div className="card py-4 text-center">
          <p className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider">Total Statements</p>
          <p className="text-headline-md font-mono font-bold mt-1">{data.length}</p>
        </div>
        <div className="card py-4 text-center border-2 border-green-400 dark:border-green-700 bg-green-50 dark:bg-green-500/10">
          <p className="text-[11px] font-semibold text-green-700 dark:text-green-300 uppercase tracking-wider">Reconciled</p>
          <p className="text-headline-md font-mono font-bold mt-1 text-green-600 dark:text-green-400">{passed}</p>
        </div>
        <div className={`card py-4 text-center border-2 ${failed > 0 ? 'border-red-400 dark:border-red-700 bg-red-50 dark:bg-red-500/10' : 'border-outline'}`}>
          <p className={`text-[11px] font-semibold uppercase tracking-wider ${failed > 0 ? 'text-red-700 dark:text-red-300' : 'text-on-surface-variant'}`}>Failed</p>
          <p className={`text-headline-md font-mono font-bold mt-1 ${failed > 0 ? 'text-red-600 dark:text-red-400' : 'text-on-surface'}`}>{failed}</p>
        </div>
      </div>

      {data.length === 0 && (
        <div className="card text-center py-12 text-on-surface-variant">
          No statements uploaded yet.
        </div>
      )}

      {/* Statement list */}
      <div className="space-y-3">
        {data.map((stmt) => {
          const isOpen = expanded.has(stmt.id);
          const { diff, bank, system } = stmt;

          return (
            <div
              key={stmt.id}
              className={`card p-0 overflow-hidden border-2 ${stmt.is_reconciled ? 'border-green-400 dark:border-green-700' : 'border-red-400 dark:border-red-700'}`}
            >
              {/* Statement row — always visible */}
              <div
                className={`flex items-center gap-4 px-5 py-4 cursor-pointer transition-colors
                  ${stmt.is_reconciled ? 'bg-green-50 dark:bg-green-500/10 hover:bg-green-100 dark:hover:bg-green-500/20' : 'bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20'}`}
                onClick={() => toggleExpand(stmt.id)}
              >
                {/* Status icon */}
                <span className="text-2xl flex-shrink-0">
                  {stmt.is_reconciled ? '✅' : '❌'}
                </span>

                {/* Month + bank */}
                <div className="flex-1 min-w-0">
                  <p className="text-body-lg font-semibold text-on-surface">
                    {stmt.month_year}
                    <span className="ml-2 text-body-sm font-normal text-on-surface-variant">
                      {stmt.bank_name}
                    </span>
                  </p>
                  <p className="text-body-sm text-on-surface-variant truncate">
                    {stmt.file_name} · Uploaded {fmtDate(stmt.upload_date)}
                  </p>
                </div>

                {/* Quick stats */}
                <div className="hidden md:flex items-center gap-6 flex-shrink-0 text-right">
                  <div>
                    <p className="text-body-xs text-on-surface-variant">Transactions</p>
                    <p className={`text-body-md font-semibold ${diff.count_match ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                      {system.total} / {bank.total}
                    </p>
                  </div>
                  <div>
                    <p className="text-body-xs text-on-surface-variant">Debits</p>
                    <p className={`text-body-md font-mono font-semibold ${diff.debits_match ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                      {fmt(system.debits)}
                    </p>
                  </div>
                  <div>
                    <p className="text-body-xs text-on-surface-variant">Credits</p>
                    <p className={`text-body-md font-mono font-semibold ${diff.credits_match ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                      {fmt(system.credits)}
                    </p>
                  </div>
                </div>

                {/* Failed badges */}
                {!stmt.is_reconciled && (
                  <div className="flex flex-col gap-1 flex-shrink-0">
                    {!diff.debits_match && (
                      <span className="text-[10px] px-2 py-0.5 bg-error-container text-on-error-container rounded font-semibold">
                        Debit off {fmt(Math.abs(diff.debit_diff))}
                      </span>
                    )}
                    {!diff.credits_match && (
                      <span className="text-[10px] px-2 py-0.5 bg-error-container text-on-error-container rounded font-semibold">
                        Credit off {fmt(Math.abs(diff.credit_diff))}
                      </span>
                    )}
                    {!diff.count_match && (
                      <span className="text-[10px] px-2 py-0.5 bg-error-container text-on-error-container rounded font-semibold">
                        Count off {Math.abs(diff.count_diff)} tx
                      </span>
                    )}
                  </div>
                )}

                {/* Expand chevron */}
                <span className="text-on-surface-variant text-lg flex-shrink-0 ml-2">
                  {isOpen ? '▲' : '▼'}
                </span>
              </div>

              {/* Expanded detail */}
              {isOpen && (
                <div className="px-5 py-4 border-t-2 border-outline bg-surface">
                  <table className="w-full text-body-sm text-left">
                    <thead>
                      <tr>
                        <th className="py-2 pr-4 text-on-surface-variant font-semibold uppercase text-[11px] tracking-wider">Metric</th>
                        <th className="py-2 pr-4 text-right text-on-surface-variant font-semibold uppercase text-[11px] tracking-wider">PDF / Bank</th>
                        <th className="py-2 pr-4 text-right text-on-surface-variant font-semibold uppercase text-[11px] tracking-wider">System</th>
                        <th className="py-2 text-right text-on-surface-variant font-semibold uppercase text-[11px] tracking-wider">Difference</th>
                        <th className="py-2 text-center text-on-surface-variant font-semibold uppercase text-[11px] tracking-wider w-16">Match</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline">
                      <DetailRow
                        label="Total Debits"
                        bank={fmt(bank.debits)}
                        system={fmt(system.debits)}
                        diff={diff.debit_diff !== 0 ? fmt(Math.abs(diff.debit_diff)) : null}
                        match={diff.debits_match}
                      />
                      <DetailRow
                        label="Total Credits"
                        bank={fmt(bank.credits)}
                        system={fmt(system.credits)}
                        diff={diff.credit_diff !== 0 ? fmt(Math.abs(diff.credit_diff)) : null}
                        match={diff.credits_match}
                      />
                      <DetailRow
                        label="Debit Count"
                        bank={bank.debit_count}
                        system={system.debit_count}
                        diff={bank.debit_count !== system.debit_count ? Math.abs(bank.debit_count - system.debit_count) + ' tx' : null}
                        match={bank.debit_count === system.debit_count}
                      />
                      <DetailRow
                        label="Credit Count"
                        bank={bank.credit_count}
                        system={system.credit_count}
                        diff={bank.credit_count !== system.credit_count ? Math.abs(bank.credit_count - system.credit_count) + ' tx' : null}
                        match={bank.credit_count === system.credit_count}
                      />
                      <DetailRow
                        label="Total Transactions"
                        bank={bank.total}
                        system={system.total}
                        diff={diff.count_diff !== 0 ? Math.abs(diff.count_diff) + ' tx' : null}
                        match={diff.count_match}
                      />
                    </tbody>
                  </table>

                  {/* Action for failed */}
                  {!stmt.is_reconciled && (
                    <div className="mt-4 flex items-center gap-3">
                      <p className="text-body-sm text-on-surface-variant flex-1">
                        Some values don't match the PDF. Go to Compare to find the missing or wrong transactions.
                      </p>
                      <button
                        onClick={() => navigate(`/compare?statement_id=${stmt.id}`)}
                        className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white font-semibold text-body-sm rounded border-2 border-red-600 transition-colors flex-shrink-0"
                      >
                        Open Compare →
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DetailRow({ label, bank, system, diff, match }) {
  return (
    <tr className={match ? '' : 'bg-red-50 dark:bg-red-500/10'}>
      <td className="py-2.5 pr-4 font-medium text-on-surface">{label}</td>
      <td className="py-2.5 pr-4 text-right font-mono text-on-surface">{bank}</td>
      <td className="py-2.5 pr-4 text-right font-mono text-on-surface">{system}</td>
      <td className="py-2.5 text-right font-mono font-semibold text-red-600 dark:text-red-400">
        {diff ? `−${diff}` : <span className="text-on-surface-variant opacity-40">—</span>}
      </td>
      <td className="py-2.5 text-center text-lg">{match ? '✅' : '❌'}</td>
    </tr>
  );
}
