import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getStatements, getTransactions, updateTransaction } from '../services/api';

const formatRM = (v) => `RM ${parseFloat(v || 0).toFixed(2)}`;
const formatDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-MY', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';

export default function ComparePage() {
  const [searchParams] = useSearchParams();
  const [statements, setStatements] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [selectedStmt, setSelectedStmt] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pdfError, setPdfError] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL'); // ALL | PENDING | VERIFIED

  // Checklist: Set of checked transaction IDs (persisted in localStorage)
  const [checked, setChecked] = useState(new Set());
  // Local type overrides: Map<txId, 'DEBIT'|'CREDIT'>
  const [typeOverrides, setTypeOverrides] = useState(new Map());

  function loadChecked(statementId) {
    try {
      const saved = localStorage.getItem(`compare_checked_${statementId}`);
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  }

  function saveChecked(statementId, checkedSet) {
    try {
      localStorage.setItem(
        `compare_checked_${statementId}`,
        JSON.stringify([...checkedSet])
      );
    } catch {
      // storage full or unavailable — silently ignore
    }
  }

  useEffect(() => {
    getStatements().then((d) => {
      if (d.success) {
        setStatements(d.data);
        const autoId = searchParams.get('statement_id');
        if (autoId) handleSelect(autoId, d.data);
      }
    }).catch(() => {});
  }, []);

  async function handleSelect(id, stmtList = statements) {
    setSelectedId(id);
    setTransactions([]);
    setSearch('');
    setTypeFilter('ALL');
    setStatusFilter('ALL');
    setPdfError(false);
    setChecked(new Set());
    setTypeOverrides(new Map());

    if (!id) { setSelectedStmt(null); return; }

    const stmt = stmtList.find((s) => s.id.toString() === id.toString());
    setSelectedStmt(stmt);
    setChecked(loadChecked(id));
    setLoading(true);

    try {
      const res = await getTransactions({ statement_id: id, limit: 2000 });
      if (res.success) setTransactions(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function toggleType(e, tx) {
    e.stopPropagation(); // don't trigger checkbox
    const newType = (typeOverrides.get(tx.id) || tx.transaction_type) === 'DEBIT' ? 'CREDIT' : 'DEBIT';
    try {
      await updateTransaction(tx.id, { transaction_type: newType });
      setTypeOverrides((prev) => new Map(prev).set(tx.id, newType));
      setTransactions((prev) => prev.map((t) => t.id === tx.id ? { ...t, transaction_type: newType } : t));
    } catch (err) {
      console.error('Failed to update type:', err);
    }
  }

  function toggleCheck(txId) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(txId)) next.delete(txId);
      else next.add(txId);
      saveChecked(selectedId, next);
      return next;
    });
  }

  function checkAll() {
    const next = new Set(filtered.map((tx) => tx.id));
    setChecked(next);
    saveChecked(selectedId, next);
  }

  function uncheckAll() {
    const next = new Set();
    setChecked(next);
    saveChecked(selectedId, next);
  }

  const filtered = transactions.filter((tx) => {
    const matchSearch =
      !search ||
      tx.merchant_name?.toLowerCase().includes(search.toLowerCase()) ||
      (tx.reference_no || '').toLowerCase().includes(search.toLowerCase()) ||
      String(tx.amount).includes(search);
    const matchType = typeFilter === 'ALL' || tx.transaction_type === typeFilter;
    const isVerified = checked.has(tx.id);
    const matchStatus =
      statusFilter === 'ALL' ||
      (statusFilter === 'PENDING' && !isVerified) ||
      (statusFilter === 'VERIFIED' && isVerified);
    return matchSearch && matchType && matchStatus;
  });

  // Always show pending first, verified at bottom
  const sortedFiltered = [
    ...filtered.filter((tx) => !checked.has(tx.id)),
    ...filtered.filter((tx) => checked.has(tx.id)),
  ];

  const pendingCount  = transactions.filter((tx) => !checked.has(tx.id)).length;
  const verifiedCount = transactions.filter((tx) =>  checked.has(tx.id)).length;
  const checkedCount  = filtered.filter((tx) => checked.has(tx.id)).length;
  const allChecked    = filtered.length > 0 && checkedCount === filtered.length;

  const totalDR = filtered.filter((t) => t.transaction_type === 'DEBIT').reduce((s, t) => s + t.amount, 0);
  const totalCR = filtered.filter((t) => t.transaction_type === 'CREDIT').reduce((s, t) => s + t.amount, 0);

  const pdfUrl = selectedId ? `/api/statements/${selectedId}/pdf` : null;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <h2 className="text-headline-md font-headline">Compare</h2>
        <p className="text-body-lg text-on-surface-variant mt-1">
          Original PDF vs system-parsed transactions — tick each row as you verify
        </p>
      </div>

      {/* Statement picker */}
      <div className="card">
        <label className="block text-body-sm font-semibold text-on-surface mb-2">
          Select Bank Statement
        </label>
        <select
          value={selectedId}
          onChange={(e) => handleSelect(e.target.value)}
          className="w-full px-4 py-2 border-2 border-outline rounded bg-surface text-on-surface text-body-md focus:border-primary focus:outline-none"
        >
          <option value="">-- Choose a statement --</option>
          {statements.map((s) => (
            <option key={s.id} value={s.id}>
              {s.month_year} — {s.bank_name} · {s.file_name}
            </option>
          ))}
        </select>
      </div>

      {selectedStmt && (
        <>
          {/* Summary strip */}
          <div className="grid grid-cols-5 gap-3">
            <SummaryCard label="Statement" value={selectedStmt.month_year} />
            <SummaryCard label="Total Transactions" value={transactions.length} />
            <SummaryCard label="Total Debits" value={formatRM(totalDR)} valueClass="text-red-600 dark:text-red-400" />
            <SummaryCard label="Total Credits" value={formatRM(totalCR)} valueClass="text-green-600 dark:text-green-400" />
            <SummaryCard
              label="Verified"
              value={`${checkedCount} / ${filtered.length}`}
              valueClass={
                filtered.length > 0 && checkedCount === filtered.length
                  ? 'text-green-600 dark:text-green-400'
                  : checkedCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-on-surface'
              }
            />
          </div>

          {/* Progress bar */}
          {filtered.length > 0 && (
            <div className="w-full bg-surface-container-low rounded h-2 border border-outline overflow-hidden">
              <div
                className="h-full bg-green-500 transition-all duration-300"
                style={{ width: `${(checkedCount / filtered.length) * 100}%` }}
              />
            </div>
          )}

          {/* Side-by-side panels */}
          <div className="grid grid-cols-2 gap-4" style={{ height: 'calc(100vh - 360px)', minHeight: 500 }}>

            {/* LEFT — PDF Viewer */}
            <div className="card p-0 overflow-hidden flex flex-col">
              <div className="bg-surface-container-low border-b-2 border-outline px-4 py-3 flex-shrink-0 flex items-center justify-between">
                <div>
                  <h3 className="font-headline text-headline-sm">Original PDF</h3>
                  <p className="text-body-sm text-on-surface-variant truncate max-w-xs">
                    {selectedStmt.file_name}
                  </p>
                </div>
                <a
                  href={pdfUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-body-sm text-primary underline hover:opacity-70"
                >
                  Open in tab ↗
                </a>
              </div>

              <div className="flex-1 relative">
                {pdfError ? (
                  <div className="flex flex-col items-center justify-center h-full text-center p-6">
                    <p className="text-on-surface-variant font-semibold">PDF not available</p>
                    <p className="text-body-sm text-on-surface-variant mt-1">
                      The original file may have been moved or deleted.
                    </p>
                    <a
                      href={pdfUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 px-4 py-2 border-2 border-outline rounded text-body-sm hover:bg-surface-container-low"
                    >
                      Try direct link
                    </a>
                  </div>
                ) : (
                  <iframe
                    src={pdfUrl}
                    title="Bank Statement PDF"
                    className="w-full h-full border-0"
                    onError={() => setPdfError(true)}
                  />
                )}
              </div>
            </div>

            {/* RIGHT — System Transactions */}
            <div className="card p-0 overflow-hidden flex flex-col">
              <div className="bg-surface-container-low border-b-2 border-outline px-4 py-3 flex-shrink-0">
                {/* Title + check-all */}
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <h3 className="font-headline text-headline-sm">System Parsed</h3>
                    <p className="text-body-sm text-on-surface-variant">
                      {transactions.length} transactions imported
                    </p>
                  </div>
                  <button
                    onClick={allChecked ? uncheckAll : checkAll}
                    className="text-body-xs px-2 py-1 border border-outline rounded hover:bg-surface-container text-on-surface-variant transition-colors"
                  >
                    {allChecked ? 'Uncheck all' : 'Check all'}
                  </button>
                </div>

                {/* Status tabs */}
                <div className="flex gap-1 mb-2">
                  {[
                    { key: 'ALL',      label: 'All',      count: transactions.length },
                    { key: 'PENDING',  label: '⏳ Pending',  count: pendingCount },
                    { key: 'VERIFIED', label: '✅ Verified', count: verifiedCount },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      onClick={() => setStatusFilter(tab.key)}
                      className={`px-3 py-1 rounded text-body-xs font-semibold border transition-colors
                        ${statusFilter === tab.key
                          ? tab.key === 'PENDING'  ? 'bg-amber-100 dark:bg-amber-500/20 border-amber-400 dark:border-amber-600 text-amber-800 dark:text-amber-200'
                          : tab.key === 'VERIFIED' ? 'bg-green-100 dark:bg-green-500/20 border-green-500 dark:border-green-600 text-green-800 dark:text-green-200'
                          : 'bg-primary-container border-primary text-on-primary-container'
                          : 'bg-surface border-outline text-on-surface-variant hover:bg-surface-container-low'
                        }`}
                    >
                      {tab.label} ({tab.count})
                    </button>
                  ))}
                </div>

                {/* Search + type filter */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Search merchant, ref, amount…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="flex-1 px-3 py-1.5 border-2 border-outline rounded text-body-sm bg-surface focus:border-primary focus:outline-none"
                  />
                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="px-2 py-1.5 border-2 border-outline rounded text-body-sm bg-surface focus:border-primary focus:outline-none"
                  >
                    <option value="ALL">All</option>
                    <option value="DEBIT">Debit</option>
                    <option value="CREDIT">Credit</option>
                  </select>
                </div>
              </div>

              {/* Transaction list */}
              <div className="overflow-y-auto flex-1">
                {loading ? (
                  <div className="flex items-center justify-center h-32">
                    <p className="text-on-surface-variant">Loading transactions…</p>
                  </div>
                ) : filtered.length === 0 ? (
                  <p className="text-center text-on-surface-variant py-10">No transactions found</p>
                ) : (
                  sortedFiltered.map((tx, i) => {
                    const isChecked = checked.has(tx.id);
                    const currentType = typeOverrides.get(tx.id) || tx.transaction_type;
                    const isDR = currentType === 'DEBIT';
                    const wasChanged = typeOverrides.has(tx.id) && typeOverrides.get(tx.id) !== tx.transaction_type;
                    return (
                      <div
                        key={tx.id}
                        onClick={() => toggleCheck(tx.id)}
                        className={`flex items-center gap-3 px-3 py-2.5 border-b border-outline last:border-0 cursor-pointer select-none transition-colors
                          ${isChecked
                            ? 'bg-green-50 dark:bg-green-500/10 border-l-4 border-l-green-500'
                            : 'bg-amber-50 dark:bg-amber-500/10 border-l-4 border-l-amber-400 hover:bg-amber-100 dark:hover:bg-amber-500/20'
                          }`}
                      >
                        {/* Pass / Pending badge */}
                        <div className="flex-shrink-0 w-16 text-center">
                          {isChecked ? (
                            <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary-container text-on-primary-container border border-primary">
                              ✅ PASS
                            </span>
                          ) : (
                            <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-200 border border-amber-400 dark:border-amber-600">
                              ⏳ PENDING
                            </span>
                          )}
                        </div>

                        {/* Checkbox */}
                        <div className={`w-5 h-5 flex-shrink-0 rounded border-2 flex items-center justify-center transition-colors
                          ${isChecked ? 'bg-green-500 border-green-500' : 'border-amber-400 bg-surface'}`}
                        >
                          {isChecked && (
                            <svg className="w-3 h-3 text-white" viewBox="0 0 12 12" fill="none">
                              <polyline points="2,6 5,9 10,3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          )}
                        </div>

                        {/* Amount + type toggle */}
                        <div className="flex-shrink-0 w-36 flex items-center gap-1.5">
                          <div>
                            <p className={`text-body-sm font-mono font-bold ${isDR ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}>
                              {isDR ? '−' : '+'}{formatRM(tx.amount)}
                            </p>
                            {tx.balance_after != null && (
                              <p className="text-body-xs text-on-surface-variant opacity-60">
                                bal {formatRM(tx.balance_after)}
                              </p>
                            )}
                          </div>
                          <button
                            onClick={(e) => toggleType(e, tx)}
                            title="Click to flip DEBIT ↔ CREDIT"
                            className={`flex-shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded border transition-colors
                              ${isDR
                                ? 'bg-error-container border-error text-on-error-container hover:opacity-80'
                                : 'bg-primary-container border-primary text-on-primary-container hover:opacity-80'
                              }
                              ${wasChanged ? 'ring-2 ring-amber-400' : ''}`}
                          >
                            {isDR ? 'DR' : 'CR'}
                          </button>
                        </div>

                        {/* Date */}
                        <span className="text-body-xs text-on-surface-variant w-14 flex-shrink-0">
                          {formatDate(tx.transaction_date)}
                        </span>

                        {/* Merchant */}
                        <div className="flex-1 min-w-0">
                          <p className={`text-body-sm font-semibold truncate ${isChecked ? 'text-on-surface-variant line-through' : 'text-on-surface'}`}>
                            {tx.merchant_name}
                          </p>
                          {tx.reference_no && (
                            <p className="text-body-xs text-on-surface-variant opacity-70">
                              #{tx.reference_no}
                            </p>
                          )}
                        </div>

                        {/* Row number */}
                        <span className="text-body-xs text-on-surface-variant w-5 flex-shrink-0 text-right opacity-40">
                          {i + 1}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function SummaryCard({ label, value, valueClass = 'text-on-surface' }) {
  return (
    <div className="card py-3 px-4">
      <p className="text-[11px] font-semibold text-on-surface-variant uppercase tracking-wider">{label}</p>
      <p className={`text-headline-sm font-mono font-bold mt-1 ${valueClass}`}>{value}</p>
    </div>
  );
}
