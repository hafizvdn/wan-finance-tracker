import React, { useState, useEffect, createContext, useContext } from 'react';
import { BrowserRouter, Routes, Route, NavLink, useLocation } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import UploadStatement from './pages/UploadStatement';
import TransactionsList from './pages/TransactionsList';
import Reports from './pages/Reports';
import { getDashboard } from './services/api';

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
    { to: '/reports', label: 'Reports', icon: ReportIcon },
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
      <nav className="flex-1 py-4 flex flex-col gap-1 px-2">
        {links.map((link) => (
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
        ))}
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
    }).catch(() => {});
  }, [refreshKey]);

  const contextValue = {
    selectedMonth,
    setSelectedMonth,
    availableMonths,
    setAvailableMonths,
    refreshKey,
    triggerRefresh,
  };

  return (
    <AppContext.Provider value={contextValue}>
      <div className="min-h-screen bg-background">
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />

        <main
          className={`transition-all duration-200 min-h-screen
            ${collapsed ? 'ml-[60px]' : 'ml-sidebar'}`}
        >
          {/* Top bar */}
          <header className="sticky top-0 z-20 bg-surface-bright/90 backdrop-blur-sm border-b-2 border-on-surface px-page py-3 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <h1 className="font-headline text-headline-sm text-on-surface">
                WAN Advertising
              </h1>
            </div>

            <div className="flex items-center gap-3">
              {availableMonths.length > 0 && (
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="select-field w-auto text-body-md"
                >
                  <option value="">All Time</option>
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {formatMonthLabel(m)}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </header>

          {/* Page content */}
          <div className="p-page">
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/upload" element={<UploadStatement />} />
              <Route path="/transactions" element={<TransactionsList />} />
              <Route path="/reports" element={<Reports />} />
            </Routes>
          </div>
        </main>
      </div>
    </AppContext.Provider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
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
