import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  getStaff, updateStaff,
  getAttendance, recordAttendance,
  getOvertime, recordOvertime,
  getAdvances, createAdvance,
  getPayrollRecords,
  getLeaveBalance, setLeaveAllocation,
} from '../services/api';
import { formatCurrency, formatNumber } from '../utils/currency';

const fmt = (v) => formatNumber(v);

export default function StaffProfile() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [staff, setStaff] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'personal');

  const TABS = [
    { key: 'personal', label: t('staffProfile.personalInfo') },
    { key: 'employment', label: t('staffProfile.employmentInfo') },
    { key: 'attendance', label: t('staffProfile.attendanceLog') },
    { key: 'overtime', label: t('staffProfile.overtimeLog') },
    { key: 'advances', label: t('staffProfile.advancesLedger') },
    { key: 'leave', label: t('staffProfile.leaveBalance') },
    { key: 'payroll', label: t('staffProfile.payrollHistory') },
  ];

  const fetchStaff = useCallback(async () => {
    try {
      const res = await getStaff(id);
      if (res.success) setStaff(res.data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { fetchStaff(); }, [fetchStaff]);

  if (loading) return <div className="flex items-center justify-center h-48"><p className="text-on-surface-variant">{t('common.loading')}</p></div>;
  if (!staff) return <div className="card text-center py-12"><p className="text-headline-sm">{t('staffDirectory.noStaffFound')}</p></div>;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3 flex-wrap">
        <button onClick={() => navigate('/staff')} className="btn-secondary !px-3 !py-1.5 text-body-md">← {t('common.back')}</button>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 bg-primary-container border-2 border-on-surface flex items-center justify-center flex-shrink-0">
              <span className="text-on-primary-container font-headline text-headline-md">{staff.name.charAt(0).toUpperCase()}</span>
            </div>
            <div>
              <h2 className="text-headline-md font-headline">{staff.name}</h2>
              <p className="text-body-md text-on-surface-variant">{staff.employee_id} · {staff.position || 'N/A'} · {staff.department || 'N/A'}</p>
            </div>
          </div>
        </div>
        <span className={`badge text-body-md ${staff.status === 'ACTIVE' ? 'bg-[#C8E6C9] text-[#1b5e20]' : 'bg-[#ffdad6] text-[#93000a]'}`}>
          {t(`statuses.${staff.status.toLowerCase()}`)}
        </span>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="card !p-4 text-center">
          <p className="text-label-bold text-on-surface-variant uppercase">{t('staffProfile.baseSalary')}</p>
          <p className="text-headline-sm font-headline text-primary mt-1">{formatCurrency(staff.base_salary)}</p>
        </div>
        <div className="card !p-4 text-center">
          <p className="text-label-bold text-on-surface-variant uppercase">{t('staffProfile.pending')}</p>
          <p className="text-headline-sm font-headline text-error mt-1">{formatCurrency(staff.current_advances)}</p>
        </div>
        <div className="card !p-4 text-center">
          <p className="text-label-bold text-on-surface-variant uppercase">{t('payrollDashboard.overtime')}</p>
          <p className="text-headline-sm font-headline text-on-surface mt-1">
            {staff.current_month_ot?.total_hours || 0}h ({formatCurrency(staff.current_month_ot?.total_amount)})
          </p>
        </div>
        <div className="card !p-4 text-center">
          <p className="text-label-bold text-on-surface-variant uppercase">{t('staffProfile.payrollHistory')}</p>
          <p className="text-headline-sm font-headline text-on-surface mt-1">
            {staff.recent_payroll ? `${staff.recent_payroll.month_year} (${t(`statuses.${staff.recent_payroll.status.toLowerCase()}`)})` : 'None'}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 flex-wrap border-b-2 border-on-surface">
        {TABS.map(t => (
          <button key={t.key} onClick={() => setActiveTab(t.key)}
            className={`px-4 py-2.5 text-body-md font-semibold border-2 border-b-0 transition-all duration-100
              ${activeTab === t.key ? 'bg-primary-container text-on-primary-container border-on-surface -mb-[2px] z-10' : 'bg-surface-container-low text-on-surface-variant border-transparent hover:bg-surface-container-high'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div>
        {activeTab === 'personal' && <PersonalInfoTab t={t} staff={staff} onUpdate={fetchStaff} />}
        {activeTab === 'employment' && <EmploymentTab t={t} staff={staff} onUpdate={fetchStaff} />}
        {activeTab === 'attendance' && <AttendanceTab t={t} staffId={id} />}
        {activeTab === 'overtime' && <OvertimeTab t={t} staffId={id} baseSalary={staff.base_salary} />}
        {activeTab === 'advances' && <AdvancesTab t={t} staffId={id} baseSalary={staff.base_salary} staffName={staff.name} />}
        {activeTab === 'leave' && <LeaveTab t={t} staffId={id} />}
        {activeTab === 'payroll' && <PayrollHistoryTab t={t} staffId={id} />}
      </div>
    </div>
  );
}

/* ======= TAB COMPONENTS ======= */

function PersonalInfoTab({ t, staff, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: staff.name, ic_number: staff.ic_number || '', phone: staff.phone || '', email: staff.email || '', address: staff.address || '', emergency_contact: staff.emergency_contact || '' });

  async function handleSave() {
    try { await updateStaff(staff.id, form); onUpdate(); setEditing(false); } catch (e) { console.error(e); }
  }

  const InfoRow = ({ label, value, name }) => (
    <div className="flex items-start gap-3 py-2 border-b border-surface-container-high">
      <span className="text-body-md font-semibold text-on-surface-variant w-40 flex-shrink-0">{label}</span>
      {editing ? <input name={name} value={form[name] || ''} onChange={(e) => setForm({ ...form, [name]: e.target.value })} className="input-field flex-1" />
        : <span className="text-body-md text-on-surface">{value || '—'}</span>}
    </div>
  );

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4">
        <p className="text-headline-sm font-headline">{t('staffProfile.personalInfo')}</p>
        {editing ? (
          <div className="flex gap-2">
            <button onClick={handleSave} className="btn-primary !px-3 !py-1.5 text-body-md">{t('common.save')}</button>
            <button onClick={() => setEditing(false)} className="btn-secondary !px-3 !py-1.5 text-body-md">{t('common.cancel')}</button>
          </div>
        ) : <button onClick={() => setEditing(true)} className="btn-secondary !px-3 !py-1.5 text-body-md">{t('common.edit')}</button>}
      </div>
      <InfoRow label={t('staffProfile.name')} value={staff.name} name="name" />
      <InfoRow label={t('staffProfile.icNumber')} value={staff.ic_number} name="ic_number" />
      <InfoRow label={t('staffDirectory.phone')} value={staff.phone} name="phone" />
      <InfoRow label={t('staffDirectory.email')} value={staff.email} name="email" />
      <InfoRow label={t('staffProfile.address')} value={staff.address} name="address" />
      <InfoRow label={t('staffProfile.emergencyContact')} value={staff.emergency_contact} name="emergency_contact" />
    </div>
  );
}

function EmploymentTab({ t, staff, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ position: staff.position || '', department: staff.department || '', base_salary: staff.base_salary, join_date: staff.join_date || '', bank_name: staff.bank_name || '', bank_account_number: staff.bank_account_number || '' });

  async function handleSave() {
    try { await updateStaff(staff.id, { ...form, base_salary: parseFloat(form.base_salary) }); onUpdate(); setEditing(false); } catch (e) { console.error(e); }
  }

  const InfoRow = ({ label, value, name, type = 'text' }) => (
    <div className="flex items-start gap-3 py-2 border-b border-surface-container-high">
      <span className="text-body-md font-semibold text-on-surface-variant w-40 flex-shrink-0">{label}</span>
      {editing ? <input type={type} name={name} value={form[name] || ''} onChange={(e) => setForm({ ...form, [name]: e.target.value })} className="input-field flex-1" />
        : <span className="text-body-md text-on-surface">{value || '—'}</span>}
    </div>
  );

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4">
        <p className="text-headline-sm font-headline">Employment Information</p>
        {editing ? (
          <div className="flex gap-2">
            <button onClick={handleSave} className="btn-primary !px-3 !py-1.5 text-body-md">Save</button>
            <button onClick={() => setEditing(false)} className="btn-secondary !px-3 !py-1.5 text-body-md">Cancel</button>
          </div>
        ) : <button onClick={() => setEditing(true)} className="btn-secondary !px-3 !py-1.5 text-body-md">Edit</button>}
      </div>
      <InfoRow label="Position" value={staff.position} name="position" />
      <InfoRow label="Department" value={staff.department} name="department" />
      <InfoRow label="Base Salary" value={`RM ${fmt(staff.base_salary)}`} name="base_salary" type="number" />
      <InfoRow label="Join Date" value={staff.join_date} name="join_date" type="date" />
      <InfoRow label="Bank Name" value={staff.bank_name} name="bank_name" />
      <InfoRow label="Bank Account" value={staff.bank_account_number} name="bank_account_number" />
    </div>
  );
}

function AttendanceTab({ t, staffId }) {
  const [records, setRecords] = useState([]);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ date: new Date().toISOString().slice(0, 10), status: 'PRESENT', check_in: '09:00', check_out: '17:30', leave_type: '', notes: '' });

  useEffect(() => {
    (async () => {
      const res = await getAttendance({ staff_id: staffId, month });
      if (res.success) setRecords(res.data);
    })();
  }, [staffId, month]);

  async function handleAdd() {
    try {
      await recordAttendance({ ...form, staff_id: staffId });
      setShowAdd(false);
      const res = await getAttendance({ staff_id: staffId, month });
      if (res.success) setRecords(res.data);
    } catch (err) { console.error(err); }
  }

  const statusColors = {
    PRESENT: 'bg-[#C8E6C9] text-[#1b5e20]', ABSENT: 'bg-[#ffdad6] text-[#93000a]',
    LATE: 'bg-[#FFF3E0] text-[#e65100]', HALF_DAY: 'bg-[#FFF9C4] text-[#f57f17]',
    ON_LEAVE: 'bg-[#E3F2FD] text-[#1565c0]',
  };

  return (
    <div className="card">
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <p className="text-headline-sm font-headline">Attendance Log</p>
        <div className="flex items-center gap-3">
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="input-field !w-auto" />
          <button onClick={() => setShowAdd(!showAdd)} className="btn-primary !px-3 !py-1.5 text-body-md">+ Record</button>
        </div>
      </div>

      {showAdd && (
        <div className="bg-surface-container-low border-2 border-on-surface p-4 mb-4 space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div><label className="text-label-bold text-on-surface-variant block mb-1">Date</label><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="input-field" /></div>
            <div><label className="text-label-bold text-on-surface-variant block mb-1">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="select-field">
                <option value="PRESENT">Present</option><option value="ABSENT">Absent</option><option value="LATE">Late</option><option value="HALF_DAY">Half Day</option><option value="ON_LEAVE">On Leave</option>
              </select>
            </div>
            <div><label className="text-label-bold text-on-surface-variant block mb-1">Check In</label><input type="time" value={form.check_in} onChange={(e) => setForm({ ...form, check_in: e.target.value })} className="input-field" /></div>
            <div><label className="text-label-bold text-on-surface-variant block mb-1">Check Out</label><input type="time" value={form.check_out} onChange={(e) => setForm({ ...form, check_out: e.target.value })} className="input-field" /></div>
          </div>
          {form.status === 'ON_LEAVE' && (
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-label-bold text-on-surface-variant block mb-1">Leave Type</label>
                <select value={form.leave_type} onChange={(e) => setForm({ ...form, leave_type: e.target.value })} className="select-field">
                  <option value="">Select...</option><option value="AL">Annual Leave</option><option value="MC">Medical Leave</option><option value="UNPAID">Unpaid Leave</option><option value="REPLACEMENT">Replacement</option>
                </select>
              </div>
              <div><label className="text-label-bold text-on-surface-variant block mb-1">Notes</label><input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="input-field" /></div>
            </div>
          )}
          <button onClick={handleAdd} className="btn-primary !px-4 !py-1.5 text-body-md">Save Attendance</button>
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-5 gap-2 mb-4">
        {Object.entries(statusColors).map(([s, cls]) => {
          const count = records.filter(r => r.status === s).length;
          return <div key={s} className={`badge justify-center !py-1.5 ${cls}`}>{s.replace('_', ' ')}: {count}</div>;
        })}
      </div>

      {records.length === 0 ? <p className="text-body-md text-on-surface-variant text-center py-6">No attendance records for this month.</p> : (
        <div className="overflow-x-auto border-2 border-on-surface">
          <table className="w-full text-left">
            <thead><tr><th className="table-header">Date</th><th className="table-header">Status</th><th className="table-header">Check In</th><th className="table-header">Check Out</th><th className="table-header">Leave Type</th><th className="table-header">Notes</th></tr></thead>
            <tbody>
              {records.map(r => (
                <tr key={r.id} className="hover:bg-surface-container-low">
                  <td className="table-cell">{r.date}</td>
                  <td className="table-cell"><span className={`badge ${statusColors[r.status] || ''}`}>{r.status}</span></td>
                  <td className="table-cell">{r.check_in || '—'}</td>
                  <td className="table-cell">{r.check_out || '—'}</td>
                  <td className="table-cell">{r.leave_type || '—'}</td>
                  <td className="table-cell text-on-surface-variant">{r.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function OvertimeTab({ t, staffId, baseSalary }) {
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState({});
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ date: new Date().toISOString().slice(0, 10), start_time: '17:30', end_time: '19:30', total_hours: 2, multiplier: 1.5, notes: '' });

  const fetchOT = useCallback(async () => {
    const res = await getOvertime({ staff_id: staffId, month });
    if (res.success) { setRecords(res.data); setSummary(res.summary); }
  }, [staffId, month]);

  useEffect(() => { fetchOT(); }, [fetchOT]);

  async function handleAdd() {
    try {
      await recordOvertime({ ...form, staff_id: staffId, total_hours: parseFloat(form.total_hours), multiplier: parseFloat(form.multiplier) });
      setShowAdd(false);
      fetchOT();
    } catch (err) { console.error(err); }
  }

  return (
    <div className="card">
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <p className="text-headline-sm font-headline">Overtime Log</p>
        <div className="flex items-center gap-3">
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="input-field !w-auto" />
          <button onClick={() => setShowAdd(!showAdd)} className="btn-primary !px-3 !py-1.5 text-body-md">+ Add OT</button>
        </div>
      </div>

      {showAdd && (
        <div className="bg-surface-container-low border-2 border-on-surface p-4 mb-4 space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div><label className="text-label-bold text-on-surface-variant block mb-1">Date</label><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="input-field" /></div>
            <div><label className="text-label-bold text-on-surface-variant block mb-1">Start Time</label><input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} className="input-field" /></div>
            <div><label className="text-label-bold text-on-surface-variant block mb-1">End Time</label><input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} className="input-field" /></div>
            <div><label className="text-label-bold text-on-surface-variant block mb-1">Total Hours</label><input type="number" step="0.5" value={form.total_hours} onChange={(e) => setForm({ ...form, total_hours: e.target.value })} className="input-field" /></div>
            <div><label className="text-label-bold text-on-surface-variant block mb-1">Multiplier</label>
              <select value={form.multiplier} onChange={(e) => setForm({ ...form, multiplier: e.target.value })} className="select-field">
                <option value="1.5">1.5x (Weekday)</option><option value="2">2.0x (Holiday)</option><option value="3">3.0x (Public Holiday)</option>
              </select>
            </div>
          </div>
          <div><label className="text-label-bold text-on-surface-variant block mb-1">Notes</label><input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="input-field" placeholder="Project deadline..." /></div>
          <button onClick={handleAdd} className="btn-primary !px-4 !py-1.5 text-body-md">Save OT</button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        <div className="bg-surface-container-low border-2 border-on-surface p-3 text-center">
          <p className="text-label-bold text-on-surface-variant">Total Hours</p>
          <p className="text-headline-sm font-headline mt-1">{summary.total_hours || 0}h</p>
        </div>
        <div className="bg-surface-container-low border-2 border-on-surface p-3 text-center">
          <p className="text-label-bold text-on-surface-variant">Total Amount</p>
          <p className="text-headline-sm font-headline text-primary mt-1">RM {fmt(summary.total_amount)}</p>
        </div>
        <div className="bg-surface-container-low border-2 border-on-surface p-3 text-center">
          <p className="text-label-bold text-on-surface-variant">Records</p>
          <p className="text-headline-sm font-headline mt-1">{summary.record_count || 0}</p>
        </div>
      </div>

      {records.length === 0 ? <p className="text-body-md text-on-surface-variant text-center py-6">No OT records for this month.</p> : (
        <div className="overflow-x-auto border-2 border-on-surface">
          <table className="w-full text-left">
            <thead><tr><th className="table-header">Date</th><th className="table-header">Start</th><th className="table-header">End</th><th className="table-header">Hours</th><th className="table-header">Multiplier</th><th className="table-header">Amount</th><th className="table-header">Notes</th></tr></thead>
            <tbody>
              {records.map(r => (
                <tr key={r.id} className="hover:bg-surface-container-low">
                  <td className="table-cell">{r.date}</td>
                  <td className="table-cell">{r.start_time}</td>
                  <td className="table-cell">{r.end_time}</td>
                  <td className="table-cell font-semibold">{r.total_hours}h</td>
                  <td className="table-cell"><span className="badge bg-surface-container-high">{r.multiplier}x</span></td>
                  <td className="table-cell font-semibold text-primary">RM {fmt(r.calculated_amount)}</td>
                  <td className="table-cell text-on-surface-variant">{r.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function AdvancesTab({ t, staffId, baseSalary, staffName }) {
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState({});
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ amount: '', date_requested: new Date().toISOString().slice(0, 10), status: 'GIVEN', notes: '' });

  const fetchAdvances = useCallback(async () => {
    const res = await getAdvances({ staff_id: staffId, month });
    if (res.success) { setRecords(res.data); setSummary(res.summary); }
  }, [staffId, month]);

  useEffect(() => { fetchAdvances(); }, [fetchAdvances]);

  async function handleAdd() {
    try {
      await createAdvance({ ...form, staff_id: staffId, amount: parseFloat(form.amount) });
      setShowAdd(false);
      fetchAdvances();
    } catch (err) { alert(err.response?.data?.error || err.message); }
  }

  const statusColors = {
    PENDING: 'bg-[#FFF9C4] text-[#f57f17]', APPROVED: 'bg-[#E3F2FD] text-[#1565c0]',
    GIVEN: 'bg-[#FFF3E0] text-[#e65100]', DEDUCTED: 'bg-[#C8E6C9] text-[#1b5e20]',
  };

  const monthName = new Date(`${month}-01`).toLocaleDateString('en-US', { year: 'numeric', month: 'short' });

  return (
    <div className="card">
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <div>
          <p className="text-headline-sm font-headline">Salary Advances</p>
          <p className="text-body-sm text-on-surface-variant mt-1">Showing advances for {monthName}</p>
        </div>
        <div className="flex items-center gap-3">
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="input-field !w-auto" />
          <button onClick={() => setShowAdd(!showAdd)} className="btn-primary !px-3 !py-1.5 text-body-md">+ Give Advance</button>
        </div>
      </div>

      {showAdd && (
        <div className="bg-surface-container-low border-2 border-on-surface p-4 mb-4 space-y-3">
          <p className="text-body-md text-on-surface-variant">Max advance: RM {fmt(baseSalary * 0.5)} (50% of salary)</p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div><label className="text-label-bold text-on-surface-variant block mb-1">Amount (RM)</label><input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="input-field" placeholder="500" /></div>
            <div><label className="text-label-bold text-on-surface-variant block mb-1">Date</label><input type="date" value={form.date_requested} onChange={(e) => setForm({ ...form, date_requested: e.target.value })} className="input-field" /></div>
            <div><label className="text-label-bold text-on-surface-variant block mb-1">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="select-field">
                <option value="GIVEN">Given (Create Transaction)</option><option value="PENDING">Pending Approval</option>
              </select>
            </div>
            <div><label className="text-label-bold text-on-surface-variant block mb-1">Notes</label><input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="input-field" placeholder="Emergency" /></div>
          </div>
          <button onClick={handleAdd} className="btn-primary !px-4 !py-1.5 text-body-md">Submit Advance</button>
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        <div className="bg-surface-container-low border-2 border-on-surface p-3 text-center">
          <p className="text-label-bold text-on-surface-variant">Total Given</p>
          <p className="text-headline-sm font-headline text-error mt-1">RM {fmt(summary.total_given)}</p>
        </div>
        <div className="bg-surface-container-low border-2 border-on-surface p-3 text-center">
          <p className="text-label-bold text-on-surface-variant">Total Deducted</p>
          <p className="text-headline-sm font-headline text-[#1b5e20] mt-1">RM {fmt(summary.total_deducted)}</p>
        </div>
        <div className="bg-surface-container-low border-2 border-on-surface p-3 text-center">
          <p className="text-label-bold text-on-surface-variant">Pending</p>
          <p className="text-headline-sm font-headline text-[#e65100] mt-1">RM {fmt(summary.pending)}</p>
        </div>
      </div>

      {records.length === 0 ? <p className="text-body-md text-on-surface-variant text-center py-6">No advances recorded.</p> : (
        <div className="overflow-x-auto border-2 border-on-surface">
          <table className="w-full text-left">
            <thead><tr><th className="table-header">Date</th><th className="table-header">Amount</th><th className="table-header">Status</th><th className="table-header">Date Given</th><th className="table-header">Notes</th></tr></thead>
            <tbody>
              {records.map(r => (
                <tr key={r.id} className="hover:bg-surface-container-low">
                  <td className="table-cell">{r.date_requested}</td>
                  <td className="table-cell font-semibold">RM {fmt(r.amount)}</td>
                  <td className="table-cell"><span className={`badge ${statusColors[r.status] || ''}`}>{r.status}</span></td>
                  <td className="table-cell">{r.date_given || '—'}</td>
                  <td className="table-cell text-on-surface-variant">{r.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function LeaveTab({ t, staffId }) {
  const [balances, setBalances] = useState([]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ leave_type: 'AL', allocated: 18 });

  const fetchLeave = useCallback(async () => {
    const res = await getLeaveBalance(staffId, year);
    if (res.success) setBalances(res.data);
  }, [staffId, year]);

  useEffect(() => { fetchLeave(); }, [fetchLeave]);

  async function handleAdd() {
    try {
      await setLeaveAllocation(staffId, { year, ...form, allocated: parseInt(form.allocated) });
      setShowAdd(false);
      fetchLeave();
    } catch (err) { console.error(err); }
  }

  return (
    <div className="card">
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <p className="text-headline-sm font-headline">Leave Balance</p>
        <div className="flex items-center gap-3">
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="select-field !w-auto">
            {[2024, 2025, 2026].map(y => <option key={y}>{y}</option>)}
          </select>
          <button onClick={() => setShowAdd(!showAdd)} className="btn-primary !px-3 !py-1.5 text-body-md">+ Set Allocation</button>
        </div>
      </div>

      {showAdd && (
        <div className="bg-surface-container-low border-2 border-on-surface p-4 mb-4 flex items-end gap-3">
          <div><label className="text-label-bold text-on-surface-variant block mb-1">Leave Type</label>
            <select value={form.leave_type} onChange={(e) => setForm({ ...form, leave_type: e.target.value })} className="select-field">
              <option value="AL">Annual Leave</option><option value="MC">Medical Leave</option><option value="UNPAID">Unpaid Leave</option><option value="REPLACEMENT">Replacement</option>
            </select>
          </div>
          <div><label className="text-label-bold text-on-surface-variant block mb-1">Days Allocated</label><input type="number" value={form.allocated} onChange={(e) => setForm({ ...form, allocated: e.target.value })} className="input-field !w-24" /></div>
          <button onClick={handleAdd} className="btn-primary !px-4 !py-2.5 text-body-md">Save</button>
        </div>
      )}

      {balances.length === 0 ? <p className="text-body-md text-on-surface-variant text-center py-6">No leave allocations for {year}.</p> : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {balances.map((b, i) => (
            <div key={i} className="bg-surface-container-low border-2 border-on-surface p-4 text-center">
              <p className="text-label-bold text-on-surface-variant uppercase">{b.leave_type === 'AL' ? 'Annual Leave' : b.leave_type === 'MC' ? 'Medical Leave' : b.leave_type}</p>
              <p className="text-headline-md font-headline text-primary mt-1">{b.remaining}</p>
              <p className="text-label-bold text-on-surface-variant">of {b.allocated} remaining ({b.used} used)</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PayrollHistoryTab({ t, staffId }) {
  const [records, setRecords] = useState([]);

  useEffect(() => {
    (async () => {
      // Fetch all payroll records for this staff
      const res = await getPayrollRecords({ month: '' });
      if (res.success) setRecords(res.data.filter(r => r.staff_id === Number(staffId)));
    })();
  }, [staffId]);

  const statusColors = {
    DRAFT: 'bg-surface-container-high', CALCULATED: 'bg-[#E3F2FD] text-[#1565c0]',
    APPROVED: 'bg-[#FFF3E0] text-[#e65100]', PAID: 'bg-[#C8E6C9] text-[#1b5e20]',
  };

  return (
    <div className="card">
      <p className="text-headline-sm font-headline mb-4">Payroll History</p>

      {records.length === 0 ? <p className="text-body-md text-on-surface-variant text-center py-6">No payroll records yet. Generate a payroll from the Payroll Dashboard.</p> : (
        <div className="overflow-x-auto border-2 border-on-surface">
          <table className="w-full text-left">
            <thead><tr>
              <th className="table-header">Month</th><th className="table-header">Base</th>
              <th className="table-header">OT</th><th className="table-header">Deductions</th>
              <th className="table-header">Net Salary</th><th className="table-header">Status</th>
            </tr></thead>
            <tbody>
              {records.map(r => (
                <tr key={r.id} className="hover:bg-surface-container-low">
                  <td className="table-cell font-semibold">{r.month_year}</td>
                  <td className="table-cell">RM {fmt(r.base_salary)}</td>
                  <td className="table-cell text-primary">RM {fmt(r.total_overtime)}</td>
                  <td className="table-cell text-error">RM {fmt(r.total_deductions)}</td>
                  <td className="table-cell font-bold text-on-surface">RM {fmt(r.net_salary)}</td>
                  <td className="table-cell"><span className={`badge ${statusColors[r.status] || ''}`}>{r.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
