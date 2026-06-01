# PHASE 2: FRONTEND IMPLEMENTATION GUIDE
## Staff Payroll Management Module — React Components

**Status**: Ready for Implementation  
**Stack**: React 18 + Vite + TailwindCSS + Recharts  
**Base URL**: `/payroll`

---

## OVERVIEW: 5 Frontend Pages

| Page | Route | Purpose |
|------|-------|---------|
| **PayrollDashboard** | `/payroll` | Main hub (metrics, charts, quick actions) |
| **PayrollBreakdown** | `/payroll/:month` | Monthly payroll table (calculate, approve, pay) |
| **StaffDirectory** | `/staff` | List & manage staff profiles |
| **StaffProfile** | `/staff/:id` | Individual staff detail (7 tabs) |
| **AttendancePage** | `/attendance` | Bulk attendance entry |

---

## BUILD ORDER (Recommended)

1. **Day 1**: PayrollDashboard (foundation + charts)
2. **Day 1**: PayrollBreakdown (table + actions)
3. **Day 2**: StaffDirectory (cards + modals)
4. **Day 2**: StaffProfile (tabs + forms)
5. **Day 2**: AttendancePage (bulk entry)

---

## PAGE 1: PayrollDashboard.jsx

**File**: `frontend/src/pages/PayrollDashboard.jsx`  
**Route**: `/payroll`  
**Purpose**: Central hub for payroll metrics, charts, and quick actions

### Component Structure

```jsx
import React, { useState, useEffect } from 'react';
import { payrollAPI } from '../services/api';
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

export default function PayrollDashboard() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7)); // "2025-01"
  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchDashboard();
  }, [month]);

  const fetchDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await payrollAPI.getDashboard({ month });
      setDashboardData(response.data.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  const handleGeneratePayroll = async () => {
    if (!window.confirm(`Generate payroll for ${month}? This will calculate all staff salaries.`)) return;

    setLoading(true);
    try {
      const response = await payrollAPI.generate({ month_year: month });
      alert(`Payroll generated: ${response.data.data.processed} staff processed`);
      fetchDashboard();
    } catch (err) {
      alert(`Error: ${err.response?.data?.message}`);
    } finally {
      setLoading(false);
    }
  };

  if (loading && !dashboardData) {
    return <div className="p-8 text-center text-gray-600">Loading dashboard...</div>;
  }

  if (!dashboardData) {
    return <div className="p-8 text-center text-red-600">{error || 'No data available'}</div>;
  }

  const data = dashboardData;

  // Color scheme for charts
  const COLORS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6'];

  return (
    <div className="p-6 space-y-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Payroll Dashboard</h1>
          <p className="text-gray-600 text-sm mt-1">Manage and monitor staff salaries</p>
        </div>
        <div className="flex gap-4">
          {/* Month Selector */}
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {/* Generate Button */}
          <button
            onClick={handleGeneratePayroll}
            disabled={loading}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 font-medium transition"
          >
            {loading ? 'Generating...' : 'Generate Payroll'}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Card: Total Staff */}
        <div className="bg-white p-6 rounded-lg shadow-md border-l-4 border-blue-500">
          <p className="text-gray-600 text-sm font-medium">Total Staff</p>
          <p className="text-3xl font-bold text-gray-900 mt-2">{data.total_staff}</p>
        </div>

        {/* Card: Gross Payroll */}
        <div className="bg-white p-6 rounded-lg shadow-md border-l-4 border-green-500">
          <p className="text-gray-600 text-sm font-medium">Gross Payroll</p>
          <p className="text-3xl font-bold text-gray-900 mt-2">₹{data.total_gross_payroll.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
        </div>

        {/* Card: Deductions */}
        <div className="bg-white p-6 rounded-lg shadow-md border-l-4 border-red-500">
          <p className="text-gray-600 text-sm font-medium">Total Deductions</p>
          <p className="text-3xl font-bold text-gray-900 mt-2">₹{data.total_deductions.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
        </div>

        {/* Card: Net Payroll */}
        <div className="bg-white p-6 rounded-lg shadow-md border-l-4 border-purple-500">
          <p className="text-gray-600 text-sm font-medium">Net Payroll</p>
          <p className="text-3xl font-bold text-gray-900 mt-2">₹{data.total_net_payroll.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
        </div>

        {/* Card: Status */}
        <div className="bg-white p-6 rounded-lg shadow-md border-l-4 border-amber-500">
          <p className="text-gray-600 text-sm font-medium">Status</p>
          <div className="mt-2 flex gap-2">
            <span className="text-sm">
              <span className="font-bold text-green-600">{data.paid_count}</span> Paid
            </span>
            <span className="text-sm">
              <span className="font-bold text-orange-600">{data.unpaid_count}</span> Unpaid
            </span>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Monthly Trend */}
        <div className="bg-white p-6 rounded-lg shadow-md">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Monthly Trend (Last 3 Months)</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={data.charts.monthly_trend}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" />
              <YAxis />
              <Tooltip formatter={(value) => `₹${value.toLocaleString('en-IN')}`} />
              <Bar dataKey="net" fill="#3b82f6" name="Net Payroll" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Chart 2: Deduction Breakdown */}
        <div className="bg-white p-6 rounded-lg shadow-md">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Deduction Breakdown</h2>
          <div className="space-y-3">
            <div className="flex justify-between items-center p-3 bg-gray-50 rounded">
              <span className="text-gray-700">Overtime</span>
              <span className="font-bold text-gray-900">₹{data.breakdown.overtime_total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-gray-50 rounded">
              <span className="text-gray-700">Absences</span>
              <span className="font-bold text-gray-900">-₹{data.breakdown.absence_total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-gray-50 rounded">
              <span className="text-gray-700">Advances</span>
              <span className="font-bold text-gray-900">-₹{data.breakdown.advances_total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-gray-50 rounded">
              <span className="text-gray-700">Half Days</span>
              <span className="font-bold text-gray-900">-₹{data.breakdown.half_days_total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="bg-white p-6 rounded-lg shadow-md">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <a
            href={`/payroll/${month}`}
            className="p-4 border-2 border-blue-500 text-blue-600 rounded-lg hover:bg-blue-50 text-center font-medium transition"
          >
            View Breakdown
          </a>
          <a
            href="/staff"
            className="p-4 border-2 border-green-500 text-green-600 rounded-lg hover:bg-green-50 text-center font-medium transition"
          >
            Manage Staff
          </a>
          <a
            href="/attendance"
            className="p-4 border-2 border-purple-500 text-purple-600 rounded-lg hover:bg-purple-50 text-center font-medium transition"
          >
            Record Attendance
          </a>
          <button
            onClick={() => alert('Export functionality coming in next phase')}
            className="p-4 border-2 border-amber-500 text-amber-600 rounded-lg hover:bg-amber-50 text-center font-medium transition"
          >
            Export Report
          </button>
        </div>
      </div>
    </div>
  );
}
```

