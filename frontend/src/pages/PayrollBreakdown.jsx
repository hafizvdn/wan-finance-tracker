import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { payrollAPI } from '../services/api';
import { formatCurrency } from '../utils/currency';

export default function PayrollBreakdown() {
  const { t } = useTranslation();
  const { month } = useParams();
  const navigate = useNavigate();
  const [payrolls, setPayrolls] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [summary, setSummary] = useState(null);

  const fetchPayrolls = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await payrollAPI.getRecords({ month });
      const data = response.data.data;
      setPayrolls(data);

      if (data.length > 0) {
        const summaryData = {
          totalGross: data.reduce((s, p) => s + (p.gross_salary || 0), 0),
          totalDeductions: data.reduce((s, p) => s + (p.total_deductions || 0), 0),
          totalNet: data.reduce((s, p) => s + (p.net_salary || 0), 0),
          paidCount: data.filter(p => p.status === 'PAID').length,
          totalCount: data.length,
        };
        setSummary(summaryData);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load payroll records');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    fetchPayrolls();
  }, [fetchPayrolls]);

  const handleApproveAll = async () => {
    if (!window.confirm(t('payrollBreakdown.approvalConfirm'))) return;

    try {
      for (const payroll of payrolls) {
        if (payroll.status !== 'APPROVED') {
          await payrollAPI.updateRecord(payroll.id, {
            status: 'APPROVED',
            approved_by: 'Finance Manager',
          });
        }
      }
      alert(t('common.success'));
      fetchPayrolls();
    } catch (err) {
      alert(`${t('common.error')}: ${err.response?.data?.message}`);
    }
  };

  const handleMarkAsPaid = async (payrollId) => {
    const paymentDate = window.prompt(t('payrollBreakdown.paymentDate'), new Date().toISOString().slice(0, 10));
    if (!paymentDate) return;

    try {
      await payrollAPI.markAsPaid(payrollId, {
        payment_date: paymentDate,
        payment_method: 'BANK_TRANSFER',
        paid_by: 'Finance Manager',
      });
      alert(t('payrollBreakdown.paymentSuccess'));
      fetchPayrolls();
    } catch (err) {
      alert(`${t('common.error')}: ${err.response?.data?.message}`);
    }
  };

  const getStatusBadge = (status) => {
    const colors = {
      DRAFT: 'bg-surface-container-high',
      CALCULATED: 'bg-[#E3F2FD] text-[#1565c0]',
      APPROVED: 'bg-[#FFF3E0] text-[#e65100]',
      PAID: 'bg-[#C8E6C9] text-[#1b5e20]',
    };
    return colors[status] || 'bg-surface-container-high';
  };

  if (loading) return <div className="flex items-center justify-center h-48"><p className="text-on-surface-variant">{t('common.loading')}</p></div>;

  if (!payrolls.length) {
    return (
      <div className="card text-center py-12">
        <p className="text-headline-sm font-headline text-on-surface mb-2">{t('payrollBreakdown.noRecords')} {month}</p>
        <button onClick={() => navigate('/payroll')} className="btn-secondary text-body-md mt-4">← {t('common.back')}</button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-headline-md font-headline">{t('payrollBreakdown.title')}</h2>
          <p className="text-body-md text-on-surface-variant">{t('common.month')}: {month}</p>
        </div>
        <div className="flex gap-3">
          <button onClick={handleApproveAll} className="btn-primary">{t('payrollBreakdown.approveAll')}</button>
          <button onClick={() => navigate('/payroll')} className="btn-secondary">← {t('common.back')}</button>
        </div>
      </div>

      {error && (
        <div className="bg-error-container border-2 border-error p-3 text-on-error-container text-body-md">
          {error}
        </div>
      )}

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="card !p-4 text-center">
            <p className="text-label-bold text-on-surface-variant uppercase">{t('payrollBreakdown.totalGross')}</p>
            <p className="text-headline-sm font-headline text-on-surface mt-1">{formatCurrency(summary.totalGross)}</p>
          </div>
          <div className="card !p-4 text-center">
            <p className="text-label-bold text-on-surface-variant uppercase">{t('payrollBreakdown.deductions')}</p>
            <p className="text-headline-sm font-headline text-error mt-1">{formatCurrency(summary.totalDeductions)}</p>
          </div>
          <div className="card !p-4 text-center">
            <p className="text-label-bold text-on-surface-variant uppercase">{t('payrollBreakdown.totalNet')}</p>
            <p className="text-headline-sm font-headline text-[#1b5e20] mt-1">{formatCurrency(summary.totalNet)}</p>
          </div>
          <div className="card !p-4 text-center">
            <p className="text-label-bold text-on-surface-variant uppercase">{t('common.status')}</p>
            <p className="text-headline-sm font-headline text-on-surface mt-1">{summary.paidCount} / {summary.totalCount} {t('payrollDashboard.paid')}</p>
          </div>
        </div>
      )}

      <div className="card">
        <p className="text-headline-sm font-headline mb-4">{t('payrollBreakdown.title')}</p>
        <div className="overflow-x-auto border-2 border-on-surface">
          <table className="w-full text-left">
            <thead><tr>
              <th className="table-header">{t('payrollBreakdown.staffName')}</th><th className="table-header">{t('payrollBreakdown.base')}</th><th className="table-header">{t('payrollBreakdown.ot')}</th>
              <th className="table-header">{t('payrollBreakdown.absences')}</th><th className="table-header">{t('payrollBreakdown.advances')}</th><th className="table-header">{t('payrollBreakdown.halfDays')}</th>
              <th className="table-header">{t('payrollBreakdown.gross')}</th><th className="table-header">{t('payrollBreakdown.deductions')}</th><th className="table-header">{t('payrollBreakdown.net')}</th>
              <th className="table-header">{t('common.status')}</th><th className="table-header">{t('common.action')}</th>
            </tr></thead>
            <tbody>
              {payrolls.map((p) => (
                <tr key={p.id} className="hover:bg-surface-container-low">
                  <td className="table-cell font-semibold">{p.staff_name}<br/><span className="text-label-bold text-on-surface-variant">{p.employee_id}</span></td>
                  <td className="table-cell">{formatCurrency(p.base_salary)}</td>
                  <td className="table-cell text-[#4ECDC4] font-semibold">{formatCurrency(p.total_overtime)}</td>
                  <td className="table-cell text-error">-{formatCurrency(p.absence_deduction)}</td>
                  <td className="table-cell text-error">-{formatCurrency(p.advances_deduction)}</td>
                  <td className="table-cell text-error">-{formatCurrency(p.half_day_deduction)}</td>
                  <td className="table-cell font-semibold">{formatCurrency(p.gross_salary)}</td>
                  <td className="table-cell text-error">-{formatCurrency(p.total_deductions)}</td>
                  <td className="table-cell font-bold text-[#1b5e20]">{formatCurrency(p.net_salary)}</td>
                  <td className="table-cell"><span className={`badge ${getStatusBadge(p.status)}`}>{t(`statuses.${p.status.toLowerCase()}`)}</span></td>
                  <td className="table-cell">{p.status !== 'PAID' && <button onClick={() => handleMarkAsPaid(p.id)} className="btn-secondary text-[12px] !px-2 !py-1">{t('payrollBreakdown.markPaid')}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
