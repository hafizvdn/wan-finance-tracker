# AGENT: Add Multi-Language Support (BM & English)
## Staff Payroll Management Module - RM Currency Only

**Objective**: Implement language toggle between Bahasa Melayu (BM) and English. Currency is **RM only** for both languages.

**Timeline**: 2-3 hours  
**Complexity**: Medium  
**Dependencies**: react-i18next (npm library)

---

## STEP 1: Install Dependencies

```bash
npm install i18next react-i18next i18next-browser-languagedetector
```

---

## STEP 2: Create Translation Files

Create this folder structure:
```
frontend/src/
├── locales/
│   ├── en/
│   │   └── translation.json
│   └── bm/
│       └── translation.json
```

### FILE: `frontend/src/locales/en/translation.json`

```json
{
  "nav": {
    "payroll": "Payroll",
    "staff": "Staff",
    "attendance": "Attendance",
    "finance": "Finance"
  },
  "common": {
    "save": "Save",
    "cancel": "Cancel",
    "delete": "Delete",
    "edit": "Edit",
    "back": "Back",
    "search": "Search",
    "filter": "Filter",
    "export": "Export",
    "import": "Import",
    "loading": "Loading...",
    "error": "Error",
    "success": "Success",
    "warning": "Warning",
    "confirm": "Are you sure?",
    "total": "Total",
    "status": "Status",
    "action": "Action",
    "active": "Active",
    "inactive": "Inactive",
    "month": "Month",
    "year": "Year",
    "date": "Date",
    "amount": "Amount",
    "days": "Days",
    "hours": "Hours"
  },
  "payrollDashboard": {
    "title": "Payroll Dashboard",
    "subtitle": "Manage and monitor staff salaries",
    "totalStaff": "Total Staff",
    "grossPayroll": "Gross Payroll",
    "totalDeductions": "Total Deductions",
    "netPayroll": "Net Payroll",
    "status": "Status",
    "paid": "Paid",
    "unpaid": "Unpaid",
    "monthlyTrend": "Monthly Trend (Last 3 Months)",
    "deductionBreakdown": "Deduction Breakdown",
    "overtime": "Overtime",
    "absences": "Absences",
    "advances": "Advances",
    "halfDays": "Half Days",
    "generatePayroll": "Generate Payroll",
    "viewBreakdown": "View Breakdown",
    "manageSalaries": "Manage Salaries",
    "recordAttendance": "Record Attendance",
    "exportReport": "Export Report",
    "quickActions": "Quick Actions"
  },
  "payrollBreakdown": {
    "title": "Payroll Breakdown",
    "subtitle": "Monthly payroll details",
    "month": "Month",
    "staffName": "Staff Name",
    "base": "Base",
    "ot": "OT",
    "allowances": "Allowances",
    "absences": "Absences",
    "advances": "Advances",
    "halfDays": "Half Days",
    "other": "Other",
    "gross": "Gross",
    "deductions": "Deductions",
    "net": "Net",
    "status": "Status",
    "action": "Action",
    "markPaid": "Mark Paid",
    "approveAll": "Approve All",
    "markAllPaid": "Mark All Paid",
    "paymentDate": "Payment Date",
    "paymentMethod": "Payment Method",
    "bankTransfer": "Bank Transfer",
    "cash": "Cash",
    "cheque": "Cheque",
    "totalGross": "Total Gross",
    "totalNet": "Total Net Payable",
    "summary": "Summary",
    "approvalConfirm": "Approve payroll for all staff?",
    "paymentConfirm": "Mark as PAID?",
    "paymentSuccess": "Payroll marked as PAID",
    "paymentError": "Error marking as paid"
  },
  "staffDirectory": {
    "title": "Staff Directory",
    "subtitle": "Manage employee profiles and salaries",
    "addNewStaff": "Add New Staff",
    "viewProfile": "View Profile",
    "addOT": "Add OT",
    "baseSalary": "Base Salary",
    "searchPlaceholder": "Search by name, ID, or email...",
    "noStaffFound": "No staff found",
    "modalTitle": "Add New Staff",
    "employeeId": "Employee ID",
    "fullName": "Full Name",
    "position": "Position",
    "department": "Department",
    "email": "Email",
    "phone": "Phone",
    "required": "Required",
    "create": "Create Staff",
    "staffCreated": "Staff created successfully",
    "staffCreatedError": "Error creating staff"
  },
  "staffProfile": {
    "title": "Staff Profile",
    "subtitle": "Employee information and history",
    "personalInfo": "Personal Info",
    "employmentInfo": "Employment",
    "attendanceLog": "Attendance",
    "overtimeLog": "Overtime",
    "advancesLedger": "Advances",
    "leaveBalance": "Leave Balance",
    "payrollHistory": "Payroll History",
    "name": "Name",
    "employeeId": "Employee ID",
    "icNumber": "IC Number",
    "email": "Email",
    "phone": "Phone",
    "address": "Address",
    "emergencyContact": "Emergency Contact",
    "position": "Position",
    "department": "Department",
    "joinDate": "Join Date",
    "baseSalary": "Base Salary",
    "status": "Status",
    "bankAccount": "Bank Account",
    "checkIn": "Check In",
    "checkOut": "Check Out",
    "leaveType": "Leave Type",
    "attendanceStatus": "Status",
    "dateRequested": "Date Requested",
    "dateGiven": "Date Given",
    "otAmount": "OT Amount",
    "multiplier": "Multiplier",
    "totalOT": "Total OT",
    "totalGiven": "Total Given",
    "deducted": "Deducted",
    "pending": "Pending",
    "allocated": "Allocated",
    "used": "Used",
    "remaining": "Remaining",
    "daysRemaining": "days remaining",
    "payrollMonth": "Month",
    "payrollGross": "Gross",
    "payrollNet": "Net",
    "payrollStatus": "Status"
  },
  "attendancePage": {
    "title": "Mark Attendance",
    "subtitle": "Record daily attendance for all staff",
    "selectDate": "Select Date",
    "markAllPresent": "Mark All Present",
    "saveAttendance": "Save Attendance",
    "present": "Present",
    "absent": "Absent",
    "late": "Late",
    "halfDay": "Half Day",
    "onLeave": "On Leave",
    "selectLeaveType": "Select Leave Type",
    "annualLeave": "Annual Leave",
    "medical": "Medical",
    "unpaid": "Unpaid",
    "attendanceSaved": "Attendance saved successfully",
    "attendanceError": "Error saving attendance",
    "noStaffFound": "No staff found",
    "loadingStaff": "Loading staff..."
  },
  "statuses": {
    "draft": "Draft",
    "calculated": "Calculated",
    "approved": "Approved",
    "paid": "Paid",
    "pending": "Pending",
    "given": "Given",
    "deducted": "Deducted",
    "active": "Active",
    "inactive": "Inactive"
  }
}
```