---

## PAGE 2: PayrollBreakdown.jsx

**File**: `frontend/src/pages/PayrollBreakdown.jsx`  
**Route**: `/payroll/:month`  
**Purpose**: Detailed monthly payroll table (calculate, approve, mark paid)

### Component Structure

```jsx
import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { payrollAPI } from '../services/api';

export default function PayrollBreakdown() {
  const { month } = useParams();
  const [payrolls, setPayrolls] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [expandedRow, setExpandedRow] = useState(null);

  useEffect(() => {
    fetchPayrolls();
  }, [month]);

  const fetchPayrolls = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await payrollAPI.getRecords({ month });
      setPayrolls(response.data.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load payroll records');
    } finally {
      setLoading(false);
    }
  };

  const handleApproveAll = async () => {
    if (!window.confirm('Approve payroll for all staff?')) return;

    try {
      for (const payroll of payrolls) {
        if (payroll.status !== 'APPROVED') {
          await payrollAPI.updateRecord(payroll.id, {
            status: 'APPROVED',
            approved_by: 'Finance Manager',
          });
        }
      }
      alert('All payrolls approved');
      fetchPayrolls();
    } catch (err) {
      alert(`Error: ${err.response?.data?.message}`);
    }
  };

  const handleMarkAsPaid = async (payrollId) => {
    const paymentDate = window.prompt('Enter payment date (YYYY-MM-DD):', new Date().toISOString().slice(0, 10));
    if (!paymentDate) return;

    try {
      await payrollAPI.markAsPaid(payrollId, {
        payment_date: paymentDate,
        payment_method: 'BANK_TRANSFER',
        paid_by: 'Finance Manager',
      });
      alert('Payroll marked as PAID');
      fetchPayrolls();
    } catch (err) {
      alert(`Error: ${err.response?.data?.message}`);
    }
  };

  const getStatusBadge = (status) => {
    const colors = {
      DRAFT: 'bg-gray-100 text-gray-800',
      CALCULATED: 'bg-blue-100 text-blue-800',
      APPROVED: 'bg-green-100 text-green-800',
      PAID: 'bg-purple-100 text-purple-800',
    };
    return colors[status] || 'bg-gray-100 text-gray-800';
  };

  if (loading) return <div className="p-8 text-center text-gray-600">Loading payroll breakdown...</div>;

  if (!payrolls.length) {
    return (
      <div className="p-8 text-center">
        <p className="text-gray-600 mb-4">No payroll records for {month}</p>
        <a href="/payroll" className="text-blue-600 hover:underline">← Back to Dashboard</a>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Payroll Breakdown</h1>
          <p className="text-gray-600 text-sm mt-1">Month: {month}</p>
        </div>
        <div className="flex gap-4">
          <button
            onClick={handleApproveAll}
            className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 font-medium transition"
          >
            Approve All
          </button>
          <a href="/payroll" className="px-6 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 font-medium transition">
            Back
          </a>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-100 border border-red-400 text-red-700 rounded-lg">
          {error}
        </div>
      )}

      {/* Summary */}
      <div className="bg-white p-6 rounded-lg shadow-md grid grid-cols-4 gap-4">
        <div>
          <p className="text-gray-600 text-sm">Total Gross</p>
          <p className="text-2xl font-bold text-gray-900">₹{payrolls.reduce((sum, p) => sum + (p.gross_salary || 0), 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
        </div>
        <div>
          <p className="text-gray-600 text-sm">Total Deductions</p>
          <p className="text-2xl font-bold text-red-600">₹{payrolls.reduce((sum, p) => sum + (p.total_deductions || 0), 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
        </div>
        <div>
          <p className="text-gray-600 text-sm">Total Net</p>
          <p className="text-2xl font-bold text-green-600">₹{payrolls.reduce((sum, p) => sum + (p.net_salary || 0), 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</p>
        </div>
        <div>
          <p className="text-gray-600 text-sm">Status</p>
          <p className="text-2xl font-bold text-gray-900">{payrolls.filter(p => p.status === 'PAID').length} / {payrolls.length} Paid</p>
        </div>
      </div>

      {/* Payroll Table */}
      <div className="bg-white rounded-lg shadow-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-100 border-b">
              <tr>
                <th className="px-6 py-3 text-left font-semibold text-gray-700">Staff</th>
                <th className="px-6 py-3 text-right font-semibold text-gray-700">Base</th>
                <th className="px-6 py-3 text-right font-semibold text-gray-700">OT</th>
                <th className="px-6 py-3 text-right font-semibold text-gray-700">Absences</th>
                <th className="px-6 py-3 text-right font-semibold text-gray-700">Advances</th>
                <th className="px-6 py-3 text-right font-semibold text-gray-700">Half Days</th>
                <th className="px-6 py-3 text-right font-semibold text-gray-700">Gross</th>
                <th className="px-6 py-3 text-right font-semibold text-gray-700">Deductions</th>
                <th className="px-6 py-3 text-right font-semibold text-gray-700">Net</th>
                <th className="px-6 py-3 text-center font-semibold text-gray-700">Status</th>
                <th className="px-6 py-3 text-center font-semibold text-gray-700">Action</th>
              </tr>
            </thead>
            <tbody>
              {payrolls.map((payroll) => (
                <React.Fragment key={payroll.id}>
                  <tr className="border-b hover:bg-gray-50 transition">
                    <td className="px-6 py-4 font-medium text-gray-900">
                      <div>{payroll.staff_name}</div>
                      <div className="text-xs text-gray-500">{payroll.employee_id}</div>
                    </td>
                    <td className="px-6 py-4 text-right text-gray-900">₹{(payroll.base_salary || 0).toLocaleString('en-IN')}</td>
                    <td className="px-6 py-4 text-right text-green-600 font-medium">₹{(payroll.total_overtime || 0).toLocaleString('en-IN')}</td>
                    <td className="px-6 py-4 text-right text-red-600">-₹{(payroll.absence_deduction || 0).toLocaleString('en-IN')}</td>
                    <td className="px-6 py-4 text-right text-red-600">-₹{(payroll.advances_deduction || 0).toLocaleString('en-IN')}</td>
                    <td className="px-6 py-4 text-right text-red-600">-₹{(payroll.half_day_deduction || 0).toLocaleString('en-IN')}</td>
                    <td className="px-6 py-4 text-right font-semibold text-gray-900">₹{(payroll.gross_salary || 0).toLocaleString('en-IN')}</td>
                    <td className="px-6 py-4 text-right text-red-600">-₹{(payroll.total_deductions || 0).toLocaleString('en-IN')}</td>
                    <td className="px-6 py-4 text-right font-bold text-green-700">₹{(payroll.net_salary || 0).toLocaleString('en-IN')}</td>
                    <td className="px-6 py-4 text-center">
                      <span className={`inline-block px-3 py-1 rounded-full text-xs font-semibold ${getStatusBadge(payroll.status)}`}>
                        {payroll.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-center">
                      {payroll.status !== 'PAID' && (
                        <button
                          onClick={() => handleMarkAsPaid(payroll.id)}
                          className="text-blue-600 hover:underline text-sm font-medium"
                        >
                          Mark Paid
                        </button>
                      )}
                    </td>
                  </tr>
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
```

