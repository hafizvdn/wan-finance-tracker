import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getStaffList, createStaff, deleteStaff } from '../services/api';
import { formatCurrency } from '../utils/currency';

export default function StaffDirectory() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('ACTIVE');
  const [filterDept, setFilterDept] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (filterStatus) params.status = filterStatus;
      if (filterDept) params.department = filterDept;
      if (search) params.search = search;
      const res = await getStaffList(params);
      if (res.success) setStaff(res.data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [filterStatus, filterDept, search]);

  useEffect(() => { fetchStaff(); }, [fetchStaff]);

  const departments = [...new Set(staff.map(s => s.department).filter(Boolean))];

  async function handleDelete(id, name) {
    if (!window.confirm(`${t('common.confirm')} ${name}?`)) return;
    try {
      await deleteStaff(id);
      fetchStaff();
    } catch (err) { console.error(err); }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-headline-md font-headline">{t('staffDirectory.title')}</h2>
          <p className="text-body-md text-on-surface-variant">{staff.length} staff members</p>
        </div>
        <button onClick={() => setShowAddModal(true)} className="btn-primary">+ {t('staffDirectory.addNewStaff')}</button>
      </div>

      {/* Filters */}
      <div className="card">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text" placeholder={t('staffDirectory.searchPlaceholder')} value={search}
            onChange={(e) => setSearch(e.target.value)} className="input-field"
          />
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="select-field">
            <option value="ACTIVE">{t('common.active')}</option>
            <option value="INACTIVE">{t('common.inactive')}</option>
            <option value="ALL">All</option>
          </select>
          <select value={filterDept} onChange={(e) => setFilterDept(e.target.value)} className="select-field">
            <option value="">All Departments</option>
            {departments.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
      </div>

      {/* Staff Cards Grid */}
      {loading ? (
        <div className="flex items-center justify-center h-48">
          <p className="text-on-surface-variant text-body-lg">{t('common.loading')}</p>
        </div>
      ) : staff.length === 0 ? (
        <div className="card text-center py-12">
          <p className="text-headline-sm font-headline text-on-surface mb-2">{t('staffDirectory.noStaffFound')}</p>
          <p className="text-body-md text-on-surface-variant">Add your first team member to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter">
          {staff.map((s) => (
            <div key={s.id} className="card hover:shadow-brutal-lg hover:translate-x-[-2px] hover:translate-y-[-2px] transition-all duration-100 cursor-pointer"
              onClick={() => navigate(`/staff/${s.id}`)}>

              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-primary-container border-2 border-on-surface flex items-center justify-center flex-shrink-0">
                    <span className="text-on-primary-container font-headline text-headline-sm">
                      {s.name.charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <div>
                    <p className="text-body-lg font-semibold text-on-surface leading-tight">{s.name}</p>
                    <p className="text-label-bold text-on-surface-variant">{s.employee_id}</p>
                  </div>
                </div>
                <span className={`badge text-[11px] ${s.status === 'ACTIVE' ? 'bg-[#C8E6C9] text-[#1b5e20]' : 'bg-[#ffdad6] text-[#93000a]'}`}>
                  {t(`statuses.${s.status.toLowerCase()}`)}
                </span>
              </div>

              <div className="space-y-1.5 text-body-md text-on-surface-variant mb-4">
                {s.position && <p><span className="text-on-surface font-medium">{t('staffDirectory.position')}:</span> {s.position}</p>}
                {s.department && <p><span className="text-on-surface font-medium">{t('staffDirectory.department')}:</span> {s.department}</p>}
                <p><span className="text-on-surface font-medium">{t('staffDirectory.baseSalary')}:</span> <span className="font-semibold text-on-surface">{formatCurrency(s.base_salary)}</span></p>
              </div>

              <div className="flex gap-2 flex-wrap" onClick={(e) => e.stopPropagation()}>
                <button onClick={() => navigate(`/staff/${s.id}`)} className="btn-secondary text-[12px] !px-3 !py-1.5">{t('staffDirectory.viewProfile')}</button>
                <button onClick={() => navigate(`/staff/${s.id}?tab=advances`)} className="btn-secondary text-[12px] !px-3 !py-1.5">{t('payrollDashboard.advances')}</button>
                <button onClick={() => navigate(`/staff/${s.id}?tab=overtime`)} className="btn-secondary text-[12px] !px-3 !py-1.5">{t('payrollDashboard.overtime')}</button>
                {s.status === 'ACTIVE' && (
                  <button onClick={() => handleDelete(s.id, s.name)} className="btn-secondary text-[12px] !px-3 !py-1.5 !text-red-500 !border-red-500 ml-auto">{t('common.delete')}</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Staff Modal */}
      {showAddModal && <AddStaffModal t={t} onClose={() => setShowAddModal(false)} onCreated={() => { setShowAddModal(false); fetchStaff(); }} />}
    </div>
  );
}

function AddStaffModal({ t, onClose, onCreated }) {
  const [form, setForm] = useState({
    employee_id: '', name: '', ic_number: '', phone: '', email: '',
    address: '', emergency_contact: '', position: '', department: '',
    join_date: new Date().toISOString().slice(0, 10), base_salary: '',
    bank_account_number: '', bank_name: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.employee_id || !form.name || !form.base_salary) {
      setError(`${t('staffDirectory.employeeId')}, ${t('staffDirectory.fullName')}, ${t('common.amount')} required`);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await createStaff({ ...form, base_salary: parseFloat(form.base_salary) });
      if (res.success) onCreated();
      else setError(res.error || t('staffDirectory.staffCreatedError'));
    } catch (err) {
      setError(err.response?.data?.error || err.message || t('common.error'));
    } finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40" onClick={onClose}>
      <div className="card w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <p className="text-headline-sm font-headline">{t('staffDirectory.modalTitle')}</p>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center border-2 border-on-surface hover:bg-surface-container-high text-on-surface text-lg font-bold">x</button>
        </div>

        {error && <div className="bg-error-container border-2 border-error p-3 text-on-error-container text-body-md mb-4">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field t={t} label={`${t('staffDirectory.employeeId')} *`} name="employee_id" value={form.employee_id} onChange={handleChange} placeholder="WAN-001" />
            <Field t={t} label={`${t('staffDirectory.fullName')} *`} name="name" value={form.name} onChange={handleChange} placeholder="Ali Hassan" />
            <Field t={t} label={t('staffProfile.icNumber')} name="ic_number" value={form.ic_number} onChange={handleChange} />
            <Field t={t} label={t('staffDirectory.phone')} name="phone" value={form.phone} onChange={handleChange} />
            <Field t={t} label={t('staffDirectory.email')} name="email" type="email" value={form.email} onChange={handleChange} />
            <Field t={t} label={t('staffDirectory.position')} name="position" value={form.position} onChange={handleChange} placeholder="Designer" />
            <Field t={t} label={t('staffDirectory.department')} name="department" value={form.department} onChange={handleChange} placeholder="Creative" />
            <Field t={t} label={t('staffProfile.joinDate')} name="join_date" type="date" value={form.join_date} onChange={handleChange} />
            <Field t={t} label={`${t('staffDirectory.baseSalary')} (RM) *`} name="base_salary" type="number" value={form.base_salary} onChange={handleChange} placeholder="3000" />
            <Field t={t} label="Bank Name" name="bank_name" value={form.bank_name} onChange={handleChange} placeholder="Bank Muamalat" />
            <Field t={t} label="Bank Account No." name="bank_account_number" value={form.bank_account_number} onChange={handleChange} />
          </div>
          <div>
            <label className="block text-label-bold text-on-surface-variant uppercase tracking-wider mb-1.5">{t('staffProfile.address')}</label>
            <textarea name="address" value={form.address} onChange={handleChange} rows={2} className="input-field resize-none" />
          </div>
          <Field t={t} label={t('staffProfile.emergencyContact')} name="emergency_contact" value={form.emergency_contact} onChange={handleChange} />

          <div className="flex gap-3 pt-2">
            <button type="submit" disabled={saving} className={`btn-primary flex-1 ${saving ? 'opacity-50' : ''}`}>
              {saving ? `${t('common.loading')}` : t('staffDirectory.create')}
            </button>
            <button type="button" onClick={onClose} className="btn-secondary">{t('common.cancel')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({ t, label, name, value, onChange, type = 'text', placeholder }) {
  return (
    <div>
      <label className="block text-label-bold text-on-surface-variant uppercase tracking-wider mb-1.5">{label}</label>
      <input type={type} name={name} value={value} onChange={onChange} placeholder={placeholder} className="input-field" />
    </div>
  );
}
