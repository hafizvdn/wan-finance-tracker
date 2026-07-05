import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 60000,
});

// --- Statements ---
export async function uploadStatement(file, bankType = 'PUBLIC_BANK', queryParam = '') {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('bank_type', bankType);

  const url = `/api/statements/upload${queryParam}`;
  const res = await axios.post(url, formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  });
  return res.data;
}

export async function getStatements() {
  const res = await api.get('/statements');
  return res.data;
}

export async function deleteStatement(id) {
  const res = await api.delete(`/statements/${id}`);
  return res.data;
}

// --- Transactions ---
export async function getTransactions(params = {}) {
  const res = await api.get('/transactions', { params });
  return res.data;
}

export async function getTransaction(id) {
  const res = await api.get(`/transactions/${id}`);
  return res.data;
}

export async function getTransactionStats(params = {}) {
  const res = await api.get('/transactions/stats', { params });
  return res.data;
}

export async function updateTransaction(id, data) {
  const res = await api.put(`/transactions/${id}`, data);
  return res.data;
}

export async function bulkCategorize(transactionIds, categoryId) {
  const res = await api.put('/transactions/bulk/categorize', {
    transaction_ids: transactionIds,
    category_id: categoryId,
  });
  return res.data;
}

export async function deleteTransaction(id) {
  const res = await api.delete(`/transactions/${id}`);
  return res.data;
}

export async function restoreTransaction(id) {
  const res = await api.post(`/transactions/${id}/restore`);
  return res.data;
}

export async function bulkDeleteTransactions(transactionIds) {
  const res = await api.post('/transactions/bulk/delete', {
    transaction_ids: transactionIds,
  });
  return res.data;
}

// --- Categories ---
export async function getCategories() {
  const res = await api.get('/categories');
  return res.data;
}

export async function createCategory(data) {
  const res = await api.post('/categories', data);
  return res.data;
}

export async function updateCategory(id, data) {
  const res = await api.put(`/categories/${id}`, data);
  return res.data;
}

export async function deleteCategory(id) {
  const res = await api.delete(`/categories/${id}`);
  return res.data;
}

export async function getCategoryRules() {
  const res = await api.get('/categories/rules');
  return res.data;
}

export async function createCategoryRule(data) {
  const res = await api.post('/categories/rules', data);
  return res.data;
}

export async function updateCategoryRule(id, data) {
  const res = await api.put(`/categories/rules/${id}`, data);
  return res.data;
}

export async function deleteCategoryRule(id) {
  const res = await api.delete(`/categories/rules/${id}`);
  return res.data;
}

// --- Dashboard ---
export async function getDashboard(monthYear, year, statementId) {
  const params = {};
  if (statementId) params.statement_id = statementId;
  else if (monthYear) params.month_year = monthYear;
  else if (year) params.year = year;
  const res = await api.get('/dashboard', { params });
  return res.data;
}