### FILE: `frontend/src/locales/bm/translation.json`

```json
{
  "nav": {
    "payroll": "Gaji",
    "staff": "Kakitangan",
    "attendance": "Kehadiran",
    "finance": "Kewangan"
  },
  "common": {
    "save": "Simpan",
    "cancel": "Batal",
    "delete": "Padam",
    "edit": "Ubah",
    "back": "Kembali",
    "search": "Cari",
    "filter": "Tapisan",
    "export": "Eksport",
    "import": "Import",
    "loading": "Sedang memuatkan...",
    "error": "Ralat",
    "success": "Berjaya",
    "warning": "Amaran",
    "confirm": "Adakah anda pasti?",
    "total": "Jumlah",
    "status": "Status",
    "action": "Tindakan",
    "active": "Aktif",
    "inactive": "Tidak Aktif",
    "month": "Bulan",
    "year": "Tahun",
    "date": "Tarikh",
    "amount": "Jumlah",
    "days": "Hari",
    "hours": "Jam"
  },
  "payrollDashboard": {
    "title": "Papan Pemuka Gaji",
    "subtitle": "Urus dan pantau gaji kakitangan",
    "totalStaff": "Jumlah Kakitangan",
    "grossPayroll": "Gaji Kasar",
    "totalDeductions": "Jumlah Potongan",
    "netPayroll": "Gaji Bersih",
    "status": "Status",
    "paid": "Dibayar",
    "unpaid": "Belum Dibayar",
    "monthlyTrend": "Aliran Bulanan (3 Bulan Terakhir)",
    "deductionBreakdown": "Pecahan Potongan",
    "overtime": "Kerja Lebih Masa",
    "absences": "Ketidakhadiran",
    "advances": "Pendahuluan",
    "halfDays": "Separuh Hari",
    "generatePayroll": "Jana Gaji",
    "viewBreakdown": "Lihat Pecahan",
    "manageSalaries": "Urus Gaji",
    "recordAttendance": "Rekod Kehadiran",
    "exportReport": "Eksport Laporan",
    "quickActions": "Tindakan Pantas"
  },
  "payrollBreakdown": {
    "title": "Pecahan Gaji",
    "subtitle": "Butiran gaji bulanan",
    "month": "Bulan",
    "staffName": "Nama Kakitangan",
    "base": "Asas",
    "ot": "KLM",
    "allowances": "Elaun",
    "absences": "Ketidakhadiran",
    "advances": "Pendahuluan",
    "halfDays": "Separuh Hari",
    "other": "Lain-lain",
    "gross": "Kasar",
    "deductions": "Potongan",
    "net": "Bersih",
    "status": "Status",
    "action": "Tindakan",
    "markPaid": "Tandai Dibayar",
    "approveAll": "Setujui Semua",
    "markAllPaid": "Tandai Semua Dibayar",
    "paymentDate": "Tarikh Pembayaran",
    "paymentMethod": "Kaedah Pembayaran",
    "bankTransfer": "Pindahan Bank",
    "cash": "Tunai",
    "cheque": "Cek",
    "totalGross": "Jumlah Kasar",
    "totalNet": "Jumlah Bersih Perlu Dibayar",
    "summary": "Ringkasan",
    "approvalConfirm": "Setujui gaji untuk semua kakitangan?",
    "paymentConfirm": "Tandai sebagai DIBAYAR?",
    "paymentSuccess": "Gaji ditandai sebagai DIBAYAR",
    "paymentError": "Ralat menandai sebagai dibayar"
  },
  "staffDirectory": {
    "title": "Direktori Kakitangan",
    "subtitle": "Urus profil pekerja dan gaji",
    "addNewStaff": "Tambah Kakitangan Baru",
    "viewProfile": "Lihat Profil",
    "addOT": "Tambah KLM",
    "baseSalary": "Gaji Asas",
    "searchPlaceholder": "Cari mengikut nama, ID, atau e-mel...",
    "noStaffFound": "Tiada kakitangan dijumpai",
    "modalTitle": "Tambah Kakitangan Baru",
    "employeeId": "ID Pekerja",
    "fullName": "Nama Penuh",
    "position": "Jawatan",
    "department": "Jabatan",
    "email": "E-mel",
    "phone": "Telefon",
    "required": "Diperlukan",
    "create": "Cipta Kakitangan",
    "staffCreated": "Kakitangan berjaya dicipta",
    "staffCreatedError": "Ralat mencipta kakitangan"
  },
  "staffProfile": {
    "title": "Profil Kakitangan",
    "subtitle": "Maklumat pekerja dan sejarah",
    "personalInfo": "Maklumat Peribadi",
    "employmentInfo": "Pekerjaan",
    "attendanceLog": "Kehadiran",
    "overtimeLog": "Kerja Lebih Masa",
    "advancesLedger": "Pendahuluan",
    "leaveBalance": "Baki Cuti",
    "payrollHistory": "Sejarah Gaji",
    "name": "Nama",
    "employeeId": "ID Pekerja",
    "icNumber": "Nombor IC",
    "email": "E-mel",
    "phone": "Telefon",
    "address": "Alamat",
    "emergencyContact": "Kenalan Kecemasan",
    "position": "Jawatan",
    "department": "Jabatan",
    "joinDate": "Tarikh Menyertai",
    "baseSalary": "Gaji Asas",
    "status": "Status",
    "bankAccount": "Akaun Bank",
    "checkIn": "Log Masuk",
    "checkOut": "Log Keluar",
    "leaveType": "Jenis Cuti",
    "attendanceStatus": "Status",
    "dateRequested": "Tarikh Diminta",
    "dateGiven": "Tarikh Diberi",
    "otAmount": "Jumlah KLM",
    "multiplier": "Pengganda",
    "totalOT": "Jumlah KLM",
    "totalGiven": "Jumlah Diberi",
    "deducted": "Dipotong",
    "pending": "Menunggu",
    "allocated": "Diperuntukkan",
    "used": "Digunakan",
    "remaining": "Baki",
    "daysRemaining": "hari baki",
    "payrollMonth": "Bulan",
    "payrollGross": "Kasar",
    "payrollNet": "Bersih",
    "payrollStatus": "Status"
  },
  "attendancePage": {
    "title": "Tandai Kehadiran",
    "subtitle": "Rekod kehadiran harian untuk semua kakitangan",
    "selectDate": "Pilih Tarikh",
    "markAllPresent": "Tandai Semua Hadir",
    "saveAttendance": "Simpan Kehadiran",
    "present": "Hadir",
    "absent": "Tidak Hadir",
    "late": "Lewat",
    "halfDay": "Separuh Hari",
    "onLeave": "Dalam Cuti",
    "selectLeaveType": "Pilih Jenis Cuti",
    "annualLeave": "Cuti Tahunan",
    "medical": "Perubatan",
    "unpaid": "Tidak Berbayar",
    "attendanceSaved": "Kehadiran berjaya disimpan",
    "attendanceError": "Ralat menyimpan kehadiran",
    "noStaffFound": "Tiada kakitangan dijumpai",
    "loadingStaff": "Sedang memuatkan kakitangan..."
  },
  "statuses": {
    "draft": "Draf",
    "calculated": "Dikira",
    "approved": "Diluluskan",
    "paid": "Dibayar",
    "pending": "Menunggu",
    "given": "Diberi",
    "deducted": "Dipotong",
    "active": "Aktif",
    "inactive": "Tidak Aktif"
  }
}
```

