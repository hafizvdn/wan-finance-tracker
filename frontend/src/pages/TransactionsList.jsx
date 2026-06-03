import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { getTransactions, updateTransaction, getCategories, bulkCategorize, deleteTransaction, bulkDeleteTransactions, restoreTransaction } from '../services/api';
import { useAppContext } from '../App';
import ConfirmDialog from '../components/ConfirmDialog';

export default function TransactionsList() {
  const { t } = useTranslation();
  const { selectedMonth, selectedStatement, refreshKey, triggerRefresh } = useAppContext();
  const [searchParams] = useSearchParams();

  const [transactions, setTransactions] = useState([]);
  const [categories, setCats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState({ page: 1, total: 0, total_pages: 0, limit: 50 });

  // Filters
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
  const [saving, setSaving] = useState(false);

  // Bulk
  const [selected, setSelected] = useState(new Set());
  const [bulkCategory, setBulkCategory] = useState('');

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
        limit: 50,
        sort_by: sortBy,
        sort_order: sortOrder,
      };
      // If statement is selected, it auto-updates the month in context
      // So we always use selectedMonth (which is either user-selected or auto-updated by statement)
      if (selectedMonth) {
        params.month_year = selectedMonth;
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
  }, [selectedMonth, selectedStatement, search, filterCategory, filterStatus, filterType, showArchived, sortBy, sortOrder]);

  useEffect(() => {
    getCategories().then((res) => {
      if (res.success) setCats(res.data);
    });
  }, []);

  useEffect(() => {
    fetchTransactions(1);
  }, [fetchTransactions, refreshKey]);

  function openEdit(tx) {
    setEditingTx(tx);
    setEditCategory(tx.category_id || '');
    setEditNotes(tx.notes || '');
  }

  async function saveEdit() {
    if (!editingTx) return;
    setSaving(true);
    try {
      const res = await updateTransaction(editingTx.id, {
        category_id: editCategory || null,
        notes: editNotes,
      });
      if (res.success) {
        setTransactions((prev) =>
          prev.map((t) => (t.id === editingTx.id ? { ...t, ...res.data } : t))
        );
        setEditingTx(null);
        triggerRefresh();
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
      });
      if (res.success) {
        setTransactions((prev) =>
          prev.map((t) => (t.id === editingTx.id ? { ...t, ...res.data } : t))
        );

        // Find next uncategorized
        const currentIdx = transactions.findIndex((t) => t.id === editingTx.id);
        const next = transactions.slice(currentIdx + 1).find((t) => t.status === 'UNCATEGORIZED');
        if (next) {
          openEdit(next);
        } else {
          setEditingTx(null);
        }
        triggerRefresh();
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
      triggerRefresh();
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
      triggerRefresh();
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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-headline-md font-headline">{t('nav.payroll')}</h2>
        <p className="text-body-md text-on-surface-variant">
          {pagination.total} {t('common.total')}
        </p>
      </div>

      {/* Filters */}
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
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="w-4 h-4 accent-primary"
          />
          <span className="text-body-md text-on-surface-variant">{t('transactionsList.showArchived')}</span>
        </label>
      </div>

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
          <button onClick={handleBulkDelete} className="btn-secondary text-sm ml-auto !text-red-600 !border-red-600 hover:!bg-red-50">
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
                transactions.map((tx, idx) => (
                  <tr
                    key={tx.id}
                    className={`cursor-pointer transition-colors ${tx.is_archived ? 'opacity-60' : ''}
                      ${selected.has(tx.id) ? 'bg-primary-container/10' : tx.is_archived ? 'bg-gray-100' : idx % 2 === 0 ? 'bg-surface-container-low/30' : 'hover:bg-surface-container-low'}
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
                      <span className={`badge text-[11px] font-semibold ${tx.transaction_type === 'CREDIT' ? 'bg-[#C8E6C9] text-[#2E7D32]' : 'bg-[#ffdad6] text-[#C62828]'}`}>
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
                        <span className="badge bg-gray-300 text-gray-700 text-[11px] font-semibold">🗂️ ARCHIVED</span>
                      ) : (
                        <StatusBadge status={tx.status} />
                      )}
                    </td>
                    <td className={`table-cell text-right font-bold whitespace-nowrap text-body-md ${
                      tx.transaction_type === 'CREDIT' ? 'text-[#2E7D32]' : 'text-[#C62828]'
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

      {/* Pagination */}
      {pagination.total_pages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-body-md text-on-surface-variant">
            Page {pagination.page} of {pagination.total_pages}
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => fetchTransactions(pagination.page - 1)}
              disabled={pagination.page <= 1}
              className={`btn-secondary text-sm ${pagination.page <= 1 ? 'opacity-40 cursor-not-allowed' : ''}`}
            >
              {t('common.back')}
            </button>
            <button
              onClick={() => fetchTransactions(pagination.page + 1)}
              disabled={pagination.page >= pagination.total_pages}
              className={`btn-secondary text-sm ${pagination.page >= pagination.total_pages ? 'opacity-40 cursor-not-allowed' : ''}`}
            >
              {t('transactionsList.next')}
            </button>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40">
          <div
            className={`card w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto border-2 ${editingTx.is_archived ? 'border-gray-400 bg-gray-50' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Archived Banner */}
            {editingTx.is_archived && (
              <div className="bg-gray-300 text-gray-700 px-4 py-3 mb-4 flex items-center gap-2 font-semibold text-sm">
                <span>🗂️</span>
                <span>{t('common.archived')} ({t('transactionsList.archivedOn')} {new Date(editingTx.archived_at).toLocaleDateString()})</span>
              </div>
            )}

            <div className="flex items-center justify-between mb-4">
              <p className="text-headline-sm font-headline">{t('transactionsList.transactionDetails')}</p>
              <button
                onClick={() => setEditingTx(null)}
                className="w-8 h-8 flex items-center justify-center border-2 border-on-surface
                  hover:bg-surface-container-high transition-colors text-on-surface text-lg font-bold"
              >
                x
              </button>
            </div>

            <div className="space-y-3 mb-6">
              <DetailRow label={t('common.date')} value={editingTx.transaction_date} />
              <DetailRow label={t('transactionsList.merchant')} value={editingTx.merchant_name} />
              <DetailRow label={t('common.amount')} value={formatRM(editingTx.amount)} />
              <DetailRow label={t('transactionsList.type')} value={editingTx.transaction_type} />
              {editingTx.reference_no && (
                <DetailRow label={t('transactionsList.reference')} value={editingTx.reference_no} />
              )}
              {editingTx.balance_after != null && (
                <DetailRow label={t('transactionsList.balanceAfter')} value={formatRM(editingTx.balance_after)} />
              )}
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-label-bold text-on-surface-variant uppercase tracking-wider mb-1.5">
                  {t('dashboard.category')}
                </label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="select-field"
                >
                  <option value="">{t('transactionsList.selectCategory')}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.category_name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-label-bold text-on-surface-variant uppercase tracking-wider mb-1.5">
                  {t('transactionsList.notes')}
                </label>
                <textarea
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  rows={3}
                  placeholder={t('transactionsList.addNotes')}
                  className="input-field resize-none"
                />
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              {editingTx.is_archived ? (
                <button
                  onClick={handleRestore}
                  disabled={saving}
                  className={`btn-secondary !text-green-600 !border-green-600 hover:!bg-green-50 px-4 ${saving ? 'opacity-50' : ''}`}
                  title={t('reconciliation.title')}
                >
                  ↻ {t('common.restore')}
                </button>
              ) : (
                <button
                  onClick={handleDelete}
                  disabled={saving}
                  className={`btn-secondary !text-red-500 !border-red-500 hover:!bg-red-50 px-4 ${saving ? 'opacity-50' : ''}`}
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
    CATEGORIZED: 'bg-[#C8E6C9] text-[#1b5e20]',
    UNCATEGORIZED: 'bg-[#fff3e0] text-[#e65100]',
    FLAGGED: 'bg-[#ffdad6] text-[#93000a]',
  };
  return (
    <span className={`badge text-[11px] ${styles[status] || 'bg-surface-container-high'}`}>
      {status}
    </span>
  );
}

function formatRM(amount) {
  return `RM ${Math.abs(amount || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
