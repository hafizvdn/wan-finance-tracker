import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { getTransactions, updateTransaction, getCategories, bulkCategorize, deleteTransaction, bulkDeleteTransactions, restoreTransaction, reconciliationAPI } from '../services/api';
import { useAppContext } from '../App';
import ConfirmDialog from '../components/ConfirmDialog';

function isManuallyVerified(statementId, transactionCount) {
  try {
    const saved = localStorage.getItem(`compare_checked_${statementId}`);
    const checkedCount = saved ? JSON.parse(saved).length : 0;
    return checkedCount >= (transactionCount || 0) && transactionCount > 0;
  } catch {
    return false;
  }
}

export default function TransactionsList() {
  const { t } = useTranslation();
  const { selectedMonth, selectedYear, selectedStatement, refreshKey, triggerRefresh, availableStatements } = useAppContext();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [transactions, setTransactions] = useState([]);
  const [categories, setCats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState({ page: 1, total: 0, total_pages: 0, limit: 10 });

  // Filters
  const [showFilters, setShowFilters] = useState(false);
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterStatus, setFilterStatus] = useState(searchParams.get('status') || '');
  const [filterType, setFilterType] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState('transaction_date');
  const [sortOrder, setSortOrder] = useState('ASC');

  // Modal
  const [editingTx, setEditingTx] = useState(null);
  const [editCategory, setEditCategory] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editPaymentType, setEditPaymentType] = useState('');
  const [editStaffName, setEditStaffName] = useState('');
  const [saving, setSaving] = useState(false);

  // Bulk
  const [selected, setSelected] = useState(new Set());
  const [bulkCategory, setBulkCategory] = useState('');

  // Reconciliation status per statement: Map<id, {is_reconciled, month_year, bank_name}>
  const [reconStatus, setReconStatus] = useState(new Map());

  // Confirm Dialog
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [confirmData, setConfirmData] = useState({
    title: '',
    message: '',
    confirmText: '',
    isDanger: true,
    action: null,
  });

  const fetchTransactions = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const params = {
        page,
        limit: 10,
        sort_by: sortBy,
        sort_order: sortOrder,
      };
      // If statement is selected, it auto-updates the month in context
      // So we always use selectedMonth (which is either user-selected or auto-updated by statement)
      if (selectedMonth) {
        params.month_year = selectedMonth;
      } else if (selectedYear) {
        params.year = selectedYear;
      }
      if (search) params.search = search;
      if (filterCategory) params.category_id = filterCategory;
      if (filterStatus) params.status = filterStatus;
      if (filterType) params.transaction_type = filterType;
      if (selectedStatement) params.statement_id = selectedStatement;
      if (showArchived) params.show_archived = 'true';

      const res = await getTransactions(params);
      if (res.success) {
        setTransactions(res.data);
        setPagination(res.pagination);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [selectedMonth, selectedYear, selectedStatement, search, filterCategory, filterStatus, filterType, showArchived, sortBy, sortOrder]);

  useEffect(() => {
    getCategories().then((res) => {
      if (res.success) setCats(res.data);
    });
    reconciliationAPI.getStatusAll().then((res) => {
      if (res.data?.success) {
        const map = new Map(res.data.data.map((s) => [s.id, s]));
        setReconStatus(map);
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    fetchTransactions(1);
  }, [fetchTransactions, refreshKey]);

  function openEdit(tx) {
    setEditingTx(tx);
    setEditCategory(tx.category_id || '');
    setEditNotes(tx.notes || '');
    // Pre-fill staff fields: saved value, else the auto-detected suggestion when
    // this transaction is already in a staff (salary) category.
    setEditPaymentType(tx.payment_type || (tx.is_staff_related ? (tx.suggested_payment_type || 'SALARY') : ''));
    setEditStaffName(tx.staff_name || (tx.is_staff_related ? (tx.suggested_staff_name || tx.merchant_name || '') : ''));
  }

  // When the user switches to a staff-related category, pre-fill the payment type
  // and staff person from the saved value or the auto-detected suggestion.
  function handleCategoryChange(newCatId) {
    setEditCategory(newCatId);
    const cat = categories.find((c) => String(c.id) === String(newCatId));
    if (cat && cat.is_staff_related && editingTx) {
      if (!editPaymentType) setEditPaymentType(editingTx.payment_type || editingTx.suggested_payment_type || 'SALARY');
      if (!editStaffName) setEditStaffName(editingTx.staff_name || editingTx.suggested_staff_name || editingTx.merchant_name || '');
    }
  }

  async function saveEdit() {
    if (!editingTx) return;
    setSaving(true);
    try {
      const res = await updateTransaction(editingTx.id, {
        category_id: editCategory || null,
        notes: editNotes,
        payment_type: editPaymentType || null,
        staff_name: editStaffName || null,
      });
      if (res.success) {
        setTransactions((prev) =>
          prev.map((t) => (t.id === editingTx.id ? { ...t, ...res.data } : t))
        );
        setEditingTx(null);
        // No triggerRefresh — local state already updated, stays on current page
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  }

  // Navigate to next uncategorized after save
  async function saveAndNext() {
    if (!editingTx) return;
    setSaving(true);
    try {
      const res = await updateTransaction(editingTx.id, {
        category_id: editCategory || null,
        notes: editNotes,
        payment_type: editPaymentType || null,
        staff_name: editStaffName || null,
      });
      if (res.success) {
        setTransactions((prev) =>
          prev.map((t) => (t.id === editingTx.id ? { ...t, ...res.data } : t))
        );

        // Find next uncategorized on current page
        const currentIdx = transactions.findIndex((t) => t.id === editingTx.id);
        const next = transactions.slice(currentIdx + 1).find((t) => t.status === 'UNCATEGORIZED');
        if (next) {
          openEdit(next);
        } else {
          setEditingTx(null);
        }
        // No triggerRefresh — stays on current page
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  }

  function toggleSelect(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAll() {
    if (selected.size === transactions.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(transactions.map((t) => t.id)));
    }
  }

  async function handleBulkCategorize() {
    if (selected.size === 0 || !bulkCategory) return;
    try {
      await bulkCategorize([...selected], parseInt(bulkCategory));
      setSelected(new Set());
      setBulkCategory('');
      fetchTransactions(pagination.page);
    } catch (err) {
      console.error(err);
    }
  }

  async function handleBulkDelete() {
    if (selected.size === 0) return;

    setConfirmData({
      title: 'Delete Transactions',
      message: `Are you sure you want to delete ${selected.size} transaction${selected.size > 1 ? 's' : ''}? This action cannot be undone.`,
      confirmText: 'Delete',
      isDanger: true,
      action: async () => {
        try {
          await bulkDeleteTransactions([...selected]);
          setSelected(new Set());
          fetchTransactions(pagination.page);
          triggerRefresh();
        } catch (err) {
          console.error(err);
        }
      },
    });
    setIsConfirmOpen(true);
  }

  async function handleDelete() {
    if (!editingTx) return;

    setConfirmData({
      title: 'Delete Transaction',
      message: `Are you sure you want to delete this transaction from ${editingTx.merchant_name}? This action cannot be undone.`,
      confirmText: 'Delete',
      isDanger: true,
      action: async () => {
        setSaving(true);
        try {
          await deleteTransaction(editingTx.id);
          setEditingTx(null);
          fetchTransactions(pagination.page);
          triggerRefresh();
        } catch (err) {
          console.error(err);
        } finally {
          setSaving(false);
        }
      },
    });
    setIsConfirmOpen(true);
  }

  async function handleConfirm() {
    if (confirmData.action) {
      await confirmData.action();
      setIsConfirmOpen(false);
    }
  }

  async function handleRestore() {
    if (!editingTx) return;

    setSaving(true);
    try {
      await restoreTransaction(editingTx.id);
      setEditingTx(null);
      fetchTransactions(pagination.page);
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  }

  function handleSort(col) {
    if (sortBy === col) {
      setSortOrder((o) => (o === 'ASC' ? 'DESC' : 'ASC'));
    } else {
      setSortBy(col);
      setSortOrder('ASC');
    }
  }

  const SortArrow = ({ col }) => {
    if (sortBy !== col) return null;
    return <span className="ml-1">{sortOrder === 'ASC' ? '\u2191' : '\u2193'}</span>;
  };

  // A statement is "cleared" if reconciled OR manually verified in Compare
  const clearedStatementIds = useMemo(() => {
    const cleared = new Set();
    for (const [id, stmt] of reconStatus) {
      if (stmt.is_reconciled) {
        cleared.add(id);
      } else if (isManuallyVerified(id, availableStatements?.find((s) => s.id === id)?.transaction_count)) {
        cleared.add(id);
      }
    }
    return cleared;
  }, [reconStatus, availableStatements]);

  // Statements that are NOT cleared — need user to go verify in Compare
  const pendingStatements = useMemo(
    () => [...reconStatus.values()].filter((s) => !clearedStatementIds.has(s.id)),
    [reconStatus, clearedStatementIds]
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-headline-md font-headline">{t('nav.payroll')}</h2>
        <p className="text-body-md text-on-surface-variant">
          {pagination.total} {t('common.total')}
        </p>
      </div>

      {/* Pending verification banner */}
      {pendingStatements.length > 0 && (
        <div className="flex items-start justify-between gap-4 px-4 py-3 bg-amber-50 dark:bg-amber-500/10 border-2 border-amber-400 dark:border-amber-600/70 rounded">
          <div className="flex items-start gap-3">
            <span className="text-amber-500 dark:text-amber-400 text-xl mt-0.5">⚠️</span>
            <div>
              <p className="text-body-md font-semibold text-amber-800 dark:text-amber-200">
                {pendingStatements.length} statement{pendingStatements.length > 1 ? 's' : ''} failed reconciliation — transactions hidden
              </p>
              <p className="text-body-sm text-amber-700 dark:text-amber-300 mt-0.5">
                {pendingStatements.map((s) => `${s.month_year} (${s.bank_name})`).join(' · ')}
              </p>
              <p className="text-body-sm text-amber-600 dark:text-amber-300/80 mt-1">
                Go to Compare, tick off each transaction against the PDF, then come back.
              </p>
            </div>
          </div>
          <button
            onClick={() => navigate('/compare')}
            className="flex-shrink-0 px-4 py-2 bg-amber-400 hover:bg-amber-500 dark:bg-amber-600 dark:hover:bg-amber-500 text-amber-900 dark:text-amber-50 font-semibold text-body-sm rounded border-2 border-amber-500 transition-colors whitespace-nowrap"
          >
            Verify now →
          </button>
        </div>
      )}

      {/* Filter toggle header */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => setShowFilters((v) => !v)}
          className="flex items-center gap-2 px-4 py-2 border-2 border-outline rounded bg-surface hover:bg-surface-container-low transition-colors text-body-sm font-semibold text-on-surface"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="4" y1="6" x2="20" y2="6" /><line x1="8" y1="12" x2="16" y2="12" /><line x1="11" y1="18" x2="13" y2="18" />
          </svg>
          Filter &amp; Sort
          {/* Active filter indicator */}
          {(search || filterCategory || filterStatus || filterType || showArchived) && (
            <span className="w-2 h-2 rounded-full bg-primary inline-block" />
          )}
          <span className="text-on-surface-variant">{showFilters ? '▲' : '▼'}</span>
        </button>
      </div>

      {/* Filters — collapsible */}
      {showFilters && (
        <div className="card">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              type="text"
              placeholder={t('transactionsList.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field"
            />
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="select-field"
            >
              <option value="">{t('transactionsList.allCategories')}</option>
              <option value="uncategorized">Uncategorized</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.category_name}</option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="select-field"
            >
              <option value="">{t('transactionsList.allStatus')}</option>
              <option value="UNCATEGORIZED">Uncategorized</option>
              <option value="CATEGORIZED">Categorized</option>
              <option value="FLAGGED">Flagged</option>
            </select>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="select-field"
            >
              <option value="">{t('transactionsList.allTypes')}</option>
              <option value="DEBIT">{t('transactionsList.debit')}</option>
              <option value="CREDIT">{t('transactionsList.credit')}</option>
            </select>
          </div>
          <div className="flex items-center justify-between mt-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="w-4 h-4 accent-primary"
              />
              <span className="text-body-md text-on-surface-variant">{t('transactionsList.showArchived')}</span>
            </label>
            {(search || filterCategory || filterStatus || filterType || showArchived) && (
              <button
                onClick={() => { setSearch(''); setFilterCategory(''); setFilterStatus(''); setFilterType(''); setShowArchived(false); }}
                className="text-body-sm text-red-600 dark:text-red-400 hover:underline"
              >
                Clear all
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bulk actions */}
      {selected.size > 0 && (
        <div className="card bg-primary-container/20 flex items-center gap-4 flex-wrap">
          <p className="text-body-md font-semibold">{selected.size} {t('transactionsList.selected')}</p>
          <select
            value={bulkCategory}
            onChange={(e) => setBulkCategory(e.target.value)}
            className="select-field w-auto"
          >
            <option value="">{t('transactionsList.assignCategory')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.category_name}</option>
            ))}
          </select>
          <button
            onClick={handleBulkCategorize}
            disabled={!bulkCategory}
            className={`btn-primary text-sm ${!bulkCategory ? 'opacity-50 cursor-not-allowed' : ''}`}
          >
            {t('common.save')}
          </button>
          <button onClick={() => setSelected(new Set())} className="btn-secondary text-sm">
            {t('common.cancel')}
          </button>
          <button onClick={handleBulkDelete} className="btn-secondary text-sm ml-auto !text-red-600 dark:!text-red-400 !border-red-600 dark:!border-red-400 hover:!bg-red-50 dark:hover:!bg-red-500/10">
            {t('common.delete')}
          </button>
        </div>
      )}

      {/* Table */}
      <div className="card p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className="table-header w-10">
                  <input
                    type="checkbox"
                    checked={selected.size === transactions.length && transactions.length > 0}
                    onChange={selectAll}
                    className="w-4 h-4 accent-primary"
                  />
                </th>
                <th className="table-header cursor-pointer select-none" onClick={() => handleSort('transaction_date')}>
                  {t('common.date')} <SortArrow col="transaction_date" />
                </th>
                <th className="table-header cursor-pointer select-none" onClick={() => handleSort('merchant_name')}>
                  {t('transactionsList.merchant')} <SortArrow col="merchant_name" />
                </th>
                <th className="table-header">{t('transactionsList.type')}</th>
                <th className="table-header">{t('dashboard.category')}</th>
                <th className="table-header">{t('common.status')}</th>
                <th className="table-header text-right cursor-pointer select-none" onClick={() => handleSort('amount')}>
                  {t('common.amount')} <SortArrow col="amount" />
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="table-cell text-center py-12 text-on-surface-variant">
                    {t('common.loading')}
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="table-cell text-center py-12 text-on-surface-variant">
                    {t('staffDirectory.noStaffFound')}
                  </td>
                </tr>
              ) : (
                transactions
                  .filter((tx) => clearedStatementIds.has(tx.statement_id))
                  .map((tx, idx) => (
                  <tr
                    key={tx.id}
                    className={`cursor-pointer transition-colors ${tx.is_archived ? 'opacity-60' : ''}
                      ${selected.has(tx.id) ? 'bg-primary-container/10' : tx.is_archived ? 'bg-surface-container' : idx % 2 === 0 ? 'bg-surface-container-low/30' : 'hover:bg-surface-container-low'}
                      ${selected.has(tx.id) ? '' : 'hover:bg-surface-container-low'}`}
                    onClick={() => openEdit(tx)}
                    title={tx.is_archived ? `Archived on ${new Date(tx.archived_at).toLocaleDateString()}` : ''}
                  >
                    <td className="table-cell" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selected.has(tx.id)}
                        onChange={() => toggleSelect(tx.id)}
                        className="w-4 h-4 accent-primary"
                      />
                    </td>
                    <td className="table-cell whitespace-nowrap text-body-md">{tx.transaction_date}</td>
                    <td className="table-cell max-w-[240px] truncate text-body-md font-medium">
                      {tx.merchant_name}
                    </td>
                    <td className="table-cell">
                      <span className={`badge text-[11px] font-semibold ${tx.transaction_type === 'CREDIT' ? 'bg-primary-container text-on-primary-container' : 'bg-error-container text-on-error-container'}`}>
                        {tx.transaction_type}
                      </span>
                    </td>
                    <td className="table-cell">
                      {tx.category_name ? (
                        <span className="badge text-[11px]" style={{ background: tx.color_code || '#e2e2e2' }}>
                          {tx.category_name}
                        </span>
                      ) : (
                        <span className="text-on-surface-variant text-body-md">--</span>
                      )}
                    </td>
                    <td className="table-cell">
                      {tx.is_archived ? (
                        <span className="badge bg-secondary-container text-on-secondary-container text-[11px] font-semibold">🗂️ ARCHIVED</span>
                      ) : (
                        <StatusBadge status={tx.status} />
                      )}
                    </td>
                    <td className={`table-cell text-right font-bold whitespace-nowrap text-body-md ${
                      tx.transaction_type === 'CREDIT' ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'
                    }`}>
                      {formatRM(tx.amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination — always visible */}
      {pagination.total > 0 && (
        <div className="flex items-center justify-between border-2 border-outline rounded px-4 py-2 bg-surface">
          <p className="text-body-sm text-on-surface-variant">
            Page <span className="font-semibold text-on-surface">{pagination.page}</span> of{' '}
            <span className="font-semibold text-on-surface">{pagination.total_pages}</span>
            <span className="ml-2 opacity-60">({pagination.total} total)</span>
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchTransactions(1)}
              disabled={pagination.page <= 1}
              className={`btn-secondary text-sm px-3 ${pagination.page <= 1 ? 'opacity-40 cursor-not-allowed' : ''}`}
            >
              «
            </button>
            <button
              onClick={() => fetchTransactions(pagination.page - 1)}
              disabled={pagination.page <= 1}
              className={`btn-secondary text-sm ${pagination.page <= 1 ? 'opacity-40 cursor-not-allowed' : ''}`}
            >
              ← {t('common.back')}
            </button>
            <button
              onClick={() => fetchTransactions(pagination.page + 1)}
              disabled={pagination.page >= pagination.total_pages}
              className={`btn-secondary text-sm ${pagination.page >= pagination.total_pages ? 'opacity-40 cursor-not-allowed' : ''}`}
            >
              {t('transactionsList.next')} →
            </button>
            <button
              onClick={() => fetchTransactions(pagination.total_pages)}
              disabled={pagination.page >= pagination.total_pages}
              className={`btn-secondary text-sm px-3 ${pagination.page >= pagination.total_pages ? 'opacity-40 cursor-not-allowed' : ''}`}
            >
              »
            </button>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div
            className={`card relative w-full max-w-2xl mx-4 border-2 flex flex-col max-h-[88vh] ${editingTx.is_archived ? 'border-outline bg-surface-container-low' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Archived Banner */}
            {editingTx.is_archived && (
              <div className="bg-secondary-container text-on-secondary-container px-4 py-3 mb-4 flex items-center gap-2 font-semibold text-sm">
                <span>🗂️</span>
                <span>{t('common.archived')} ({t('transactionsList.archivedOn')} {new Date(editingTx.archived_at).toLocaleDateString()})</span>
              </div>
            )}

            {/* Close button */}
            <button
              onClick={() => setEditingTx(null)}
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center border-2 border-on-surface hover:bg-surface-container-high transition-colors text-on-surface text-lg font-bold"
            >
              ×
            </button>

            {/* Amount + date header */}
            <div className="flex items-start gap-4 mb-4">
              <div className={`text-headline-md font-mono font-bold ${editingTx.transaction_type === 'CREDIT' ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                {editingTx.transaction_type === 'CREDIT' ? '+' : '−'}{formatRM(editingTx.amount)}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-body-lg font-semibold text-on-surface truncate">{editingTx.merchant_name}</p>
                <p className="text-body-sm text-on-surface-variant">{editingTx.transaction_date}</p>
              </div>
            </div>

            {/* Description block — full bank text to help identify */}
            {editingTx.description && (
              <div className="bg-surface-container-low border border-outline rounded px-3 py-2 mb-4">
                <p className="text-[10px] font-semibold text-on-surface-variant uppercase tracking-wider mb-1">Bank Description</p>
                <p className="text-body-sm text-on-surface font-mono whitespace-pre-wrap break-all leading-relaxed">
                  {editingTx.description}
                </p>
              </div>
            )}

            {/* Category + notes */}
            {/* Scrollable content */}
            <div className="overflow-y-auto flex-1 space-y-3">
              <div>
                <label className="block text-label-bold text-on-surface-variant uppercase tracking-wider mb-1.5">
                  {t('dashboard.category')}
                </label>
                <CategoryPicker
                  categories={categories}
                  value={editCategory}
                  onChange={handleCategoryChange}
                />
              </div>

              {/* Staff payment details — only for staff/salary categories */}
              {(() => {
                const editCat = categories.find((c) => String(c.id) === String(editCategory));
                if (!editCat?.is_staff_related) return null;
                const types = [
                  { key: 'SALARY', label: t('transactionsList.typeSalary') },
                  { key: 'ADVANCE', label: t('transactionsList.typeAdvance') },
                  { key: 'BALANCE', label: t('transactionsList.typeBalance') },
                ];
                return (
                  <div className="bg-primary-container/10 border-2 border-primary/40 rounded p-3 space-y-3">
                    <div>
                      <label className="block text-label-bold text-on-surface-variant uppercase tracking-wider mb-1.5">
                        {t('transactionsList.paymentType')}
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {types.map(({ key, label }) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setEditPaymentType(key)}
                            className={`px-3 py-2 rounded border-2 text-body-sm font-semibold transition-all ${
                              editPaymentType === key
                                ? 'border-primary bg-primary-container text-on-primary-container'
                                : 'border-outline text-on-surface-variant hover:border-on-surface'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-label-bold text-on-surface-variant uppercase tracking-wider mb-1.5">
                        {t('transactionsList.staffName')}
                      </label>
                      <input
                        type="text"
                        value={editStaffName}
                        onChange={(e) => setEditStaffName(e.target.value)}
                        placeholder={t('transactionsList.staffNamePlaceholder')}
                        className="input-field"
                      />
                    </div>
                  </div>
                );
              })()}

              <div>
                <label className="block text-label-bold text-on-surface-variant uppercase tracking-wider mb-1.5">
                  {t('transactionsList.notes')}
                </label>
                <textarea
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  rows={2}
                  placeholder={t('transactionsList.addNotes')}
                  className="input-field resize-none"
                />
              </div>
            </div>

            {/* Sticky footer — always visible */}
            <div className="flex gap-3 pt-4 border-t-2 border-outline mt-4 flex-shrink-0">
              {editingTx.is_archived ? (
                <button
                  onClick={handleRestore}
                  disabled={saving}
                  className={`btn-secondary !text-green-600 dark:!text-green-400 !border-green-600 dark:!border-green-400 hover:!bg-green-50 dark:hover:!bg-green-500/10 px-4 ${saving ? 'opacity-50' : ''}`}
                  title={t('reconciliation.title')}
                >
                  ↻ {t('common.restore')}
                </button>
              ) : (
                <button
                  onClick={handleDelete}
                  disabled={saving}
                  className={`btn-secondary !text-red-500 dark:!text-red-400 !border-red-500 dark:!border-red-400 hover:!bg-red-50 dark:hover:!bg-red-500/10 px-4 ${saving ? 'opacity-50' : ''}`}
                  title="Archive Transaction"
                >
                  🗑️ {t('common.delete')}
                </button>
              )}
              <button
                onClick={saveEdit}
                disabled={saving}
                className={`btn-primary flex-1 ${saving ? 'opacity-50' : ''}`}
              >
                {saving ? `${t('common.loading')}` : t('common.save')}
              </button>
              <button
                onClick={saveAndNext}
                disabled={saving}
                className={`btn-secondary flex-1 ${saving ? 'opacity-50' : ''}`}
              >
                {t('common.save')} & Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Dialog */}
      <ConfirmDialog
        isOpen={isConfirmOpen}
        title={confirmData.title}
        message={confirmData.message}
        confirmText={confirmData.confirmText}
        isDanger={confirmData.isDanger}
        onConfirm={handleConfirm}
        onCancel={() => setIsConfirmOpen(false)}
        loading={saving}
      />
    </div>
  );
}

function DetailRow({ label, value }) {
  return (
    <div className="flex items-start justify-between border-b border-surface-container-high pb-2">
      <span className="text-body-md text-on-surface-variant flex-shrink-0 w-28">{label}</span>
      <span className="text-body-md font-medium text-on-surface text-right break-all">{value}</span>
    </div>
  );
}

function StatusBadge({ status }) {
  const styles = {
    CATEGORIZED: 'bg-primary-container text-on-primary-container',
    UNCATEGORIZED: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
    FLAGGED: 'bg-error-container text-on-error-container',
  };
  return (
    <span className={`badge text-[11px] ${styles[status] || 'bg-surface-container-high text-on-surface-variant'}`}>
      {status}
    </span>
  );
}

function CategoryPicker({ categories, value, onChange }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {categories.map((c) => {
        const isSelected = String(value) === String(c.id);
        const color = c.color_code || '#9E9E9E';
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onChange(String(c.id))}
            style={{
              borderColor: isSelected ? color : '#e0e0e0',
              backgroundColor: isSelected ? `${color}22` : undefined,
            }}
            className="text-left px-3 py-2 rounded border-2 transition-all hover:opacity-90"
          >
            <div className="flex items-center gap-1.5 mb-0.5">
              <span
                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                style={{ backgroundColor: color }}
              />
              <p className="text-body-sm font-semibold text-on-surface leading-tight">{c.category_name}</p>
            </div>
            {c.description && (
              <p className="text-body-xs text-on-surface-variant leading-snug pl-4">{c.description}</p>
            )}
          </button>
        );
      })}
    </div>
  );
}

function formatRM(amount) {
  return `RM ${Math.abs(amount || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
