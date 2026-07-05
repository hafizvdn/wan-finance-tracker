import React from 'react';
import { useTranslation } from 'react-i18next';
import { useAppContext } from '../App';

const MONTH_NAMES = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// A Year -> Month picker wired to the shared app selection (same state the top
// bar uses). Drop it on any page so the user can pick the month right there.
export default function PeriodFilter({ label }) {
  const { t } = useTranslation();
  const {
    selectedYear, setSelectedYear,
    selectedMonth, setSelectedMonth,
    availableYears = [], availableMonths = [],
  } = useAppContext();

  if (!availableYears || availableYears.length === 0) return null;

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {label && (
        <span className="text-body-sm font-semibold text-on-surface-variant">{label}</span>
      )}
      <div className="flex items-center border-2 border-outline rounded overflow-hidden bg-surface">
        <select
          value={selectedYear}
          onChange={(e) => setSelectedYear(e.target.value)}
          className="px-3 py-2 bg-surface text-on-surface text-body-sm border-r-2 border-outline focus:outline-none focus:bg-primary-container/20 cursor-pointer"
        >
          <option value="">{t('common.allYears')}</option>
          {availableYears.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>

        {selectedYear && availableMonths.length > 0 && (
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-2 bg-surface text-on-surface text-body-sm focus:outline-none focus:bg-primary-container/20 cursor-pointer"
          >
            <option value="">{t('common.allMonths')} {selectedYear}</option>
            {availableMonths.map((m) => {
              const mon = parseInt(m.split('-')[1], 10);
              return <option key={m} value={m}>{MONTH_NAMES[mon]}</option>;
            })}
          </select>
        )}
      </div>
    </div>
  );
}
