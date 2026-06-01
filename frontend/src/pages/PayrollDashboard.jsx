import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import { getPayrollDashboard, generatePayroll, getPayrollConfig } from '../services/api';
import { formatCurrency, formatNumber } from '../utils/currency';

const fmt = (v) => formatNumber(v);

const PIE_COLORS = ['#4ECDC4', '#FF6B6B', '#FFA726', '#FFE66D'];

export default function PayrollDashboard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [generating, setGenerating] = useState(false);
  const [genResult, setGenResult] = useState(null);
  const [showGenModal, setShowGenModal] = useState(false);
  const [workingDays, setWorkingDays] = useState(26);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getPayrollDashboard(month);
      if (res.success) setData(res.data);
      // Fetch config for this month
      const cfgRes = await getPayrollConfig(month);
      if (cfgRes.success && cfgRes.data) {
        setWorkingDays(cfgRes.data.working_days || 26);
      }
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [month]);

  useEffect(() => { fetchDashboard(); }, [fetchDashboard]);

  async function handleGenerate() {
    setGenerating(true);
    setGenResult(null);
    try {
      const res = await generatePayroll({ month_year: month, working_days: workingDays });
      if (res.success) { setGenResult(res); fetchDashboard(); }
    } catch (err) {
      setGenResult({ success: false, error: err.response?.data?.error || err.message });
    }
    finally { setGenerating(false); }
  }

  if (loading) return <div className="flex items-center justify-center h-48"><p className="text-on-surface-variant text-body-lg">{t('common.loading')}</p></div>;

  const breakdownData = data ? [
    { name: t('payrollDashboard.overtime'), value: data.breakdown.overtime_total },
    { name: t('payrollDashboard.absences'), value: data.breakdown.absence_total },
    { name: t('payrollDashboard.advances'), value: data.breakdown.advances_total },
    { name: t('payrollDashboard.halfDays'), value: data.breakdown.half_days_total },
  ].filter(d => d.value > 0) : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-headline-md font-headline">{t('payrollDashboard.title')}</h2>
          <p className="text-body-md text-on-surface-variant">{t('payrollDashboard.subtitle')}</p>
        </div>
        <div className="flex items-center gap-3">
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="input-field !w-auto" />
          <button onClick={() => setShowGenModal(true)} className="btn-primary">{t('payrollDashboard.generatePayroll')}</button>
          <button onClick={() => navigate(`/payroll/${month}`)} className="btn-secondary">{t('payrollBreakdown.title')}</button>
        </div>
      </div>

      {/* KPI Cards */}
      {data && (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
          <KPICard t={t} label={t('payrollDashboard.totalStaff')} value={data.total_staff} />
          <KPICard t={t} label={t('payrollDashboard.grossPayroll')} value={formatCurrency(data.total_gross_payroll)} color="text-on-surface" />
          <KPICard t={t} label={t('payrollDashboard.totalDeductions')} value={formatCurrency(data.total_deductions)} color="text-error" />
          <KPICard t={t} label={t('payrollDashboard.netPayroll')} value={formatCurrency(data.total_net_payroll)} color="text-primary" />
          <KPICard t={t} label="Payrolls" value={data.payroll_count} />
          <KPICard t={t} label={t('payrollDashboard.paid')} value={data.paid_count} color="text-[#1b5e20]" />
          <KPICard t={t} label={t('payrollDashboard.unpaid')} value={data.unpaid_count} color="text-error" />
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter">
        {/* Monthly Trend Chart */}
        <div className="card">
          <p className="text-headline-sm font-headline mb-4">{t('payrollDashboard.monthlyTrend')}</p>
          {data?.charts?.monthly_trend?.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={data.charts.monthly_trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e2e2" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `RM${(v / 1000).toFixed(0)}k`} />
                <Tooltip formatter={(v) => `RM ${fmt(v)}`} labelFormatter={(l) => `${t('common.month')}: ${l}`} />
                <Bar dataKey="net" name={t('payrollDashboard.netPayroll')} fill="#4c6700" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <p className="text-body-md text-on-surface-variant text-center py-12">No payroll data yet. Generate your first payroll to see trends.</p>}
        </div>

        {/* Deduction Breakdown */}
        <div className="card">
          <p className="text-headline-sm font-headline mb-4">{t('payrollDashboard.deductionBreakdown')}</p>
          {breakdownData.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie data={breakdownData} cx="50%" cy="50%" labelLine={false} outerRadius={100} dataKey="value"
                  label={({ name, value }) => `${name}: RM${fmt(value)}`}>
                  {breakdownData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v) => `RM ${fmt(v)}`} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          ) : <p className="text-body-md text-on-surface-variant text-center py-12">No deductions this month.</p>}
        </div>
      </div>

      {/* Breakdown Cards */}
      {data && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="card !p-4 text-center">
            <p className="text-label-bold text-on-surface-variant uppercase">{t('payrollDashboard.overtime')}</p>
            <p className="text-headline-sm font-headline text-[#4ECDC4] mt-1">{formatCurrency(data.breakdown.overtime_total)}</p>
          </div>
          <div className="card !p-4 text-center">
            <p className="text-label-bold text-on-surface-variant uppercase">{t('payrollDashboard.absences')}</p>
            <p className="text-headline-sm font-headline text-error mt-1">{formatCurrency(data.breakdown.absence_total)}</p>
          </div>
          <div className="card !p-4 text-center">
            <p className="text-label-bold text-on-surface-variant uppercase">{t('payrollDashboard.advances')}</p>
            <p className="text-headline-sm font-headline text-[#FFA726] mt-1">{formatCurrency(data.breakdown.advances_total)}</p>
          </div>
          <div className="card !p-4 text-center">
            <p className="text-label-bold text-on-surface-variant uppercase">{t('payrollDashboard.halfDays')}</p>
            <p className="text-headline-sm font-headline text-[#FFE66D] mt-1">{formatCurrency(data.breakdown.half_days_total)}</p>
          </div>
        </div>
      )}

      {/* Generate Payroll Modal */}
      {showGenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40" onClick={() => setShowGenModal(false)}>
          <div className="card w-full max-w-lg mx-4" onClick={(e) => e.stopPropagation()}>
            <p className="text-headline-sm font-headline mb-4">{t('payrollDashboard.generatePayroll')} — {month}</p>

            <div className="space-y-4">
              <div>
                <label className="text-label-bold text-on-surface-variant uppercase block mb-1.5">{t('common.month')} {month}</label>
                <input type="number" min="1" max="31" value={workingDays} onChange={(e) => setWorkingDays(Number(e.target.value))} className="input-field" />
                <p className="text-body-md text-on-surface-variant mt-1">Used for daily/hourly rate calculation</p>
              </div>

              {genResult && (
                <div className={`border-2 p-3 text-body-md ${genResult.success ? 'border-[#1b5e20] bg-[#C8E6C9] text-[#1b5e20]' : 'border-error bg-error-container text-on-error-container'}`}>
                  {genResult.success
                    ? `✅ ${genResult.message} | ${t('common.total')}: ${formatCurrency(genResult.data?.total_net_payroll)}`
                    : `❌ ${genResult.error}`
                  }
                </div>
              )}

              <div className="flex gap-3">
                <button onClick={handleGenerate} disabled={generating} className={`btn-primary flex-1 ${generating ? 'opacity-50' : ''}`}>
                  {generating ? `${t('common.loading')}` : t('payrollDashboard.generatePayroll')}
                </button>
                <button onClick={() => { setShowGenModal(false); setGenResult(null); }} className="btn-secondary">{t('common.cancel')}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function KPICard({ t, label, value, color = 'text-on-surface' }) {
  return (
    <div className="card !p-4 text-center">
      <p className="text-label-bold text-on-surface-variant uppercase leading-tight">{label}</p>
      <p className={`text-headline-sm font-headline mt-1 ${color}`}>{value}</p>
    </div>
  );
}