---

## STEP 3: Initialize i18n

### FILE: `frontend/src/i18n.js` (New)

```javascript
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import enTranslation from './locales/en/translation.json';
import bmTranslation from './locales/bm/translation.json';

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: {
        translation: enTranslation,
      },
      bm: {
        translation: bmTranslation,
      },
    },
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  });

export default i18n;
```

---

## STEP 4: Import i18n in Main App

### FILE: `frontend/src/main.jsx` (Modify)

Add at the **very top** of the file:

```javascript
import './i18n'; // Add this line first, before anything else

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

---

## STEP 5: Create Language Toggle Component

### FILE: `frontend/src/components/LanguageToggle.jsx` (New)

```jsx
import React from 'react';
import { useTranslation } from 'react-i18next';

export default function LanguageToggle() {
  const { i18n } = useTranslation();

  const toggleLanguage = () => {
    const newLanguage = i18n.language === 'en' ? 'bm' : 'en';
    i18n.changeLanguage(newLanguage);
    localStorage.setItem('language', newLanguage);
  };

  return (
    <button
      onClick={toggleLanguage}
      className="flex items-center gap-2 px-4 py-2 bg-gray-200 hover:bg-gray-300 rounded-lg transition text-sm font-medium"
      title={`Switch to ${i18n.language === 'en' ? 'Bahasa Melayu' : 'English'}`}
    >
      <span className="text-lg">
        {i18n.language === 'en' ? '🇬🇧 EN' : '🇲🇾 BM'}
      </span>
    </button>
  );
}
```

---

## STEP 6: Add Toggle to Navbar

### FILE: `frontend/src/components/Navbar.jsx` (Modify)

Add the LanguageToggle component to your navbar:

```jsx
import { useTranslation } from 'react-i18next';
import LanguageToggle from './LanguageToggle';