---

## PAGE 3: StaffDirectory.jsx

**File**: `frontend/src/pages/StaffDirectory.jsx`  
**Route**: `/staff`  
**Purpose**: List all staff, create new staff, quick actions

### Component Structure

```jsx
import React, { useState, useEffect } from 'react';
import { staffAPI } from '../services/api';

export default function StaffDirectory() {
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({
    employee_id: '',
    name: '',
    position: '',
    department: '',
    base_salary: '',
    email: '',
    phone: '',
  });

  useEffect(() => {
    fetchStaff();
  }, [search]);

  const fetchStaff = async () => {
    setLoading(true);
    try {
      const response = await staffAPI.getAll({ search, status: 'ACTIVE' });
      setStaff(response.data.data);
    } catch (err) {
      console.error('Error fetching staff:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateStaff = async (e) => {
    e.preventDefault();

    // Validation
    if (!formData.employee_id || !formData.name || !formData.base_salary) {
      alert('Please fill required fields');
      return;
    }

    if (formData.base_salary <= 0) {
      alert('Base salary must be greater than 0');
      return;
    }

    try {
      await staffAPI.create(formData);
      alert('Staff created successfully');
      setShowModal(false);
      setFormData({
        employee_id: '',
        name: '',
        position: '',
        department: '',
        base_salary: '',
        email: '',
        phone: '',
      });
      fetchStaff();
    } catch (err) {
      alert(`Error: ${err.response?.data?.message}`);
    }
  };

  return (
    <div className="p-6 space-y-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Staff Directory</h1>
          <p className="text-gray-600 text-sm mt-1">Manage employee profiles and salaries</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium transition"
        >
          + Add New Staff
        </button>
      </div>

      {/* Search */}
      <div className="bg-white p-4 rounded-lg shadow-md">
        <input
          type="text"
          placeholder="Search by name, ID, or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {/* Staff Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {loading ? (
          <div className="col-span-full text-center text-gray-600">Loading staff...</div>
        ) : staff.length === 0 ? (
          <div className="col-span-full text-center text-gray-600">No staff found</div>
        ) : (
          staff.map((member) => (
            <div key={member.id} className="bg-white p-6 rounded-lg shadow-md hover:shadow-lg transition">
              {/* Avatar Placeholder */}
              <div className="w-16 h-16 bg-gradient-to-br from-blue-400 to-blue-600 rounded-full mx-auto mb-4 flex items-center justify-center">
                <span className="text-white font-bold text-xl">
                  {member.name.charAt(0).toUpperCase()}
                </span>
              </div>

              {/* Staff Info */}
              <h3 className="text-lg font-semibold text-gray-900 text-center">{member.name}</h3>
              <p className="text-sm text-gray-600 text-center mb-1">{member.employee_id}</p>
              <p className="text-sm text-gray-600 text-center mb-4">{member.position}</p>

              {/* Salary */}
              <div className="bg-gray-50 p-3 rounded-lg mb-4 text-center">
                <p className="text-xs text-gray-600">Base Salary</p>
                <p className="text-xl font-bold text-gray-900">₹{member.base_salary.toLocaleString('en-IN')}</p>
              </div>

              {/* Quick Actions */}
              <div className="space-y-2">
                <a
                  href={`/staff/${member.id}`}
                  className="block w-full text-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium transition"
                >
                  View Profile
                </a>
                <button
                  onClick={() => alert('Feature coming: Add OT')}
                  className="w-full px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 text-sm font-medium transition"
                >
                  Add OT
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal: Create Staff */}
      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white p-8 rounded-lg shadow-lg w-full max-w-md">
            <h2 className="text-2xl font-bold text-gray-900 mb-6">Add New Staff</h2>

            <form onSubmit={handleCreateStaff} className="space-y-4">
              {/* Employee ID */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Employee ID *</label>
                <input
                  type="text"
                  placeholder="e.g., EMP001"
                  value={formData.employee_id}
                  onChange={(e) => setFormData({ ...formData, employee_id: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              {/* Name */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  placeholder="e.g., John Doe"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              {/* Position */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Position</label>
                <input
                  type="text"
                  placeholder="e.g., Designer"
                  value={formData.position}
                  onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Department */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Department</label>
                <input
                  type="text"
                  placeholder="e.g., Creative"
                  value={formData.department}
                  onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Base Salary */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Base Salary (₹) *</label>
                <input
                  type="number"
                  placeholder="e.g., 30000"
                  value={formData.base_salary}
                  onChange={(e) => setFormData({ ...formData, base_salary: parseFloat(e.target.value) })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              {/* Email */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <input
                  type="email"
                  placeholder="e.g., john@example.com"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Phone */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
                <input
                  type="tel"
                  placeholder="e.g., 98765432IO"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Buttons */}
              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 px-4 py-2 bg-gray-300 text-gray-700 rounded-lg hover:bg-gray-400 font-medium transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium transition"
                >
                  Create Staff
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
```

