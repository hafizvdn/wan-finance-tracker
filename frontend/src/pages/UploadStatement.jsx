import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { uploadStatement, statementsAPI, reconciliationAPI } from '../services/api';
import ConfirmDialog from '../components/ConfirmDialog';
import { useAppContext } from '../App';

export default function UploadStatement() {
  const { t } = useTranslation();
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [bankType, setBankType] = useState('PUBLIC_BANK');
  const [recentStatements, setRecentStatements] = useState([]);
  const [reconStatus, setReconStatus] = useState(new Map()); // id → is_reconciled
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const [forceUpload, setForceUpload] = useState(false);
  const [reparsingId, setReparsingId] = useState(null);
  const [reparseResult, setReparseResult] = useState(null);
  const [confirmReparse, setConfirmReparse] = useState(null);
  const fileRef = useRef();
  const navigate = useNavigate();
  const { triggerRefresh } = useAppContext();

  useEffect(() => {
    fetchRecentStatements();
  }, []);

  async function fetchRecentStatements() {
    try {
      const [stmtRes, reconRes] = await Promise.all([
        statementsAPI.getAll(),
        reconciliationAPI.getStatusAll(),
      ]);

      if (stmtRes.data?.data) {
        const all = stmtRes.data.data;
        // Sort: failed first, then by month_year newest first
        const statusMap = new Map();
        if (reconRes.data?.success) {
          for (const s of reconRes.data.data) statusMap.set(s.id, s.is_reconciled);
        }
        const sorted = [...all].sort((a, b) => {
          const aOk = statusMap.get(a.id) ?? true;
          const bOk = statusMap.get(b.id) ?? true;
          if (aOk !== bOk) return aOk ? 1 : -1;
          return b.month_year.localeCompare(a.month_year);
        });
        setRecentStatements(sorted);
        setReconStatus(statusMap);
      }
    } catch (err) {
      console.error('Failed to fetch statements:', err);
    }
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped && dropped.type === 'application/pdf') {
      setFile(dropped);
      setError('');
    } else {
      setError('Only PDF files are accepted.');
    }
  }

  function handleFileSelect(e) {
    const selected = e.target.files[0];
    if (selected) {
      setFile(selected);
      setError('');
    }
  }

  async function handleUpload() {
    if (!file) return;
    setUploading(true);
    setError('');
    setResult(null);
    setDuplicateWarning(null);

    try {
      const queryParam = forceUpload ? '?force=true' : '';
      const res = await uploadStatement(file, bankType, queryParam);
      if (res.success) {
        setResult(res.data);
        setForceUpload(false);
        fetchRecentStatements();
        triggerRefresh();
      } else {
        // Handle duplicate warnings
        if (res.warning) {
          setDuplicateWarning(res);
        } else {
          setError(res.error || 'Upload failed.');
        }
      }
    } catch (err) {
      const errorData = err.response?.data;

      // Handle exact file duplicate (block, no option to force)
      if (errorData?.duplicate && !errorData?.warning) {
        setError(errorData.error || 'This file has already been uploaded.');
      }
      // Handle month duplicate (show warning modal)
      else if (errorData?.duplicate && errorData?.warning) {
        setDuplicateWarning(errorData);
      } else {
        setError(errorData?.error || err.message || 'Upload failed.');
      }
    } finally {
      setUploading(false);
    }
  }

  function reset() {
    setFile(null);
    setResult(null);
    setError('');
    setDuplicateWarning(null);
    setForceUpload(false);
  }

  function confirmForceUpload() {
    setForceUpload(true);
    setDuplicateWarning(null);
    handleUpload();
  }

  async function handleReparse(stmt) {
    setReparsingId(stmt.id);
    setReparseResult(null);
    try {
      const res = await statementsAPI.reparse(stmt.id);
      if (res.data?.success) {
        setReparseResult({ stmt, ...res.data.data });
        fetchRecentStatements();
        triggerRefresh();
      }
    } catch (err) {
      setReparseResult({ stmt, error: err.response?.data?.error || 'Re-parse failed.' });
    } finally {
      setReparsingId(null);
      setConfirmReparse(null);
    }
  }

  if (result) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="card">
          <div className="w-full h-1.5 bg-primary-container -mt-card -mx-card mb-4" style={{ width: 'calc(100% + 48px)' }} />
          <p className="text-headline-md font-headline mb-4">{t('common.success')}</p>

          <div className="space-y-3 text-body-lg">
            <Row label={t('uploadStatement.file')} value={result.file_name} />
            <Row label={t('common.month')} value={result.month_year} />
            <Row label={t('uploadStatement.totalImported')} value={String(result.imported)} />
            <Row label={t('uploadStatement.autoCategorized')} value={String(result.auto_categorized)} />
            <Row label={t('uploadStatement.needsReview')} value={String(result.uncategorized)} />
            {result.parse_warnings > 0 && (
              <Row label={t('uploadStatement.parseWarnings')} value={String(result.parse_warnings)} />
            )}
            {result.parse_rejected > 0 && (
              <Row label={t('uploadStatement.parseRejected')} value={String(result.parse_rejected)} />
            )}
            {result.opening_balance != null && (
              <Row label={t('uploadStatement.openingBalance')} value={formatRM(result.opening_balance)} />
            )}
            {result.closing_balance != null && (
              <Row label={t('uploadStatement.closingBalance')} value={formatRM(result.closing_balance)} />
            )}
          </div>

          <div className="flex gap-3 mt-6">
            <button onClick={() => navigate('/transactions')} className="btn-primary">
              {t('transactionsList.title')}
            </button>
            <button onClick={reset} className="btn-secondary">
              {t('common.cancel')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // 🛡️ DUPLICATE WARNING MODAL
  // ═══════════════════════════════════════════════════════════════
  if (duplicateWarning) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-surface-container rounded-lg border-2 border-outline p-6 max-w-md">
            <p className="text-headline-sm font-headline text-on-surface mb-4">
              {t('uploadStatement.duplicateWarning')}
            </p>
            <p className="text-body-md text-on-surface mb-6">
              {t('uploadStatement.existingMonth')} <strong>{duplicateWarning.existing_month || 'this month'}</strong> {t('uploadStatement.statement')} {t('uploadStatement.alreadyExists')}.
            </p>
            <p className="text-body-sm text-on-surface-variant mb-6">
              {t('uploadStatement.uploadAgainWarning')}
            </p>
            <div className="flex gap-3">
              <button
                onClick={confirmForceUpload}
                disabled={uploading}
                className="btn-primary flex-1"
              >
                {uploading ? t('uploadStatement.processing') : t('uploadStatement.forceUpload')}
              </button>
              <button onClick={reset} className="btn-secondary flex-1">
                {t('common.cancel')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Filtered list: ALL failed + up to 5 most recent OK
  const failedStmts = recentStatements.filter((s) => !(reconStatus.get(s.id) ?? true));
  const okStmts     = recentStatements.filter((s) =>  (reconStatus.get(s.id) ?? true)).slice(0, 5);
  const displayStmts = [...failedStmts, ...okStmts];

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h2 className="text-headline-md font-headline">{t('uploadStatement.title')}</h2>
        <p className="text-body-lg text-on-surface-variant mt-1">
          {t('common.import')} to import transactions.
        </p>
      </div>

      {/* Bank Selector */}
      <div className="card">
        <label className="block text-body-lg font-semibold text-on-surface mb-2">
          {t('uploadStatement.whichBank')}
        </label>
        <select
          value={bankType}
          onChange={(e) => setBankType(e.target.value)}
          className="w-full px-4 py-2 border-2 border-outline rounded bg-surface text-on-surface text-body-md focus:border-primary focus:outline-none"
        >
          <option value="PUBLIC_BANK">{t('uploadStatement.publicBank')}</option>
          <option value="BANK_MUAMALAT">{t('uploadStatement.bankMuamalat')}</option>
        </select>
      </div>

      {/* Drop Zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileRef.current?.click()}
        className={`card cursor-pointer transition-all duration-100
          ${dragging
            ? 'border-primary bg-primary-container/10 shadow-brutal-lg translate-x-[-3px] translate-y-[-3px]'
            : 'hover:shadow-brutal-lg hover:translate-x-[-2px] hover:translate-y-[-2px]'
          }`}
      >
        <input ref={fileRef} type="file" accept="application/pdf" onChange={handleFileSelect} className="hidden" />
        <div className="flex flex-col items-center justify-center py-12 gap-4">
          <div className="w-16 h-16 bg-surface-container-high border-2 border-on-surface flex items-center justify-center">
            <svg className="w-8 h-8 text-on-surface-variant" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
          </div>
          {file ? (
            <div className="text-center">
              <p className="text-body-lg font-semibold text-on-surface">{file.name}</p>
              <p className="text-body-md text-on-surface-variant mt-1">{(file.size / 1024).toFixed(1)} KB</p>
            </div>
          ) : (
            <div className="text-center">
              <p className="text-body-lg font-semibold text-on-surface">{t('uploadStatement.dropPDFHere')}</p>
              <p className="text-body-md text-on-surface-variant mt-1">
                {bankType === 'BANK_MUAMALAT' ? t('uploadStatement.bankMuamalatFormat') : t('uploadStatement.publicBankFormat')}
              </p>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="bg-error-container border-2 border-error p-4 text-on-error-container text-body-md">{error}</div>
      )}

      <div className="flex gap-3">
        <button onClick={handleUpload} disabled={!file || uploading} className={`btn-primary ${(!file || uploading) ? 'opacity-50 cursor-not-allowed' : ''}`}>
          {uploading ? t('uploadStatement.processing') : t('uploadStatement.importProcess')}
        </button>
        {file && <button onClick={reset} className="btn-secondary">{t('uploadStatement.clear')}</button>}
      </div>

      {uploading && (
        <div className="card">
          <p className="text-body-lg text-on-surface-variant">{t('uploadStatement.parsingPDF')}</p>
          <div className="mt-3 w-full h-2 bg-surface-container-high overflow-hidden">
            <div className="h-full bg-primary animate-pulse w-2/3" />
          </div>
        </div>
      )}

      {/* ── Statements list ── */}
      {displayStmts.length > 0 && (
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <p className="text-headline-sm font-headline">{t('uploadStatement.recentlyUploaded')}</p>
            {recentStatements.filter(s => !(reconStatus.get(s.id) ?? true)).length > 0 && (
              <span className="text-body-sm text-red-600 dark:text-red-400 font-semibold">
                {recentStatements.filter(s => !(reconStatus.get(s.id) ?? true)).length} statement(s) need attention
              </span>
            )}
          </div>

          {/* Re-parse result banner */}
          {reparseResult && (
            <div className={`mb-4 px-4 py-3 rounded border-2 ${reparseResult.error ? 'bg-red-50 dark:bg-red-500/10 border-red-400 dark:border-red-700' : 'bg-green-50 dark:bg-green-500/10 border-green-400 dark:border-green-700'}`}>
              {reparseResult.error ? (
                <p className="text-body-sm text-red-700 dark:text-red-300 font-semibold">❌ {reparseResult.error}</p>
              ) : (
                <div>
                  <p className="text-body-sm font-semibold text-green-800 dark:text-green-300">
                    ✅ Re-parse complete — {reparseResult.stmt.month_year} ({reparseResult.stmt.bank_name})
                  </p>
                  <p className="text-body-sm text-green-700 dark:text-green-400 mt-0.5">
                    {reparseResult.updated} corrected · {reparseResult.inserted} new · {reparseResult.unchanged} unchanged
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="overflow-x-auto border-2 border-on-surface">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-surface-container">
                  <th className="px-4 py-2 text-body-sm font-semibold">Status</th>
                  <th className="px-4 py-2 text-body-sm font-semibold">{t('common.month')}</th>
                  <th className="px-4 py-2 text-body-sm font-semibold">{t('uploadStatement.bank')}</th>
                  <th className="px-4 py-2 text-body-sm font-semibold">{t('uploadStatement.transactions')}</th>
                  <th className="px-4 py-2 text-body-sm font-semibold">{t('common.date')}</th>
                  <th className="px-4 py-2 text-body-sm font-semibold"></th>
                </tr>
              </thead>
              <tbody>
                {displayStmts.map((stmt) => {
                  const isReconciled = reconStatus.get(stmt.id) ?? true;
                  return (
                    <tr
                      key={stmt.id}
                      className={`border-t border-on-surface ${isReconciled ? 'hover:bg-surface-container-low' : 'bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20'}`}
                    >
                      <td className="px-4 py-2">
                        {isReconciled ? (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-primary-container text-on-primary-container border border-primary">
                            ✅ OK
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-error-container text-on-error-container border border-error">
                            ❌ Failed
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-body-sm font-semibold">{stmt.month_year}</td>
                      <td className="px-4 py-2 text-body-sm">{stmt.bank_name}</td>
                      <td className="px-4 py-2 text-body-sm">{stmt.transaction_count || 0}</td>
                      <td className="px-4 py-2 text-body-sm text-on-surface-variant">
                        {new Date(stmt.upload_date).toLocaleDateString('en-MY')}
                      </td>
                      <td className="px-4 py-2">
                        <button
                          onClick={() => setConfirmReparse(stmt)}
                          disabled={reparsingId === stmt.id}
                          className={`text-body-xs px-3 py-1 border-2 rounded transition-colors disabled:opacity-50
                            ${!isReconciled
                              ? 'border-red-500 dark:border-red-400 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/10'
                              : 'border-primary text-primary hover:bg-primary-container hover:text-on-primary-container'
                            }`}
                        >
                          {reparsingId === stmt.id ? 'Re-parsing…' : '↺ Re-parse'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={!!confirmReparse}
        title="Re-parse Statement"
        message={`Re-run the parser on "${confirmReparse?.month_year} — ${confirmReparse?.bank_name}"?\n\nThis will:\n• Correct any wrong DEBIT/CREDIT types\n• Add any missed transactions\n• Update merchant names\n\nYour categories and notes are preserved.`}
        confirmText="Re-parse"
        isDanger={false}
        onConfirm={() => handleReparse(confirmReparse)}
        onCancel={() => setConfirmReparse(null)}
        loading={reparsingId !== null}
      />

    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex items-center justify-between border-b border-surface-container-high pb-2">
      <span className="text-on-surface-variant">{label}</span>
      <span className="font-semibold text-on-surface">{value}</span>
    </div>
  );
}

function formatRM(amount) {
  return `RM ${Math.abs(amount || 0).toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}