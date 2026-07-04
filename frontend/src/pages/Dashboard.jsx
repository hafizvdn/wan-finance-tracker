import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import { useNavigate } from 'react-router-dom';
import { getDashboard } from '../services/api';
import { useAppContext } from '../App';
import { useTheme } from '../contexts/ThemeContext';

const CHART_COLORS = [
  '#FF6B6B', '#4ECDC4', '#FFE66D', '#95E1D3', '#F38181',
  '#AA96DA', '#FCBAD3', '#A8DADC', '#B8E0D2', '#D6E0F0',
  '#ECEFF1', '#C8E6C9',
];

export default function Dashboard() {
  const { t } = useTranslation();
  const { selectedMonth, selectedYear, refreshKey } = useAppContext();
  const { isDark } = useTheme();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    setLoading(true);
    getDashboard(selectedMonth, !selectedMonth ? selectedYear : undefined)
      .then((res) => {
        if (res.success) setData(res.data);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [selectedMonth, selectedYear, refreshKey]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-on-surface-variant text-body-lg">{t('common.loading')}</div>
      </div>
    );
  }

  if (!data || data.summary.total_transactions === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-6">
        <div className="text-center">
          <p className="text-headline-md font-headline text-on-surface mb-2">{t('dashboard.emptyTitle')}</p>
          <p className="text-body-lg text-on-surface-variant">
            {t('dashboard.emptyDesc')}
          </p>
        </div>
        <button onClick={() => navigate('/upload')} className="btn-primary">
          {t('uploadStatement.title')}
        </button>
      </div>
    );
  }

  const { summary, category_breakdown, recent_transactions } = data;
  const progressPct = summary.total_transactions > 0
    ? Math.round((summary.categorized / summary.total_transactions) * 100)
    : 0;

  const pieData = category_breakdown
    .filter((c) => c.total_amount > 0)
    .map((c, i) => ({
      name: c.category_name,
      value: c.total_amount,
      color: c.color_code || CHART_COLORS[i % CHART_COLORS.length],
    }));

  // Recharts renders SVG <text>/<line> that don't inherit CSS text color,
  // so axis/grid/stroke colors must be passed explicitly per theme.
  const axisColor = isDark ? '#c3caac' : '#434933';   // on-surface-variant
  const gridColor = isDark ? '#323536' : '#dadada';   // surface line
  const sliceStroke = isDark ? '#1d2021' : '#1a1c1c'; // gap = card bg

  return (
    <div className="space-y-6">
      {/* Summary cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-gutter">
        <SummaryCard
          label={t('dashboard.income')}
          value={formatRM(summary.total_income)}
          accent="bg-[#C8E6C9]"
        />
        <SummaryCard
          label={t('dashboard.expenses')}
          value={formatRM(summary.total_expenses)}
          accent="bg-[#FF6B6B]"
        />
        <SummaryCard
          label={t('dashboard.net')}
          value={formatRM(summary.net_profit)}
          accent={summary.net_profit >= 0 ? 'bg-primary-container' : 'bg-error-container'}
        />
        <SummaryCard
          label={t('nav.payroll')}
          value={formatRM(summary.staff_salary_total)}
          sub={`${summary.staff_count} ${t('dashboard.staff')}`}
          accent="bg-[#AA96DA]"
        />
      </div>

      {/* Progress bar */}
      <div className="card">
        <div className="flex items-center justify-between mb-3">
          <p className="text-headline-sm font-headline">{t('dashboard.categorizationProgress')}</p>
          <p className="text-body-md text-on-surface-variant">
            {summary.categorized} / {summary.total_transactions} {t('transactionsList.title').toLowerCase()}
          </p>
        </div>
        <div className="w-full h-4 bg-surface-container-high border border-on-surface overflow-hidden">
          <div
            className="h-full bg-primary transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between mt-2 text-label-bold text-on-surface-variant">
          <span>{progressPct}% {t('dashboard.complete')}</span>
          <span>
            {summary.uncategorized > 0 && (
              <button
                onClick={() => navigate('/transactions?status=UNCATEGORIZED')}
                className="text-primary underline decoration-2 underline-offset-2 hover:text-on-primary-container"
              >
                {summary.uncategorized} {t('dashboard.uncategorized')}
              </button>
            )}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter">
        {/* Pie chart */}
        <div className="card">
          <p className="text-headline-sm font-headline mb-4">{t('dashboard.spendingByCategory')}</p>
          {pieData.length > 0 ? (
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={110}
                    dataKey="value"
                    stroke={sliceStroke}
                    strokeWidth={2}
                  >
                    {pieData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => formatRM(value)}
                    contentStyle={{
                      background: '#ffffff',
                      border: '2px solid #1a1c1c',
                      boxShadow: '3px 3px 0px #1a1c1c',
                      fontFamily: '"Plus Jakarta Sans"',
                      fontSize: '13px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-on-surface-variant text-body-md py-12 text-center">{t('dashboard.noCategorizedExpenses')}</p>
          )}

          {/* Legend */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            {pieData.slice(0, 8).map((item, idx) => (
              <div key={idx} className="flex items-center gap-2 text-body-md">
                <span
                  className="w-3 h-3 border border-on-surface flex-shrink-0"
                  style={{ background: item.color }}
                />
                <span className="truncate">{item.name}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Category breakdown bar chart */}
        <div className="card">
          <p className="text-headline-sm font-headline mb-4">{t('dashboard.expenseBreakdown')}</p>
          {pieData.length > 0 ? (
            <div className="h-[380px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pieData} layout="vertical" margin={{ left: 20, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                  <XAxis
                    type="number"
                    tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`}
                    stroke={axisColor}
                    tick={{ fontSize: 11, fill: axisColor }}
                  />
                  <YAxis
                    dataKey="name"
                    type="category"
                    width={110}
                    stroke={axisColor}
                    tick={{ fontSize: 11, fontFamily: '"Plus Jakarta Sans"', fill: axisColor }}
                  />
                  <Tooltip
                    formatter={(value) => formatRM(value)}
                    contentStyle={{
                      background: '#ffffff',
                      border: '2px solid #1a1c1c',
                      boxShadow: '3px 3px 0px #1a1c1c',
                      fontFamily: '"Plus Jakarta Sans"',
                      fontSize: '13px',
                    }}
                  />
                  <Bar dataKey="value" stroke={sliceStroke} strokeWidth={1}>
                    {pieData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-on-surface-variant text-body-md py-12 text-center">{t('dashboard.noData')}</p>
          )}
        </div>
      </div>

      {/* Recent transactions */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <p className="text-headline-sm font-headline">{t('dashboard.recentTransactions')}</p>
          <button
            onClick={() => navigate('/transactions')}
            className="text-body-md text-primary font-semibold hover:underline"
          >
            {t('dashboard.viewAll')}
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className="table-header">{t('common.date')}</th>
                <th className="table-header">{t('dashboard.merchant')}</th>
                <th className="table-header">{t('dashboard.type')}</th>
                <th className="table-header">{t('dashboard.category')}</th>
                <th className="table-header text-right">{t('common.amount')}</th>
              </tr>
            </thead>
            <tbody>
              {recent_transactions.map((tx) => (
                <tr key={tx.id} className="hover:bg-surface-container-low transition-colors">
                  <td className="table-cell whitespace-nowrap">{tx.transaction_date}</td>
                  <td className="table-cell max-w-[200px] truncate">{tx.merchant_name}</td>
                  <td className="table-cell">
                    <span className={`badge ${tx.transaction_type === 'CREDIT' ? 'bg-primary-container text-on-primary-container' : 'bg-error-container text-on-error-container'}`}>
                      {tx.transaction_type}
                    </span>
                  </td>
                  <td className="table-cell">
                    {tx.category_name ? (
                      <span className="badge" style={{ background: tx.color_code || '#e2e2e2' }}>
                        {tx.category_name}
                      </span>
                    ) : (
                      <span className="badge bg-surface-container-high text-on-surface-variant">--</span>
                    )}
                  </td>
                  <td className="table-cell text-right font-semibold whitespace-nowrap">
                    {formatRM(tx.amount)}
                  </td>
                </tr>
              ))}
              {recent_transactions.length === 0 && (
                <tr>
                  <td colSpan={5} className="table-cell text-center text-on-surface-variant py-8">
                    {t('dashboard.noTransactionsFound')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function SummaryCard({ label, value, sub, accent }) {
  return (
    <div className="card flex flex-col gap-2">
      <div className={`w-full h-1.5 ${accent} -mt-card -mx-card mb-2`} style={{ width: 'calc(100% + 48px)' }} />
      <p className="text-label-upper uppercase tracking-widest text-on-surface-variant">{label}</p>
      <p className="text-headline-md font-headline text-on-surface">{value}</p>
      {sub && <p className="text-body-md text-on-surface-variant">{sub}</p>}
    </div>
  );
}

function formatRM(amount) {
  return `RM ${Math.abs(amount || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