---

## PAGE 4: StaffProfile.jsx

**File**: `frontend/src/pages/StaffProfile.jsx`  
**Route**: `/staff/:id`  
**Purpose**: Detailed staff information with 7 tabs

```jsx
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { staffAPI, attendanceAPI, overtimeAPI, advancesAPI, payrollAPI } from '../services/api';

export default function StaffProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [staff, setStaff] = useState(null);
  const [activeTab, setActiveTab] = useState('personal');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Tab data
  const [attendance, setAttendance] = useState([]);
  const [overtime, setOvertime] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [leave, setLeave] = useState([]);
  const [payroll, setPayroll] = useState([]);

  useEffect(() => {
    fetchStaffData();
  }, [id, activeTab]);

  const fetchStaffData = async () => {
    setLoading(true);
    setError(null);
    try {
      const staffRes = await staffAPI.getById(id);
      setStaff(staffRes.data.data);

      const currentMonth = new Date().toISOString().slice(0, 7);

      if (activeTab === 'attendance') {
        const attRes = await attendanceAPI.getAll({ staff_id: id, month: currentMonth });
        setAttendance(attRes.data.data);
      } else if (activeTab === 'overtime') {
        const otRes = await overtimeAPI.getAll({ staff_id: id, month: currentMonth });
        setOvertime(otRes.data.data);
      } else if (activeTab === 'advances') {
        const advRes = await advancesAPI.getAll({ staff_id: id });
        setAdvances(advRes.data.data);
      } else if (activeTab === 'leave') {
        const year = new Date().getFullYear();
        const leaveRes = await payrollAPI.getLeaveBalance(id, year);
        setLeave(leaveRes.data.data);
      } else if (activeTab === 'payroll') {
        const payRes = await payrollAPI.getRecords({ status: null });
        setPayroll(payRes.data.data.filter(p => p.staff_id === parseInt(id)));
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Error loading staff data');
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div className="p-8 text-center text-gray-600">Loading staff profile...</div>;
  if (!staff) return <div className="p-8 text-center text-red-600">{error || 'Staff not found'}</div>;

  const tabs = [
    { id: 'personal', label: 'Personal Info', icon: '👤' },
    { id: 'employment', label: 'Employment', icon: '💼' },
    { id: 'attendance', label: 'Attendance', icon: '📅' },
    { id: 'overtime', label: 'Overtime', icon: '⏰' },
    { id: 'advances', label: 'Advances', icon: '💰' },
    { id: 'leave', label: 'Leave Balance', icon: '📅' },
    { id: 'payroll', label: 'Payroll History', icon: '💵' },
  ];

  return (
    <div className="p-6 space-y-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 bg-gradient-to-br from-blue-400 to-blue-600 rounded-full flex items-center justify-center">
            <span className="text-white font-bold text-2xl">{staff.name.charAt(0).toUpperCase()}</span>
          </div>
          <div>
            <h1 className="text-3xl font-bold text-gray-900">{staff.name}</h1>
            <p className="text-gray-600">{staff.position} • {staff.department}</p>
          </div>
        </div>
        <button
          onClick={() => navigate('/staff')}
          className="px-6 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 font-medium transition"
        >
          ← Back
        </button>
      </div>

      {/* Tab Navigation */}
      <div className="bg-white rounded-lg shadow-md border-b">
        <div className="flex overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-6 py-4 font-medium whitespace-nowrap border-b-2 transition ${
                activeTab === tab.id
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-600 hover:text-gray-900'
              }`}
            >
              {tab.icon} {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      <div className="bg-white p-8 rounded-lg shadow-md">
        {/* Personal Info Tab */}
        {activeTab === 'personal' && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold text-gray-900 mb-6">Personal Information</h2>
            <div className="grid grid-cols-2 gap-6">
              <div>
                <label className="text-sm font-medium text-gray-600">Name</label>
                <p className="text-lg text-gray-900">{staff.name}</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600">Employee ID</label>
                <p className="text-lg text-gray-900">{staff.employee_id}</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600">IC Number</label>
                <p className="text-lg text-gray-900">{staff.ic_number || 'N/A'}</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600">Email</label>
                <p className="text-lg text-gray-900">{staff.email || 'N/A'}</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600">Phone</label>
                <p className="text-lg text-gray-900">{staff.phone || 'N/A'}</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600">Address</label>
                <p className="text-lg text-gray-900">{staff.address || 'N/A'}</p>
              </div>
            </div>
          </div>
        )}

        {/* Employment Tab */}
        {activeTab === 'employment' && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold text-gray-900 mb-6">Employment Information</h2>
            <div className="grid grid-cols-2 gap-6">
              <div>
                <label className="text-sm font-medium text-gray-600">Position</label>
                <p className="text-lg text-gray-900">{staff.position}</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600">Department</label>
                <p className="text-lg text-gray-900">{staff.department}</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600">Join Date</label>
                <p className="text-lg text-gray-900">{staff.join_date || 'N/A'}</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600">Status</label>
                <span className={`inline-block px-3 py-1 rounded-full text-sm font-semibold ${
                  staff.status === 'ACTIVE' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                }`}>
                  {staff.status}
                </span>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600">Base Salary</label>
                <p className="text-2xl font-bold text-gray-900">₹{staff.base_salary.toLocaleString('en-IN')}</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600">Bank Account</label>
                <p className="text-lg text-gray-900">{staff.bank_account_number || 'N/A'}</p>
              </div>
            </div>
          </div>
        )}

        {/* Attendance Tab */}
        {activeTab === 'attendance' && (
          <div>
            <h2 className="text-2xl font-bold text-gray-900 mb-6">Attendance Log (Current Month)</h2>
            {attendance.length === 0 ? (
              <p className="text-gray-600">No attendance records</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-gray-100">
                  <tr>
                    <th className="px-4 py-2 text-left">Date</th>
                    <th className="px-4 py-2 text-left">Status</th>
                    <th className="px-4 py-2 text-left">Leave Type</th>
                    <th className="px-4 py-2 text-left">Check In</th>
                    <th className="px-4 py-2 text-left">Check Out</th>
                  </tr>
                </thead>
                <tbody>
                  {attendance.map((record) => (
                    <tr key={record.id} className="border-b hover:bg-gray-50">
                      <td className="px-4 py-3">{record.date}</td>
                      <td className="px-4 py-3"><span className="px-2 py-1 bg-blue-100 text-blue-800 text-xs rounded">{record.status}</span></td>
                      <td className="px-4 py-3">{record.leave_type || '-'}</td>
                      <td className="px-4 py-3">{record.check_in || '-'}</td>
                      <td className="px-4 py-3">{record.check_out || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Overtime Tab */}
        {activeTab === 'overtime' && (
          <div>
            <h2 className="text-2xl font-bold text-gray-900 mb-6">Overtime Log (Current Month)</h2>
            {overtime.length === 0 ? (
              <p className="text-gray-600">No overtime records</p>
            ) : (
              <div>
                <table className="w-full text-sm mb-4">
                  <thead className="bg-gray-100">
                    <tr>
                      <th className="px-4 py-2 text-left">Date</th>
                      <th className="px-4 py-2 text-left">Hours</th>
                      <th className="px-4 py-2 text-left">Multiplier</th>
                      <th className="px-4 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overtime.map((record) => (
                      <tr key={record.id} className="border-b hover:bg-gray-50">
                        <td className="px-4 py-3">{record.date}</td>
                        <td className="px-4 py-3">{record.total_hours}h</td>
                        <td className="px-4 py-3">{record.multiplier}x</td>
                        <td className="px-4 py-3 text-right font-bold">₹{record.calculated_amount.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="bg-gray-50 p-4 rounded-lg text-right">
                  <p className="text-sm text-gray-600">Total OT Amount</p>
                  <p className="text-2xl font-bold text-gray-900">₹{overtime.reduce((sum, r) => sum + r.calculated_amount, 0).toLocaleString('en-IN')}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Advances Tab */}
        {activeTab === 'advances' && (
          <div>
            <h2 className="text-2xl font-bold text-gray-900 mb-6">Salary Advances</h2>
            {advances.length === 0 ? (
              <p className="text-gray-600">No advances</p>
            ) : (
              <div>
                <table className="w-full text-sm mb-4">
                  <thead className="bg-gray-100">
                    <tr>
                      <th className="px-4 py-2 text-left">Date Requested</th>
                      <th className="px-4 py-2 text-right">Amount</th>
                      <th className="px-4 py-2 text-left">Status</th>
                      <th className="px-4 py-2 text-left">Date Given</th>
                    </tr>
                  </thead>
                  <tbody>
                    {advances.map((advance) => (
                      <tr key={advance.id} className="border-b hover:bg-gray-50">
                        <td className="px-4 py-3">{advance.date_requested}</td>
                        <td className="px-4 py-3 text-right font-bold">₹{advance.amount.toLocaleString('en-IN')}</td>
                        <td className="px-4 py-3"><span className="px-2 py-1 bg-amber-100 text-amber-800 text-xs rounded">{advance.status}</span></td>
                        <td className="px-4 py-3">{advance.date_given || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="bg-gray-50 p-4 rounded-lg">
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <p className="text-sm text-gray-600">Total Given</p>
                      <p className="text-xl font-bold">₹{advances.filter(a => ['GIVEN', 'DEDUCTED'].includes(a.status)).reduce((sum, a) => sum + a.amount, 0).toLocaleString('en-IN')}</p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-600">Deducted</p>
                      <p className="text-xl font-bold">₹{advances.filter(a => a.status === 'DEDUCTED').reduce((sum, a) => sum + a.amount, 0).toLocaleString('en-IN')}</p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-600">Pending</p>
                      <p className="text-xl font-bold">₹{advances.filter(a => ['PENDING', 'APPROVED', 'GIVEN'].includes(a.status)).reduce((sum, a) => sum + a.amount, 0).toLocaleString('en-IN')}</p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Leave Balance Tab */}
        {activeTab === 'leave' && (
          <div>
            <h2 className="text-2xl font-bold text-gray-900 mb-6">Leave Balance {new Date().getFullYear()}</h2>
            {leave.length === 0 ? (
              <p className="text-gray-600">No leave balance set</p>
            ) : (
              <div className="space-y-3">
                {leave.map((leaveType) => (
                  <div key={`${leaveType.leave_type}`} className="p-4 bg-gray-50 rounded-lg">
                    <div className="flex justify-between items-center mb-2">
                      <span className="font-semibold text-gray-900">{leaveType.leave_type}</span>
                      <span className="text-sm text-gray-600">{leaveType.used} / {leaveType.allocated} used</span>
                    </div>
                    <div className="w-full bg-gray-300 rounded-full h-2">
                      <div
                        className="bg-blue-600 h-2 rounded-full transition-all"
                        style={{ width: `${(leaveType.used / leaveType.allocated) * 100}%` }}
                      />
                    </div>
                    <p className="text-sm text-green-600 font-medium mt-2">{leaveType.remaining} days remaining</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Payroll History Tab */}
        {activeTab === 'payroll' && (
          <div>
            <h2 className="text-2xl font-bold text-gray-900 mb-6">Payroll History</h2>
            {payroll.length === 0 ? (
              <p className="text-gray-600">No payroll records</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-gray-100">
                  <tr>
                    <th className="px-4 py-2 text-left">Month</th>
                    <th className="px-4 py-2 text-right">Gross</th>
                    <th className="px-4 py-2 text-right">Deductions</th>
                    <th className="px-4 py-2 text-right">Net</th>
                    <th className="px-4 py-2 text-left">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payroll.map((record) => (
                    <tr key={record.id} className="border-b hover:bg-gray-50">
                      <td className="px-4 py-3">{record.month_year}</td>
                      <td className="px-4 py-3 text-right">₹{record.gross_salary?.toLocaleString('en-IN') || '0'}</td>
                      <td className="px-4 py-3 text-right">₹{record.total_deductions?.toLocaleString('en-IN') || '0'}</td>
                      <td className="px-4 py-3 text-right font-bold text-green-700">₹{record.net_salary?.toLocaleString('en-IN') || '0'}</td>
                      <td className="px-4 py-3"><span className={`px-2 py-1 text-xs rounded font-semibold ${
                        record.status === 'PAID' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'
                      }`}>{record.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
```

---

## PAGE 5: AttendancePage.jsx

**File**: `frontend/src/pages/AttendancePage.jsx`  
**Route**: `/attendance`  
**Purpose**: Bulk attendance entry

```jsx
import React, { useState, useEffect } from 'react';
import { staffAPI, attendanceAPI } from '../services/api';

export default function AttendancePage() {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [staff, setStaff] = useState([]);
  const [attendanceData, setAttendanceData] = useState({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchStaff();
  }, []);

  const fetchStaff = async () => {
    setLoading(true);
    try {
      const response = await staffAPI.getAll({ status: 'ACTIVE' });
      setStaff(response.data.data);
      
      // Initialize attendance data
      const initialData = {};
      response.data.data.forEach(member => {
        initialData[member.id] = { status: 'PRESENT', leave_type: '' };
      });
      setAttendanceData(initialData);
    } finally {
      setLoading(false);
    }
  };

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

    try {
      await attendanceAPI.bulkCreate({ date, staff_records: records });
      alert('Attendance saved successfully');
      fetchStaff();
    } catch (err) {
      alert(`Error: ${err.response?.data?.message}`);
    }
  };

  return (
    <div className="p-6 space-y-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Mark Attendance</h1>
          <p className="text-gray-600 text-sm mt-1">Record daily attendance for all staff</p>
        </div>
      </div>

      {/* Date Selector & Actions */}
      <div className="bg-white p-6 rounded-lg shadow-md flex justify-between items-center">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Select Date</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <button
          onClick={handleMarkAllPresent}
          className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 font-medium transition"
        >
          Mark All Present
        </button>
      </div>

      {/* Attendance Table */}
      {loading ? (
        <div className="text-center text-gray-600">Loading staff...</div>
      ) : (
        <>
          <div className="bg-white rounded-lg shadow-md overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-100 border-b">
                <tr>
                  <th className="px-6 py-3 text-left font-semibold text-gray-700">Staff</th>
                  <th className="px-6 py-3 text-left font-semibold text-gray-700">Status</th>
                  <th className="px-6 py-3 text-left font-semibold text-gray-700">Leave Type</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((member) => (
                  <tr key={member.id} className="border-b hover:bg-gray-50 transition">
                    <td className="px-6 py-4 font-medium text-gray-900">{member.name}</td>
                    <td className="px-6 py-4">
                      <select
                        value={attendanceData[member.id]?.status || 'PRESENT'}
                        onChange={(e) => handleStatusChange(member.id, e.target.value)}
                        className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                      >
                        <option value="PRESENT">Present</option>
                        <option value="ABSENT">Absent</option>
                        <option value="LATE">Late</option>
                        <option value="HALF_DAY">Half Day</option>
                        <option value="ON_LEAVE">On Leave</option>
                      </select>
                    </td>
                    <td className="px-6 py-4">
                      {attendanceData[member.id]?.status === 'ON_LEAVE' ? (
                        <select
                          value={attendanceData[member.id]?.leave_type || ''}
                          onChange={(e) => handleLeaveTypeChange(member.id, e.target.value)}
                          className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                        >
                          <option value="">Select Leave Type</option>
                          <option value="AL">Annual Leave</option>
                          <option value="MC">Medical</option>
                          <option value="UNPAID">Unpaid</option>
                        </select>
                      ) : (
                        <span className="text-gray-500">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Save Button */}
          <div className="flex justify-end gap-4">
            <button
              onClick={handleSaveAttendance}
              className="px-8 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium transition text-lg"
            >
              Save Attendance
            </button>
          </div>
        </>
      )}
    </div>
  );
}
```

---

## UPDATE: App.jsx Routes

Add these routes to your `App.jsx`:

```jsx
import PayrollDashboard from './pages/PayrollDashboard';
import PayrollBreakdown from './pages/PayrollBreakdown';
import StaffDirectory from './pages/StaffDirectory';
import StaffProfile from './pages/StaffProfile';
import AttendancePage from './pages/AttendancePage';

// In your route definitions:
<Route path="/payroll" element={<PayrollDashboard />} />
<Route path="/payroll/:month" element={<PayrollBreakdown />} />
<Route path="/staff" element={<StaffDirectory />} />
<Route path="/staff/:id" element={<StaffProfile />} />
<Route path="/attendance" element={<AttendancePage />} />
```

---

## UPDATE: Sidebar Navigation

Add to your sidebar/nav menu:

```jsx
{/* Payroll Section */}
<nav className="space-y-2 mt-8">
  <p className="text-xs font-semibold text-gray-500 uppercase">Payroll</p>
  <a href="/payroll" className="flex items-center gap-3 px-4 py-2 text-gray-700 hover:bg-blue-50 rounded-lg">
    💼 Payroll Dashboard
  </a>
  <a href="/staff" className="flex items-center gap-3 px-4 py-2 text-gray-700 hover:bg-blue-50 rounded-lg">
    👥 Staff Directory
  </a>
  <a href="/attendance" className="flex items-center gap-3 px-4 py-2 text-gray-700 hover:bg-blue-50 rounded-lg">
    📅 Attendance
  </a>
</nav>
```

---

## TESTING CHECKLIST: Phase 2

### Page Tests
- [ ] PayrollDashboard loads with month selector
- [ ] PayrollDashboard "Generate Payroll" button works
- [ ] Charts render (Trend, Breakdown)
- [ ] Quick Actions buttons navigate correctly

- [ ] PayrollBreakdown loads payroll table
- [ ] "Mark Paid" button works and creates Finance transaction
- [ ] "Approve All" button updates all records

- [ ] StaffDirectory loads staff cards
- [ ] "Add New Staff" modal works
- [ ] Search filters staff

- [ ] StaffProfile loads all 7 tabs
- [ ] Each tab displays correct data
- [ ] Navigation between tabs works

- [ ] AttendancePage loads staff list
- [ ] Status/Leave Type dropdowns work
- [ ] "Mark All Present" button works
- [ ] "Save Attendance" button saves data

### Integration Tests
- [ ] Create staff → Appears in directory
- [ ] Add OT → Shows in profile
- [ ] Mark attendance → Shows in profile
- [ ] Give advance → Shows in profile + Finance transaction
- [ ] Generate payroll → Shows in breakdown
- [ ] Mark paid → Creates Finance transaction

---

## SUCCESS CRITERIA

✅ All 5 pages render without errors  
✅ All API calls working  
✅ Data flows between pages correctly  
✅ Finance integration working (transactions visible)  
✅ Forms validate properly  
✅ Charts display correctly  
✅ Mobile responsive (grid adjustments for mobile)

---

**Ready to implement Phase 2?**

Start with **PayrollDashboard.jsx** — it's the hub. Then build the others in order.

Report back when you're done! 🎯
