import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 60000,
});

// --- Statements ---
export async function uploadStatement(file, bankType = 'PUBLIC_BANK') {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('bank_type', bankType);

  const res = await axios.post('/api/statements/upload', formData, {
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

// --- Dashboard ---
export async function getDashboard(monthYear) {
  const params = monthYear ? { month_year: monthYear } : {};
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

export default api;