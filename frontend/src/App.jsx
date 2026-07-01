import React, { useState, useEffect, createContext, useContext } from 'react';
import { BrowserRouter, Routes, Route, NavLink, useLocation } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import UploadStatement from './pages/UploadStatement';
import TransactionsList from './pages/TransactionsList';
import Reports from './pages/Reports';
import ReconciliationPage from './pages/ReconciliationPage';
import ComparePage from './pages/ComparePage';
import PayrollDashboard from './pages/PayrollDashboard';
import PayrollBreakdown from './pages/PayrollBreakdown';
import StaffDirectory from './pages/StaffDirectory';
import StaffProfile from './pages/StaffProfile';
import AttendancePage from './pages/AttendancePage';
import SettingsPage from './pages/SettingsPage';
import LanguageToggle from './components/LanguageToggle';
import ThemeToggle from './components/ThemeToggle';
import { ThemeProvider } from './contexts/ThemeContext';
import { getDashboard, reconciliationAPI } from './services/api';

export const AppContext = createContext();

export function useAppContext() {
  return useContext(AppContext);
}

function Sidebar({ collapsed, onToggle }) {
  const location = useLocation();

  const links = [
    { to: '/', label: 'Dashboard', icon: DashboardIcon },
    { to: '/upload', label: 'Upload Statement', icon: UploadIcon },
    { to: '/transactions', label: 'Transactions', icon: ListIcon },
    { to: '/reconciliation', label: 'Reconciliation', icon: ScaleIcon },
    { to: '/compare', label: 'Compare', icon: CompareIcon },
    { to: '/reports', label: 'Reports', icon: ReportIcon },
    { divider: true },
    // Payroll section hidden — under maintenance
    // { label: 'Payroll', icon: PayrollIcon, section: true },
    // { to: '/payroll', label: 'Payroll Dashboard', icon: PayrollIcon },
    // { to: '/staff', label: 'Staff Directory', icon: StaffIcon },
    // { to: '/attendance', label: 'Attendance', icon: CalendarIcon },
    // { divider: true },
    { to: '/settings', label: 'Settings', icon: SettingsIcon },
  ];

  return (
    <aside
      className={`fixed top-0 left-0 h-screen bg-inverse-surface text-inverse-on-surface
        border-r-2 border-on-surface z-30 transition-all duration-200 flex flex-col
        ${collapsed ? 'w-[60px]' : 'w-sidebar'}`}
    >
      {/* Logo area */}
      <div className="p-4 border-b border-outline flex items-center gap-3">
        <div className="w-8 h-8 bg-primary-container flex items-center justify-center flex-shrink-0 border border-on-surface">
          <span className="text-on-primary-container font-headline text-label-bold">W</span>
        </div>
        {!collapsed && (
          <div className="overflow-hidden">
            <p className="font-headline text-sm font-bold text-inverse-on-surface tracking-tight leading-tight">
              WAN Advertising
            </p>
            <p className="text-[10px] text-dark-on-surface-variant tracking-widest uppercase">
              Finance Tracker
            </p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-4 flex flex-col gap-1 px-2 overflow-y-auto">
        {links.map((link, idx) => {
          if (link.divider) {
            return <div key={idx} className="my-2 border-t border-outline" />;
          }
          if (link.section) {
            return !collapsed && (
              <p key={idx} className="text-label-bold text-dark-on-surface-variant uppercase px-3 py-2 text-[11px] tracking-widest">
                {link.label}
              </p>
            );
          }
          return (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 text-body-md transition-all duration-100
                ${isActive
                  ? 'bg-primary-container text-on-primary-container font-semibold border border-on-surface shadow-brutal-sm-dk'
                  : 'text-dark-on-surface-variant hover:bg-dark-surface-high hover:text-inverse-on-surface'
                }
                ${collapsed ? 'justify-center' : ''}`
              }
            >
              <link.icon className="w-5 h-5 flex-shrink-0" />
              {!collapsed && <span>{link.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      {/* Collapse toggle */}
      <button
        onClick={onToggle}
        className="p-3 border-t border-outline text-dark-on-surface-variant
          hover:text-inverse-on-surface transition-colors"
      >
        {collapsed ? (
          <ChevronRightIcon className="w-5 h-5 mx-auto" />
        ) : (
          <div className="flex items-center gap-2 text-body-md">
            <ChevronLeftIcon className="w-5 h-5" />
            <span>Collapse</span>
          </div>
        )}
      </button>
    </aside>
  );
}

function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState('');
  const [availableMonths, setAvailableMonths] = useState([]);
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedStatement, setSelectedStatement] = useState('');
  const [availableStatements, setAvailableStatements] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);

  const triggerRefresh = () => setRefreshKey((k) => k + 1);

  useEffect(() => {
    getDashboard().then((res) => {
      if (res.success && res.data.available_months.length > 0) {
        setAvailableMonths(res.data.available_months);
        if (!selectedMonth) {
          setSelectedMonth(res.data.available_months[0]);
        }
      }
    }).catch(() => { });

    reconciliationAPI.getStatements().then((res) => {
      if (res.data && res.data.success) {
        setAvailableStatements(res.data.data);
      }
    }).catch(() => { });
  }, [refreshKey]);

  // Derive unique years from available months, sorted newest first
  const availableYears = [...new Set(availableMonths.map((m) => m.slice(0, 4)))].sort((a, b) => b.localeCompare(a));

  // Months filtered by selected year
  const filteredMonths = selectedYear
    ? availableMonths.filter((m) => m.startsWith(selectedYear))
    : availableMonths;

  const handleYearChange = (year) => {
    setSelectedYear(year);
    setSelectedStatement('');
    // Selecting a year defaults to "all months in that year" (month = '')
    setSelectedMonth('');
  };

  const handleStatementChange = (statementId) => {
    setSelectedStatement(statementId);
    if (statementId) {
      const stmt = availableStatements.find(s => s.id.toString() === statementId.toString());
      if (stmt && stmt.month_year) {
        setSelectedMonth(stmt.month_year);
        setSelectedYear(stmt.month_year.slice(0, 4));
      }
    }
  };

  const contextValue = {
    selectedMonth,
    setSelectedMonth,
    selectedYear,
    setSelectedYear: handleYearChange,
    availableMonths: filteredMonths,
    setAvailableMonths,
    selectedStatement,
    setSelectedStatement: handleStatementChange,
    availableStatements,
    setAvailableStatements,
    refreshKey,
    triggerRefresh,
  };

  return (
    <AppContext.Provider value={contextValue}>
      <div className="min-h-screen bg-background dark:bg-dark-background">
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />

        <main
          className={`transition-all duration-200 min-h-screen
            ${collapsed ? 'ml-[60px]' : 'ml-sidebar'}`}
        >
          {/* Top bar */}
          <header className="sticky top-0 z-20 bg-surface-bright/90 dark:bg-dark-surface/90 backdrop-blur-sm border-b-2 border-on-surface dark:border-dark-on-surface px-page py-3 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <h1 className="font-headline text-headline-sm text-on-surface">
                WAN Advertising
              </h1>
            </div>

            <div className="flex items-center gap-3">
              {/* Period filter: Year → Month (hierarchical, one visual unit) */}
              {availableYears.length > 0 && (
                <div className="flex items-center border-2 border-outline dark:border-dark-outline rounded overflow-hidden bg-surface dark:bg-dark-surface">
                  {/* Year */}
                  <select
                    value={selectedYear}
                    onChange={(e) => handleYearChange(e.target.value)}
                    className="px-3 py-2 bg-surface dark:bg-dark-surface text-on-surface dark:text-dark-on-surface text-body-sm border-r-2 border-outline dark:border-dark-outline focus:outline-none focus:bg-primary-container/20 dark:focus:bg-dark-surface-high cursor-pointer"
                  >
                    <option value="">All Years</option>
                    {availableYears.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>

                  {/* Month — only shown when a year is selected */}
                  {selectedYear && filteredMonths.length > 0 && (
                    <select
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(e.target.value)}
                      className="px-3 py-2 bg-surface dark:bg-dark-surface text-on-surface dark:text-dark-on-surface text-body-sm focus:outline-none focus:bg-primary-container/20 dark:focus:bg-dark-surface-high cursor-pointer"
                    >
                      <option value="">All {selectedYear}</option>
                      {filteredMonths.map((m) => {
                        const [, mon] = m.split('-');
                        const names = ['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
                        return <option key={m} value={m}>{names[parseInt(mon)]}</option>;
                      })}
                    </select>
                  )}
                </div>
              )}
              <ThemeToggle />
              <LanguageToggle />
            </div>
          </header>

          {/* Page content */}
          <div className="p-page">
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/upload" element={<UploadStatement />} />
              <Route path="/transactions" element={<TransactionsList />} />
              <Route path="/reconciliation" element={<ReconciliationPage />} />
              <Route path="/compare" element={<ComparePage />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/payroll" element={<PayrollDashboard />} />
              <Route path="/payroll/:month" element={<PayrollBreakdown />} />
              <Route path="/staff" element={<StaffDirectory />} />
              <Route path="/staff/:id" element={<StaffProfile />} />
              <Route path="/attendance" element={<AttendancePage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Routes>
          </div>
        </main>
      </div>
    </AppContext.Provider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AppShell />
      </BrowserRouter>
    </ThemeProvider>
  );
}

// --- Utility ---
function formatMonthLabel(my) {
  if (!my) return 'All Time';
  const [y, m] = my.split('-');
  const months = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[parseInt(m)]} ${y}`;
}

// --- Icons (inline SVG components) ---
function DashboardIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" />
    </svg>
  );
}

function UploadIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
      <polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

function ListIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" />
      <line x1="8" y1="18" x2="21" y2="18" /><line x1="3" y1="6" x2="3.01" y2="6" />
      <line x1="3" y1="12" x2="3.01" y2="12" /><line x1="3" y1="18" x2="3.01" y2="18" />
    </svg>
  );
}

function ReportIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
      <polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" /><polyline points="10 9 9 9 8 9" />
    </svg>
  );
}

function ChevronLeftIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  );
}

function ChevronRightIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

function PayrollIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2v20M2 12h20" />
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M8 8v8M16 8v8M8 16h8" />
    </svg>
  );
}

function StaffIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
    </svg>
  );
}

function CalendarIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function ScaleIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2v20M2 6h20M3 12h1M20 12h1M5 18h14M7 12v-2M9 12v-3M12 12v-4M15 12v-3M17 12v-2" />
    </svg>
  );
}

function SettingsIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" /><path d="M12 1v6m0 6v6M4.22 4.22l4.24 4.24m3.08 3.08l4.24 4.24M1 12h6m6 0h6M4.22 19.78l4.24-4.24m3.08-3.08l4.24-4.24" />
    </svg>
  );
}

function CompareIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="3" width="9" height="18" rx="1" />
      <rect x="13" y="3" width="9" height="18" rx="1" />
      <line x1="7" y1="8" x2="7" y2="16" />
      <line x1="17" y1="8" x2="17" y2="16" />
    </svg>
  );
}