export default function Navbar() {
  const { t } = useTranslation();

  return (
    <nav className="bg-white shadow-md p-4 flex justify-between items-center">
      <h1 className="text-xl font-bold">{t('nav.payroll')}</h1>
      
      <div className="flex gap-4 items-center">
        {/* Other nav items */}
        <LanguageToggle />
      </div>
    </nav>
  );
}
```

---

## STEP 7: Create Currency Formatting Utility

### FILE: `frontend/src/utils/currency.js` (New)

```javascript
// RM currency formatting for both languages
export function formatCurrency(amount) {
  return `RM${amount.toLocaleString('en-MY', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

export function formatNumber(amount) {
  return amount.toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
```

Usage in components:
```jsx
import { formatCurrency } from '../utils/currency';

<p className="text-lg font-bold">{formatCurrency(data.base_salary)}</p>
```

---

## STEP 8: Update All Components to Use Translations

### EXAMPLE 1: PayrollDashboard.jsx

Replace all hardcoded strings with `t()` function:

```jsx
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '../utils/currency';

export default function PayrollDashboard() {
  const { t } = useTranslation();
  
  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-3xl font-bold">{t('payrollDashboard.title')}</h1>
        <p className="text-gray-600">{t('payrollDashboard.subtitle')}</p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-5 gap-4">
        <div>
          <p className="text-gray-600 text-sm">{t('payrollDashboard.totalStaff')}</p>
          <p className="text-3xl font-bold">{data.total_staff}</p>
        </div>
        
        <div>
          <p className="text-gray-600 text-sm">{t('payrollDashboard.grossPayroll')}</p>
          <p className="text-3xl font-bold">{formatCurrency(data.total_gross_payroll)}</p>
        </div>
        
        {/* ... more cards ... */}
      </div>

      {/* Buttons */}
      <button className="px-6 py-2 bg-blue-600 text-white rounded-lg">
        {t('payrollDashboard.generatePayroll')}
      </button>
    </div>
  );
}
```

### EXAMPLE 2: StaffDirectory.jsx

```jsx
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '../utils/currency';

export default function StaffDirectory() {
  const { t } = useTranslation();

  return (
    <div>
      <h1>{t('staffDirectory.title')}</h1>
      <p>{t('staffDirectory.subtitle')}</p>
      
      <input
        placeholder={t('staffDirectory.searchPlaceholder')}
        // ...
      />

      <button>{t('staffDirectory.addNewStaff')}</button>

      {staff.length === 0 && (
        <p>{t('staffDirectory.noStaffFound')}</p>
      )}

      {/* Staff cards */}
      {staff.map((member) => (
        <div key={member.id}>
          <h3>{member.name}</h3>
          <p>{formatCurrency(member.base_salary)}</p>
        </div>
      ))}
    </div>
  );
}
```

### EXAMPLE 3: PayrollBreakdown.jsx

```jsx
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '../utils/currency';

export default function PayrollBreakdown() {
  const { t } = useTranslation();

  return (
    <div>
      <h1>{t('payrollBreakdown.title')}</h1>
      
      <table>
        <thead>
          <tr>
            <th>{t('payrollBreakdown.staffName')}</th>
            <th>{t('payrollBreakdown.base')}</th>
            <th>{t('payrollBreakdown.ot')}</th>
            <th>{t('payrollBreakdown.gross')}</th>
            <th>{t('payrollBreakdown.net')}</th>
            <th>{t('payrollBreakdown.status')}</th>
          </tr>
        </thead>
        <tbody>
          {payrolls.map((payroll) => (
            <tr key={payroll.id}>
              <td>{payroll.staff_name}</td>
              <td>{formatCurrency(payroll.base_salary)}</td>
              <td>{formatCurrency(payroll.total_overtime)}</td>
              <td>{formatCurrency(payroll.gross_salary)}</td>
              <td className="font-bold text-green-700">{formatCurrency(payroll.net_salary)}</td>
              <td><StatusBadge status={payroll.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>

      <button>{t('payrollBreakdown.approveAll')}</button>
    </div>
  );
}
```

---

## STEP 9: Update Status Badge Component

### FILE: `frontend/src/components/StatusBadge.jsx` (New)

```jsx
import { useTranslation } from 'react-i18next';

export default function StatusBadge({ status }) {
  const { t } = useTranslation();

  const colors = {
    DRAFT: 'bg-gray-100 text-gray-800',
    CALCULATED: 'bg-blue-100 text-blue-800',
    APPROVED: 'bg-green-100 text-green-800',
    PAID: 'bg-purple-100 text-purple-800',
    PENDING: 'bg-yellow-100 text-yellow-800',
    GIVEN: 'bg-green-100 text-green-800',
    DEDUCTED: 'bg-blue-100 text-blue-800',
    ACTIVE: 'bg-green-100 text-green-800',
    INACTIVE: 'bg-red-100 text-red-800',
  };

  return (
    <span className={`inline-block px-3 py-1 rounded-full text-xs font-semibold ${colors[status]}`}>
      {t(`statuses.${status.toLowerCase()}`)}
    </span>
  );
}
```

---

## STEP 10: Update All Components to Use Translations

**Checklist of pages to update:**

- [ ] `PayrollDashboard.jsx` — Replace all strings with `t()` calls
- [ ] `PayrollBreakdown.jsx` — All labels, buttons, messages
- [ ] `StaffDirectory.jsx` — All labels, placeholders, modals
- [ ] `StaffProfile.jsx` — All 7 tab titles, field labels, status badges
- [ ] `AttendancePage.jsx` — All labels, status options, messages

**Pattern to follow:**

```jsx
// Before
<h1>Total Payroll</h1>
<p>No data available</p>
<button>Generate Payroll</button>
<p>RM15,000</p>

// After
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '../utils/currency';

const { t } = useTranslation();

<h1>{t('payrollDashboard.title')}</h1>
<p>{t('common.loading')}</p>
<button>{t('payrollDashboard.generatePayroll')}</button>
<p>{formatCurrency(15000)}</p>
```

---

## STEP 11: Handle Dynamic Error Messages

For API error messages and alerts:

```jsx
const { t } = useTranslation();

try {
  await payrollAPI.generate({ month_year: month });
  alert(t('payrollDashboard.successMessage'));
} catch (err) {
  alert(t('common.error') + ': ' + err.response?.data?.message);
}
```

---

## STEP 12: Persist Language Selection

Language choice is already saved in localStorage in the LanguageToggle component:

```jsx
localStorage.setItem('language', newLanguage);
```

i18next automatically detects and loads the saved language on next visit. ✅

---

## TESTING CHECKLIST

- [ ] Toggle between English and Bahasa Melayu (button in navbar)
- [ ] All page titles change language
- [ ] All button labels change language
- [ ] All table headers change language
- [ ] All form labels change language
- [ ] Status badges translate correctly
- [ ] Currency always shows as RM (never changes)
- [ ] Numbers format as RM format (e.g., RM15,000)
- [ ] Language selection persists after refresh
- [ ] Modal titles and placeholders translate
- [ ] Error messages translate
- [ ] All 5 pages fully translated
- [ ] Test on mobile (button accessible, text readable)

---

## QUICK REFERENCE: Translation Keys

Use these keys throughout your components:

```javascript
// Dashboard
t('payrollDashboard.title')
t('payrollDashboard.generatePayroll')
t('payrollDashboard.totalStaff')

// Breakdown
t('payrollBreakdown.title')
t('payrollBreakdown.markPaid')
t('payrollBreakdown.approveAll')

// Staff
t('staffDirectory.title')
t('staffDirectory.addNewStaff')
t('staffProfile.title')

// Attendance
t('attendancePage.title')
t('attendancePage.markAllPresent')

// Common
t('common.save')
t('common.cancel')
t('common.loading')
t('statuses.paid')

// Currency - Always use formatCurrency utility
formatCurrency(15000) // Always outputs "RM15,000"
```

---

## IMPLEMENTATION CHECKLIST

- [ ] Install i18next and react-i18next
- [ ] Create locales/en/translation.json
- [ ] Create locales/bm/translation.json
- [ ] Create i18n.js configuration
- [ ] Import i18n in main.jsx
- [ ] Create LanguageToggle.jsx component
- [ ] Add LanguageToggle to navbar
- [ ] Create currency utility functions
- [ ] Update PayrollDashboard.jsx
- [ ] Update PayrollBreakdown.jsx
- [ ] Update StaffDirectory.jsx
- [ ] Update StaffProfile.jsx (all 7 tabs)
- [ ] Update AttendancePage.jsx
- [ ] Create StatusBadge.jsx component
- [ ] Test all pages in both languages
- [ ] Test language persistence
- [ ] Test currency formatting (always RM)
- [ ] Test on mobile devices

---

## COMMON ISSUES & SOLUTIONS

**Issue: Translations not showing (blank text)**
```
Solution: Check that i18n is imported in main.jsx BEFORE creating React root
```

**Issue: Language doesn't persist**
```
Solution: Check localStorage in browser DevTools
Clear localStorage, reload, toggle language
```

**Issue: Currency showing as RM but formatting wrong**
```
Solution: Use formatCurrency() utility function, not hardcoded RM
formatCurrency(15000) outputs "RM15,000" correctly
```

**Issue: Some strings still in English**
```
Solution: Search component files for hardcoded strings
Replace with t('key') calls
```

**Issue: BM text displays but keys don't match**
```
Solution: Check translation.json for typos in key names
Make sure camelCase is consistent
```

---

## TOTAL TIME ESTIMATE

- Installation & Setup: 20 min
- Create translation files: 30 min
- Update 5 pages + utilities: 60 min
- Testing: 20 min
- **Total: ~2-3 hours**

---

## RESULT

When complete, users can:

✅ Click language toggle button (🇬🇧 EN / 🇲🇾 BM)  
✅ See entire UI change language instantly  
✅ Language choice persists on next visit  
✅ Currency always displays as RM (no switching)  
✅ Number formatting correct (RM15,000 format)  
✅ All validation messages translate  
✅ All error messages translate  

Your payroll system will now be **fully bilingual** with **consistent Malaysian currency** 🇲🇾

---

Ready to implement? Let me know when it's done!
