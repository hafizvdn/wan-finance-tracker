import React from 'react';
import { useTranslation } from 'react-i18next';
import { useAppContext } from '../App';

const MONTH_NAMES = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function labelFor(s) {
  const [y, m] = (s.month_year || '').split('-');
  const monLabel = m ? `${MONTH_NAMES[parseInt(m, 10)]} ${y}` : (s.month_year || '');
  const parts = [monLabel, s.bank_name].filter(Boolean);
  let label = parts.join(' — ');
  if (s.transaction_count != null) label += ` (${s.transaction_count})`;
  return label;
}

// Dropdown to filter transactions by which uploaded statement/file they came from.
// Wired to the shared app selection (statement_id), so it filters the list.
export default function StatementFilter({ label }) {
  const { t } = useTranslation();
  const { selectedStatement, setSelectedStatement, availableStatements = [] } = useAppContext();

  if (!availableStatements || availableStatements.length === 0) return null;

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {label && <span className="text-body-sm font-semibold text-on-surface-variant">{label}</span>}
      <select
        value={selectedStatement || ''}
        onChange={(e) => setSelectedStatement(e.target.value)}
        className="px-3 py-2 border-2 border-outline rounded bg-surface text-on-surface text-body-sm focus:outline-none focus:bg-primary-container/20 cursor-pointer max-w-[220px]"
      >
        <option value="">{t('transactionsList.allFiles')}</option>
        {availableStatements.map((s) => (
          <option key={s.id} value={s.id}>{labelFor(s)}</option>
        ))}
      </select>
    </div>
  );
}
