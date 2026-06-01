import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { staffAPI, attendanceAPI } from '../services/api';
import { isOffDay, isHalfDay, countWorkingDays, getDayWeight } from '../utils/workSchedule';

export default function AttendancePage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('overview');
  const today = new Date().toISOString().slice(0, 10);
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7));
  const [date, setDate] = useState(today);

  const [staff, setStaff] = useState([]);
  const [attendanceData, setAttendanceData] = useState({});
  const [overviewData, setOverviewData] = useState(null);
  const [allAttendanceRecords, setAllAttendanceRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Fetch staff for mark attendance tab
  const fetchStaff = useCallback(async () => {
    try {
      const response = await staffAPI.getAll({ status: 'ACTIVE' });
      setStaff(response.data.data);
      const initialData = {};
      response.data.data.forEach(member => {
        initialData[member.id] = { status: '', leave_type: '' };
      });
      setAttendanceData(initialData);
    } catch (err) {
      console.error(err);
    }
  }, []);

  // Fetch all attendance for month (for overview/weekly tabs)
  const fetchMonthlyAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const response = await attendanceAPI.getAll({ month: selectedMonth });
      setAllAttendanceRecords(response.data?.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [selectedMonth]);

  // Fetch overview summary
  const fetchOverviewSummary = useCallback(async () => {
    try {
      const response = await attendanceAPI.getSummary({ month: selectedMonth });
      setOverviewData(response.data?.data || null);
    } catch (err) {
      console.error(err);
    }
  }, [selectedMonth]);

  useEffect(() => {
    fetchStaff();
    fetchMonthlyAttendance();
    fetchOverviewSummary();
  }, [fetchStaff, fetchMonthlyAttendance, fetchOverviewSummary]);

  // Fetch attendance for specific date (mark tab)
  const fetchAttendanceForDate = useCallback(async (selectedDate) => {
    try {
      const response = await attendanceAPI.getByDate(selectedDate);
      if (response.data && response.data.data) {
        const records = response.data.data;
        setAttendanceData(prevData => {
          const updated = { ...prevData };
          records.forEach(record => {
            updated[record.staff_id] = {
              status: record.status || '',
              leave_type: record.leave_type || '',
            };
          });
          return updated;
        });
      }
    } catch (err) {
      // No records for this date, leave empty
    }
  }, []);

  useEffect(() => {
    if (date && staff.length > 0) {
      fetchAttendanceForDate(date);
    }
  }, [date, staff.length]);

  const handleStatusChange = (staffId, status) => {
    setAttendanceData({
      ...attendanceData,
      [staffId]: { ...attendanceData[staffId], status },
    });
  };

  const handleLeaveTypeChange = (staffId, leave_type) => {
    setAttendanceData({
      ...attendanceData,
      [staffId]: { ...attendanceData[staffId], leave_type },
    });
  };

  const handleMarkAllPresent = () => {
    const updated = {};
    staff.forEach(member => {
      updated[member.id] = { status: 'PRESENT', leave_type: '' };
    });
    setAttendanceData(updated);
  };

  const handleSaveAttendance = async () => {
    const today = new Date().toISOString().slice(0, 10);
    if (date > today) {
      alert('Cannot mark attendance for future dates');
      return;
    }

    const recordsWithStatus = staff.filter(member => attendanceData[member.id]?.status);
    if (recordsWithStatus.length === 0) {
      alert('Please select at least one attendance status before saving');
      return;
    }

    const records = staff.map(member => ({
      staff_id: member.id,
      status: attendanceData[member.id].status || '',
      leave_type: attendanceData[member.id].leave_type || null,
    }));

    setSaving(true);
    try {
      await attendanceAPI.bulkCreate({ date, records });
      alert(t('attendancePage.attendanceSaved'));
      fetchStaff();
      fetchMonthlyAttendance();
      fetchOverviewSummary();
    } catch (err) {
      const errorMsg = err.response?.data?.message || err.response?.data?.error || 'Failed to save attendance';
      alert(`${t('common.error')}: ${errorMsg}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-headline-md font-headline">{t('attendancePage.title')}</h2>
          <p className="text-body-md text-on-surface-variant">{t('attendancePage.subtitle')}</p>
        </div>
        <button
          onClick={() => { setActiveTab('mark'); setDate(today); }}
          className="btn-primary"
        >
          + Mark Today
        </button>
      </div>

      {/* Month Selector */}
      <div className="card flex items-center gap-4 flex-wrap">
        <label className="text-label-bold text-on-surface-variant uppercase">Select Month:</label>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              const prev = new Date(selectedMonth + '-01');
              prev.setMonth(prev.getMonth() - 1);
              setSelectedMonth(prev.toISOString().slice(0, 7));
            }}
            className="px-3 py-2 bg-surface-container hover:bg-surface-container-high rounded text-body-sm font-semibold transition-colors"
          >
            ← Previous
          </button>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="input-field !w-auto"
          />
          <button
            onClick={() => {
              const next = new Date(selectedMonth + '-01');
              next.setMonth(next.getMonth() + 1);
              setSelectedMonth(next.toISOString().slice(0, 7));
            }}
            disabled={selectedMonth >= today.slice(0, 7)}
            className="px-3 py-2 bg-surface-container hover:bg-surface-container-high rounded text-body-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Next →
          </button>
          <button
            onClick={() => setSelectedMonth(today.slice(0, 7))}
            className="px-3 py-2 bg-primary-container hover:bg-primary text-primary-text rounded text-body-sm font-semibold transition-colors"
          >
            Today
          </button>
        </div>
        <span className="text-body-sm text-on-surface-variant ml-auto">
          {new Date(selectedMonth + '-01').toLocaleDateString('en-MY', { month: 'long', year: 'numeric' })}
        </span>
      </div>

      {/* Tab Bar */}
      <div className="card flex gap-2 border-b-2 border-on-surface pb-0">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'weekly', label: 'This Week' },
          { id: 'mark', label: 'Mark Attendance' },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-3 font-semibold transition-all border-b-2 ${
              activeTab === tab.id
                ? 'border-primary-container text-primary-container'
                : 'border-transparent text-dark-on-surface-variant hover:text-on-surface'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div>
        {activeTab === 'overview' && (
          <OverviewTab
            t={t}
            currentMonth={selectedMonth}
            overviewData={overviewData}
            allRecords={allAttendanceRecords}
            staff={staff}
            loading={loading}
          />
        )}

        {activeTab === 'weekly' && (
          <WeeklyTab
            t={t}
            currentMonth={selectedMonth}
            allRecords={allAttendanceRecords}
            staff={staff}
            loading={loading}
          />
        )}

        {activeTab === 'mark' && (
          <MarkTab
            t={t}
            date={date}
            setDate={setDate}
            today={today}
            staff={staff}
            attendanceData={attendanceData}
            handleStatusChange={handleStatusChange}
            handleLeaveTypeChange={handleLeaveTypeChange}
            handleMarkAllPresent={handleMarkAllPresent}
            handleSaveAttendance={handleSaveAttendance}
            saving={saving}
            loading={loading}
          />
        )}
      </div>
    </div>
  );
}

// ─── OVERVIEW TAB ───
function OverviewTab({ t, currentMonth, overviewData, allRecords, staff, loading }) {
  if (loading) return <div className="flex justify-center py-12"><p className="text-on-surface-variant">{t('common.loading')}</p></div>;

  const summary = overviewData || {
    total_working_days: 0,
    avg_rate: 0,
    present_today: 0,
    absences_this_month: 0,
    unmarked_days: 0,
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-gutter">
        <KPICard label="Avg Attendance Rate" value={`${summary.avg_rate}%`} color="green" />
        <KPICard label="Present Today" value={summary.present_today} color="blue" />
        <KPICard label="Absences This Month" value={summary.absences_this_month} color="red" />
        <KPICard label="Unmarked Days" value={summary.unmarked_days} color="orange" />
      </div>

      {/* Heatmap */}
      <MonthlyHeatmap
        currentMonth={currentMonth}
        allRecords={allRecords}
        staff={staff}
      />

      {/* Staff Attendance Bars */}
      <StaffAttendanceBars
        allRecords={allRecords}
        staff={staff}
        currentMonth={currentMonth}
      />
    </div>
  );
}

function KPICard({ label, value, color }) {
  const colorMap = {
    green: 'bg-[#C8E6C9] text-[#1b5e20]',
    blue: 'bg-[#B3E5FC] text-[#01579b]',
    red: 'bg-[#FFCDD2] text-[#b71c1c]',
    orange: 'bg-[#FFE0B2] text-[#e65100]',
  };

  return (
    <div className="card">
      <p className="text-label-bold text-on-surface-variant uppercase text-[11px] mb-2">{label}</p>
      <div className={`${colorMap[color]} px-3 py-4 rounded text-headline-sm font-headline`}>
        {value}
      </div>
    </div>
  );
}

function MonthlyHeatmap({ currentMonth, allRecords, staff }) {
  const [year, month] = currentMonth.split('-');
  const daysInMonth = new Date(year, parseInt(month), 0).getDate();
  const firstDay = new Date(year, parseInt(month) - 1, 1).getDay();
  const today = new Date().toISOString().slice(0, 10);

  const getDayAttendanceStatus = (dayNum) => {
    const dateStr = `${currentMonth}-${String(dayNum).padStart(2, '0')}`;
    const dayRecords = allRecords.filter(r => r.date === dateStr);

    if (dayRecords.length === 0) return 'no-record';
    const hasAbsent = dayRecords.some(r => r.status === 'ABSENT');
    if (hasAbsent) return 'absent';
    const allPresent = dayRecords.every(r => ['PRESENT', 'LATE'].includes(r.status));
    return allPresent ? 'all-present' : 'partial';
  };

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) cells.push(day);

  const getColor = (day) => {
    if (!day) return 'bg-transparent';
    const dateStr = `${currentMonth}-${String(day).padStart(2, '0')}`;
    const isFuture = dateStr > today;

    if (isOffDay(dateStr)) {
      return 'bg-surface-container text-on-surface-variant font-bold';
    }

    if (isHalfDay(dateStr)) {
      const status = getDayAttendanceStatus(day);
      switch (status) {
        case 'all-present': return 'bg-[#FFF59D] border-2 border-[#F57F17]';
        case 'partial': return 'bg-[#FFEB3B] border-2 border-[#F57F17]';
        case 'absent': return 'bg-[#FFCA28] border-2 border-[#F57F17]';
        default: return 'bg-[#FFF9C4] border-2 border-on-surface-variant';
      }
    }

    if (isFuture) return 'bg-surface border-2 border-on-surface-variant';

    const status = getDayAttendanceStatus(day);
    switch (status) {
      case 'all-present': return 'bg-primary-container border-2 border-primary';
      case 'partial': return 'bg-[#fff9c4] border-2 border-on-surface';
      case 'absent': return 'bg-error-container border-2 border-error';
      default: return 'bg-surface border-2 border-dashed border-on-surface-variant';
    }
  };

  const getDayLabel = (day) => {
    if (!day) return '';
    const dateStr = `${currentMonth}-${String(day).padStart(2, '0')}`;
    if (isOffDay(dateStr)) return 'OFF';
    return day;
  };

  return (
    <div className="card">
      <p className="text-headline-sm font-headline mb-4">
        Attendance Heatmap — {new Date(currentMonth + '-01').toLocaleDateString('en-MY', { month: 'long', year: 'numeric' })}
      </p>
      <div className="grid grid-cols-7 gap-1">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
          <div key={day} className="text-center text-label-bold text-on-surface-variant text-[11px] py-1">
            {day}
          </div>
        ))}
        {cells.map((day, idx) => (
          <div
            key={idx}
            className={`h-7 flex items-center justify-center rounded font-semibold text-body-sm ${getColor(day)}`}
          >
            {getDayLabel(day)}
          </div>
        ))}
      </div>
      <div className="mt-6 space-y-3">
        <p className="text-label-bold text-on-surface-variant uppercase text-[11px]">Legend:</p>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-primary-container border-2 border-primary rounded"></div>
            <span className="text-body-sm">All Present</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-[#fff9c4] border-2 border-on-surface rounded"></div>
            <span className="text-body-sm">Partial</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-error-container border-2 border-error rounded"></div>
            <span className="text-body-sm">Absent</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-surface border-2 border-dashed border-on-surface-variant rounded"></div>
            <span className="text-body-sm">No Records</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-surface border-2 border-on-surface-variant rounded"></div>
            <span className="text-body-sm">Future</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-surface-container text-on-surface-variant font-bold flex items-center justify-center text-[10px]">OFF</div>
            <span className="text-body-sm">Friday OFF</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-[#FFF59D] border-2 border-[#F57F17] rounded"></div>
            <span className="text-body-sm">Half Day</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function StaffAttendanceBars({ allRecords, staff, currentMonth }) {
  const today = new Date().toISOString().slice(0, 10);
  const displayMonth = currentMonth || new Date().toISOString().slice(0, 7);
  const displayMonthLabel = new Date(displayMonth + '-01').toLocaleDateString('en-MY', { month: 'long', year: 'numeric' });

  const getStaffRate = (staffId) => {
    let totalWorkingDays = 0;
    let presentDays = 0;

    const [year, month] = currentMonth.split('-').map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${currentMonth}-${String(day).padStart(2, '0')}`;
      if (dateStr > today) break;
      if (isOffDay(dateStr)) continue;

      const weight = getDayWeight(dateStr);
      totalWorkingDays += weight;

      const record = allRecords.find(r => r.staff_id === staffId && r.date === dateStr);
      if (record && (record.status === 'PRESENT' || record.status === 'LATE')) {
        presentDays += weight;
      }
    }

    return totalWorkingDays > 0 ? Math.round((presentDays / totalWorkingDays) * 100) : 0;
  };

  const getBarColor = (rate) => {
    if (rate >= 95) return 'bg-primary-container';
    if (rate >= 80) return '#FFA726';
    return 'bg-error';
  };

  return (
    <div className="card">
      <div className="mb-4">
        <p className="text-headline-sm font-headline">Staff Attendance Rate</p>
        <p style={{ fontSize: '11px', color: '#737a61', marginTop: '2px' }}>
          {displayMonthLabel}
        </p>
      </div>
      <div className="space-y-3">
        {staff.map(member => {
          const rate = getStaffRate(member.id);
          return (
            <div key={member.id}>
              <div className="flex items-center justify-between mb-1">
                <p className="text-body-sm font-semibold text-on-surface">{member.name}</p>
                <p className="text-label-bold text-on-surface-variant">{rate}%</p>
              </div>
              <div className="w-full h-2 bg-surface-container-high border border-on-surface overflow-hidden rounded">
                <div
                  className={`h-full transition-all ${typeof getBarColor(rate) === 'string' ? getBarColor(rate) : ''}`}
                  style={{
                    width: `${Math.min(rate, 100)}%`,
                    backgroundColor: typeof getBarColor(rate) === 'string' ? undefined : getBarColor(rate),
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── WEEKLY TAB ───
function WeeklyTab({ t, allRecords, staff, loading }) {
  if (loading) return <div className="flex justify-center py-12"><p className="text-on-surface-variant">{t('common.loading')}</p></div>;

  const today = new Date();
  const sunday = new Date(today);
  sunday.setDate(today.getDate() - today.getDay());

  const weekDays = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(sunday);
    d.setDate(d.getDate() + i);
    const dateStr = d.toISOString().slice(0, 10);
    if (!isOffDay(dateStr)) {
      weekDays.push(dateStr);
    }
  }

  const getStatusSymbol = (staffId, date) => {
    const record = allRecords.find(r => r.staff_id === staffId && r.date === date);
    if (!record) return '—';
    switch (record.status) {
      case 'PRESENT': return 'P';
      case 'ABSENT': return 'A';
      case 'LATE': return 'L';
      case 'HALF_DAY': return 'HD';
      case 'ON_LEAVE': return 'AL';
      default: return '—';
    }
  };

  const getSymbolColor = (staffId, date) => {
    const record = allRecords.find(r => r.staff_id === staffId && r.date === date);
    if (!record) return 'text-on-surface-variant';
    switch (record.status) {
      case 'PRESENT': return 'text-primary-container font-bold';
      case 'ABSENT': return 'text-error font-bold';
      case 'LATE': return 'text-[#FFA726] font-bold';
      case 'HALF_DAY': return 'text-[#FFD54F] font-bold';
      case 'ON_LEAVE': return 'text-[#BA68C8] font-bold';
      default: return 'text-on-surface-variant';
    }
  };

  return (
    <div className="card">
      <p className="text-headline-sm font-headline mb-4">This Week's Attendance</p>
      <div className="overflow-x-auto border-2 border-on-surface">
        <table className="w-full text-left">
          <thead>
            <tr>
              <th className="table-header">Staff</th>
              {weekDays.map(date => {
                const d = new Date(date);
                const dayOfWeek = d.getDay();
                const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
                const dayName = dayNames[dayOfWeek];
                const dayNum = d.getDate();
                const isHalf = isHalfDay(date);
                return (
                  <th key={date} className={`table-header text-center ${isHalf ? 'text-[#F57F17] font-bold' : ''}`}>
                    {dayName}<br />{dayNum}{isHalf ? ' (HD)' : ''}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {staff.map(member => (
              <tr key={member.id} className="hover:bg-surface-container-low">
                <td className="table-cell font-semibold text-on-surface">{member.name}</td>
                {weekDays.map(date => (
                  <td key={date} className="table-cell text-center">
                    <span className={`font-semibold ${getSymbolColor(member.id, date)}`}>
                      {getStatusSymbol(member.id, date)}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 text-body-sm text-on-surface-variant">
        <p><span className="text-primary-container font-bold">P</span> = Present | <span className="text-error font-bold">A</span> = Absent | <span className="text-[#FFA726] font-bold">L</span> = Late | <span className="text-[#FFD54F] font-bold">HD</span> = Half Day | <span className="text-[#BA68C8] font-bold">AL</span> = Annual Leave | — = No Record | Friday = OFF</p>
      </div>
    </div>
  );
}

// ─── MARK ATTENDANCE TAB ───
function MarkTab({
  t, date, setDate, today, staff, attendanceData, handleStatusChange,
  handleLeaveTypeChange, handleMarkAllPresent, handleSaveAttendance, saving, loading
}) {
  if (loading) return <div className="flex justify-center py-12"><p className="text-on-surface-variant">{t('common.loading')}</p></div>;

  return (
    <div className="space-y-6">
      <div className="card flex items-end justify-between flex-wrap gap-4">
        <div>
          <label className="block text-label-bold text-on-surface-variant uppercase mb-2">{t('attendancePage.selectDate')}</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            max={today}
            className="input-field !w-auto"
          />
        </div>
        <button
          onClick={handleMarkAllPresent}
          className="btn-primary"
        >
          {t('attendancePage.markAllPresent')}
        </button>
      </div>

      <div className="card">
        <p className="text-headline-sm font-headline mb-4">
          Attendance for {new Date(date).toLocaleDateString('en-MY', { day: 'numeric', month: 'long', year: 'numeric' })}
        </p>
        <div className="overflow-x-auto border-2 border-on-surface">
          <table className="w-full text-left">
            <thead><tr>
              <th className="table-header">Staff</th>
              <th className="table-header">{t('common.status')}</th>
              <th className="table-header">{t('staffProfile.leaveType')}</th>
            </tr></thead>
            <tbody>
              {staff.map((member) => (
                <tr key={member.id} className="hover:bg-surface-container-low">
                  <td className="table-cell font-semibold text-on-surface">{member.name}</td>
                  <td className="table-cell">
                    <select
                      value={attendanceData[member.id]?.status || ''}
                      onChange={(e) => handleStatusChange(member.id, e.target.value)}
                      className="select-field text-body-md"
                    >
                      <option value="" disabled>-- Select --</option>
                      <option value="PRESENT">{t('attendancePage.present')}</option>
                      <option value="ABSENT">{t('attendancePage.absent')}</option>
                      <option value="LATE">{t('attendancePage.late')}</option>
                      <option value="HALF_DAY">{t('attendancePage.halfDay')}</option>
                      <option value="ON_LEAVE">{t('attendancePage.onLeave')}</option>
                    </select>
                  </td>
                  <td className="table-cell">
                    {attendanceData[member.id]?.status === 'ON_LEAVE' ? (
                      <select
                        value={attendanceData[member.id]?.leave_type || ''}
                        onChange={(e) => handleLeaveTypeChange(member.id, e.target.value)}
                        className="select-field text-body-md"
                      >
                        <option value="">{t('attendancePage.selectLeaveType')}</option>
                        <option value="AL">{t('attendancePage.annualLeave')}</option>
                        <option value="MC">{t('attendancePage.medical')}</option>
                        <option value="UNPAID">{t('attendancePage.unpaid')}</option>
                      </select>
                    ) : (
                      <span className="text-on-surface-variant">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex justify-end gap-3">
        <button
          onClick={handleSaveAttendance}
          disabled={saving}
          className={`btn-primary ${saving ? 'opacity-50' : ''}`}
        >
          {saving ? `${t('common.loading')}` : t('attendancePage.saveAttendance')}
        </button>
      </div>
    </div>
  );
}
