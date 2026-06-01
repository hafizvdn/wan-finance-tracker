import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { staffAPI, attendanceAPI } from '../services/api';

export default function AttendancePage() {
  const { t } = useTranslation();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [staff, setStaff] = useState([]);
  const [attendanceData, setAttendanceData] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    try {
      const response = await staffAPI.getAll({ status: 'ACTIVE' });
      setStaff(response.data.data);

      const initialData = {};
      response.data.data.forEach(member => {
        initialData[member.id] = { status: 'PRESENT', leave_type: '' };
      });
      setAttendanceData(initialData);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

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
    const records = staff.map(member => ({
      staff_id: member.id,
      status: attendanceData[member.id].status,
      leave_type: attendanceData[member.id].leave_type || null,
    }));

    setSaving(true);
    try {
      await attendanceAPI.bulkCreate({ date, records });
      alert(t('attendancePage.attendanceSaved'));
      fetchStaff();
    } catch (err) {
      alert(`${t('common.error')}: ${err.response?.data?.message}`);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex items-center justify-center h-48"><p className="text-on-surface-variant text-body-lg">{t('attendancePage.loadingStaff')}</p></div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-headline-md font-headline">{t('attendancePage.title')}</h2>
          <p className="text-body-md text-on-surface-variant">{t('attendancePage.subtitle')}</p>
        </div>
      </div>

      <div className="card flex items-end justify-between flex-wrap gap-4">
        <div>
          <label className="block text-label-bold text-on-surface-variant uppercase mb-2">{t('attendancePage.selectDate')}</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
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
        <p className="text-headline-sm font-headline mb-4">{t('common.month')}: {date}</p>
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
                      value={attendanceData[member.id]?.status || 'PRESENT'}
                      onChange={(e) => handleStatusChange(member.id, e.target.value)}
                      className="select-field text-body-md"
                    >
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