// --- Reports ---
export async function generatePDFReport(monthYear) {
  const res = await api.post('/reports/pdf', { month_year: monthYear }, {
    responseType: 'blob',
  });
  const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `WAN_Advertising_Report_${monthYear || 'all'}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export async function generateExcelReport(monthYear) {
  const res = await api.post('/reports/excel', { month_year: monthYear }, {
    responseType: 'blob',
  });
  const url = window.URL.createObjectURL(new Blob([res.data]));
  const link = document.createElement('a');
  link.href = url;
  link.download = `WAN_Advertising_Report_${monthYear || 'all'}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

// ========== PAYROLL MODULE ==========

// --- Staff ---
export async function getStaffList(params = {}) {
  const res = await api.get('/payroll/staff', { params });
  return res.data;
}
export async function getStaff(id) {
  const res = await api.get(`/payroll/staff/${id}`);
  return res.data;
}
export async function createStaff(data) {
  const res = await api.post('/payroll/staff', data);
  return res.data;
}
export async function updateStaff(id, data) {
  const res = await api.put(`/payroll/staff/${id}`, data);
  return res.data;
}
export async function deleteStaff(id) {
  const res = await api.delete(`/payroll/staff/${id}`);
  return res.data;
}

// --- Attendance ---
export async function recordAttendance(data) {
  const res = await api.post('/payroll/attendance', data);
  return res.data;
}
export async function bulkRecordAttendance(data) {
  const res = await api.post('/payroll/attendance/bulk', data);
  return res.data;
}
export async function getAttendance(params = {}) {
  const res = await api.get('/payroll/attendance', { params });
  return res.data;
}
export async function updateAttendance(id, data) {
  const res = await api.put(`/payroll/attendance/${id}`, data);
  return res.data;
}
export async function deleteAttendance(id) {
  const res = await api.delete(`/payroll/attendance/${id}`);
  return res.data;
}

// --- Overtime ---
export async function recordOvertime(data) {
  const res = await api.post('/payroll/overtime', data);
  return res.data;
}
export async function getOvertime(params = {}) {
  const res = await api.get('/payroll/overtime', { params });
  return res.data;
}
export async function updateOvertime(id, data) {
  const res = await api.put(`/payroll/overtime/${id}`, data);
  return res.data;
}
export async function deleteOvertime(id) {
  const res = await api.delete(`/payroll/overtime/${id}`);
  return res.data;
}

// --- Advances ---
export async function createAdvance(data) {
  const res = await api.post('/payroll/advances', data);
  return res.data;
}
export async function getAdvances(params = {}) {
  const res = await api.get('/payroll/advances', { params });
  return res.data;
}
export async function updateAdvance(id, data) {
  const res = await api.put(`/payroll/advances/${id}`, data);
  return res.data;
}

// --- Payroll ---
export async function getPayrollDashboard(month) {
  const params = month ? { month } : {};
  const res = await api.get('/payroll/dashboard', { params });
  return res.data;
}
export async function generatePayroll(data) {
  const res = await api.post('/payroll/generate', data);
  return res.data;
}
export async function getPayrollRecords(params = {}) {
  const res = await api.get('/payroll/records', { params });
  return res.data;
}
export async function getPayrollRecord(id) {
  const res = await api.get(`/payroll/records/${id}`);
  return res.data;
}
export async function updatePayrollRecord(id, data) {
  const res = await api.put(`/payroll/records/${id}`, data);
  return res.data;
}
export async function markPayrollPaid(id, data) {
  const res = await api.post(`/payroll/records/${id}/mark-paid`, data);
  return res.data;
}

// --- Payroll Config ---
export async function getPayrollConfig(month) {
  const params = month ? { month } : {};
  const res = await api.get('/payroll/config', { params });
  return res.data;
}
export async function savePayrollConfig(data) {
  const res = await api.post('/payroll/config', data);
  return res.data;
}

// --- Leave ---
export async function getLeaveBalance(staffId, year) {
  const res = await api.get(`/payroll/leave/${staffId}/${year}`);
  return res.data;
}
export async function setLeaveAllocation(staffId, data) {
  const res = await api.post(`/payroll/leave/${staffId}`, data);
  return res.data;
}

// ===== PAYROLL API OBJECT (for use in new pages) =====
export const payrollAPI = {
  // Dashboard
  getDashboard: (params) => api.get('/payroll/dashboard', { params }),
  generate: (data) => api.post('/payroll/generate', data),

  // Records
  getRecords: (params) => api.get('/payroll/records', { params }),
  getRecordById: (id) => api.get(`/payroll/records/${id}`),
  updateRecord: (id, data) => api.put(`/payroll/records/${id}`, data),
  markAsPaid: (id, data) => api.post(`/payroll/records/${id}/mark-paid`, data),

  // Config
  getConfig: (params) => api.get('/payroll/config', { params }),
  setConfig: (data) => api.post('/payroll/config', data),

  // Leave
  getLeaveBalance: (staffId, year) => api.get(`/payroll/leave/${staffId}/${year}`),
  setLeaveAllocation: (staffId, data) => api.post(`/payroll/leave/${staffId}`, data),
};

// ===== STAFF API OBJECT =====
export const staffAPI = {
  getAll: (params) => api.get('/payroll/staff', { params }),
  getById: (id) => api.get(`/payroll/staff/${id}`),
  create: (data) => api.post('/payroll/staff', data),
  update: (id, data) => api.put(`/payroll/staff/${id}`, data),
  delete: (id) => api.delete(`/payroll/staff/${id}`),
};

// ===== ATTENDANCE API OBJECT =====
export const attendanceAPI = {
  create: (data) => api.post('/payroll/attendance', data),
  bulkCreate: (data) => api.post('/payroll/attendance/bulk', data),
  getAll: (params) => api.get('/payroll/attendance', { params }),
  getByDate: (date) => api.get('/payroll/attendance', { params: { date } }),
  getSummary: (params) => api.get('/payroll/attendance/summary', { params }),
  update: (id, data) => api.put(`/payroll/attendance/${id}`, data),
  delete: (id) => api.delete(`/payroll/attendance/${id}`),
};

// ===== OVERTIME API OBJECT =====
export const overtimeAPI = {
  create: (data) => api.post('/payroll/overtime', data),
  getAll: (params) => api.get('/payroll/overtime', { params }),
  update: (id, data) => api.put(`/payroll/overtime/${id}`, data),
  delete: (id) => api.delete(`/payroll/overtime/${id}`),
};

// ===== ADVANCES API OBJECT =====
export const advancesAPI = {
  create: (data) => api.post('/payroll/advances', data),
  getAll: (params) => api.get('/payroll/advances', { params }),
  update: (id, data) => api.put(`/payroll/advances/${id}`, data),
};

// ===== STATEMENTS API OBJECT =====
export const statementsAPI = {
  getAll: (params) => api.get('/statements', { params }),
  getById: (id) => api.get(`/statements/${id}`),
  delete: (id) => api.delete(`/statements/${id}`),
  reparse: (id) => api.post(`/statements/${id}/reparse`),
};

// ===== RECONCILIATION API OBJECT =====
export const reconciliationAPI = {
  validate: (statementId) => api.get('/reconciliation/validate', { params: { statement_id: statementId } }),
  getStatements: (params) => api.get('/reconciliation/statements', { params }),
  getStatusAll: () => api.get('/reconciliation/status-all'),
};

export default api;