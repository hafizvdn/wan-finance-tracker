import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { getDashboard, generatePDFReport, generateExcelReport } from '../services/api';
import { useAppContext } from '../App';
import api from '../services/api';
import PeriodFilter from '../components/PeriodFilter';
import StatementFilter from '../components/StatementFilter';

export default function Reports() {
  const { t } = useTranslation();
  const { selectedMonth, selectedYear, selectedStatement, refreshKey } = useAppContext();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState('');

  useEffect(() => {
    setLoading(true);
    getDashboard(selectedMonth, !selectedMonth ? selectedYear : undefined, selectedStatement || undefined)
      .then((res) => {
        if (res.success) setData(res.data);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [selectedMonth, selectedYear, selectedStatement, refreshKey]);

  async function handleGeneratePDF() {
    setGenerating('pdf');
    try {
      const res = await api.post('/reports/pdf',
        { month_year: selectedMonth || undefined, year: selectedYear || undefined, statement_id: selectedStatement || undefined },
        { responseType: 'blob' }
      );
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `WAN_Report_${selectedMonth || selectedYear || 'all'}.pdf`;
      document.body.appendChild(a); a.click(); a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
    } finally {
      setGenerating('');
    }
  }

  async function handleGenerateExcel() {
    setGenerating('excel');
    try {
      const res = await api.post('/reports/excel',
        { month_year: selectedMonth || undefined, year: selectedYear || undefined, statement_id: selectedStatement || undefined },
        { responseType: 'blob' }
      );
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `WAN_Report_${selectedMonth || selectedYear || 'all'}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
    } finally {
      setGenerating('');
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-on-surface-variant text-body-lg">{t('common.loading')}</p>
      </div>
    );
  }

  if (!data || data.summary.total_transactions === 0) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-headline-md font-headline">{t('reports.title')}</h2>
          <div className="flex items-center gap-3 flex-wrap">
            <PeriodFilter label={`${t('common.month')}:`} />
            <StatementFilter label={`${t('transactionsList.file')}:`} />
          </div>
        </div>
        <div className="flex items-center justify-center h-64 flex-col gap-2">
          <p className="text-on-surface-variant text-body-lg">Tiada data untuk tempoh ini.</p>
          <p className="text-body-sm text-on-surface-variant">Pilih bulan atau tahun yang berbeza.</p>
        </div>
      </div>
    );
  }

  const { summary, category_breakdown } = data;
  const period = selectedMonth
    ? formatMonthLabel(selectedMonth)
    : selectedYear
    ? `Tahun ${selectedYear}`
    : 'Semua Masa';

  // Separate by is_staff_related flag (not by hardcoded name)
  const staffCategories   = category_breakdown.filter((c) =>  c.is_staff_related);
  const expenseCategories = category_breakdown.filter((c) => !c.is_staff_related);
  const incomeCategories  = [];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-headline-md font-headline">{t('reports.title')}</h2>
          <p className="text-body-lg text-on-surface-variant mt-1">
            {t('reports.period')}: {period}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <PeriodFilter label={`${t('common.month')}:`} />
          <StatementFilter label={`${t('transactionsList.file')}:`} />
        </div>
      </div>

      {/* Summary */}
      <div className="card">
        <p className="text-headline-sm font-headline mb-4">{t('reports.financialSummary')}</p>
        <div className="space-y-3">
          <SummaryRow label={t('reports.totalIncome')} value={formatRM(summary.total_income)} />
          <SummaryRow label={t('reports.totalExpenses')} value={formatRM(summary.total_expenses)} />
          <div className="border-t-2 border-on-surface pt-3">
            <SummaryRow
              label={t('reports.netPosition')}
              value={formatRM(summary.net_profit)}
              bold
            />
          </div>
          <SummaryRow label={t('reports.totalTransactions')} value={String(summary.total_transactions)} />
          <SummaryRow label={t('reports.categorized')} value={`${summary.categorized} / ${summary.total_transactions}`} />
        </div>
      </div>

      {/* Expense breakdown */}
      <div className="card">
        <p className="text-headline-sm font-headline mb-4">{t('reports.expenseBreakdown')}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className="table-header">{t('reports.category')}</th>
                <th className="table-header text-center">{t('reports.count')}</th>
                <th className="table-header text-right">{t('common.amount')} (RM)</th>
              </tr>
            </thead>
            <tbody>
              {expenseCategories.map((cat) => (
                <tr key={cat.id} className="hover:bg-surface-container-low">
                  <td className="table-cell">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 border border-on-surface flex-shrink-0"
                        style={{ background: cat.color_code }}
                      />
                      {cat.category_name}
                    </div>
                  </td>
                  <td className="table-cell text-center">{cat.count}</td>
                  <td className="table-cell text-right font-semibold">{formatRM(cat.total_amount)}</td>
                </tr>
              ))}
              {expenseCategories.length === 0 && (
                <tr>
                  <td colSpan={3} className="table-cell text-center text-on-surface-variant py-6">
                    {t('reports.noCategorizedExpenses')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Staff payroll */}
      {staffCategories.length > 0 && (
        <div className="card">
          <p className="text-headline-sm font-headline mb-4">{t('reports.staffPayroll')}</p>
          <div className="space-y-3">
            <SummaryRow label={t('reports.staffPayments')} value={formatRM(summary.staff_salary_total)} />
            <SummaryRow label={t('reports.staffCount')} value={String(summary.staff_count)} />
            {summary.staff_count > 0 && (
              <SummaryRow
                label={t('reports.averagePerStaff')}
                value={formatRM(summary.staff_salary_total / summary.staff_count)}
              />
            )}
          </div>
        </div>
      )}

      {/* Income */}
      {incomeCategories.length > 0 && (
        <div className="card">
          <p className="text-headline-sm font-headline mb-4">{t('reports.incomeSummary')}</p>
          {incomeCategories.map((cat) => (
            <SummaryRow key={cat.id} label={`${cat.category_name} (${cat.count} transactions)`} value={formatRM(cat.total_amount)} />
          ))}
        </div>
      )}

      {/* Reconciliation note */}
      <div className="card bg-surface-container-low">
        <p className="text-label-bold uppercase tracking-wider text-on-surface-variant mb-2">
          {t('reports.reconciliationCheck')}
        </p>
        <p className="text-body-md text-on-surface">
          {summary.uncategorized === 0
            ? t('reports.allCategorized')
            : `${summary.uncategorized} ${t('reports.stillUncategorized')}`
          }
        </p>
      </div>

      {/* Generate buttons */}
      <div className="flex gap-4 flex-wrap">
        <button
          onClick={handleGeneratePDF}
          disabled={generating !== ''}
          className={`btn-primary ${generating ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          {generating === 'pdf' ? t('reports.generatingPDF') : t('reports.downloadPDF')}
        </button>
        <button
          onClick={handleGenerateExcel}
          disabled={generating !== ''}
          className={`btn-secondary ${generating ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          {generating === 'excel' ? t('reports.generatingExcel') : t('reports.downloadExcel')}
        </button>
      </div>
    </div>
  );
}

function SummaryRow({ label, value, bold }) {
  return (
    <div className="flex items-center justify-between">
      <span className={`text-body-lg ${bold ? 'font-bold text-on-surface' : 'text-on-surface-variant'}`}>
        {label}
      </span>
      <span className={`text-body-lg ${bold ? 'font-bold text-on-surface' : 'font-semibold text-on-surface'}`}>
        {value}
      </span>
    </div>
  );
}

function formatMonthLabel(my) {
  if (!my) return 'All Time';
  const [y, m] = my.split('-');
  const months = ['', 'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  return `${months[parseInt(m)]} ${y}`;
}

function formatRM(amount) {
  return `RM ${Math.abs(amount || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
