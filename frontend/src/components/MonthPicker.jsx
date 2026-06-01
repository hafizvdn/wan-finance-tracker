import React, { useState, useRef, useEffect } from 'react';

function formatMonthLabel(my) {
  if (!my) return 'All Time';
  const [y, m] = my.split('-');
  const months = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[parseInt(m)]} ${y}`;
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

function ChevronDownIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

function ChevronUpIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="18 15 12 9 6 15" />
    </svg>
  );
}

export default function MonthPicker({ value, onChange, availableMonths }) {
  const [isOpen, setIsOpen] = useState(false);
  const [expandedYears, setExpandedYears] = useState(new Set());
  const containerRef = useRef(null);

  // Group months by year (descending order)
  const monthsByYear = availableMonths.reduce((acc, month) => {
    const year = month.split('-')[0];
    if (!acc[year]) acc[year] = [];
    acc[year].push(month);
    return acc;
  }, {});

  const sortedYears = Object.keys(monthsByYear).sort((a, b) => b - a);

  // Initialize expanded years on first render
  useEffect(() => {
    if (sortedYears.length > 0 && expandedYears.size === 0) {
      setExpandedYears(new Set([sortedYears[0]]));
    }
  }, [sortedYears]);

  // Handle outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('click', handleClickOutside);
      return () => document.removeEventListener('click', handleClickOutside);
    }
  }, [isOpen]);

  const handleMonthSelect = (month) => {
    onChange(month);
    setIsOpen(false);
  };

  const toggleYear = (year) => {
    const newExpanded = new Set(expandedYears);
    if (newExpanded.has(year)) {
      newExpanded.delete(year);
    } else {
      newExpanded.add(year);
    }
    setExpandedYears(newExpanded);
  };

  // Sort months within a year: newest first (12 → 1)
  const getMonthsForYear = (year) => {
    const months = monthsByYear[year];
    return months.sort((a, b) => {
      const aMonth = parseInt(a.split('-')[1]);
      const bMonth = parseInt(b.split('-')[1]);
      return bMonth - aMonth;
    });
  };

  return (
    <div ref={containerRef} className="relative inline-block">
      {/* Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="bg-dark-surface border-2 border-primary-container text-primary-container px-3 py-2 rounded flex items-center gap-2 hover:bg-dark-surface-high transition-colors text-body-md"
      >
        <CalendarIcon className="w-4 h-4" />
        <span>{formatMonthLabel(value)}</span>
        <ChevronDownIcon className="w-4 h-4" />
      </button>

      {/* Dropdown */}
      {isOpen && (
        <div className="absolute right-0 top-full mt-1 w-72 bg-inverse-surface border-2 border-primary-container rounded shadow-brutal-lg z-50">
          <div className="p-3 max-h-96 overflow-y-auto">
            {/* All Time option */}
            <button
              onClick={() => handleMonthSelect('')}
              className={`w-full text-left px-3 py-2 rounded mb-3 transition-colors text-body-md
                ${value === '' ? 'bg-primary-container text-on-surface border-2 border-on-surface' : 'text-dark-on-surface-variant hover:bg-dark-surface-high'}
              `}
            >
              All Time
            </button>

            {/* Year groups */}
            {sortedYears.map((year) => (
              <div key={year} className="mb-3">
                {/* Year header */}
                <button
                  onClick={() => toggleYear(year)}
                  className="w-full flex items-center justify-between px-3 py-2 bg-dark-surface-high text-outline text-label-bold uppercase tracking-widest text-[11px] rounded mb-2 hover:bg-dark-surface transition-colors"
                >
                  <span>{year}</span>
                  {expandedYears.has(year) ? (
                    <ChevronUpIcon className="w-4 h-4" />
                  ) : (
                    <ChevronDownIcon className="w-4 h-4" />
                  )}
                </button>

                {/* Month grid (4 columns) */}
                {expandedYears.has(year) && (
                  <div className="grid grid-cols-4 gap-2 px-1">
                    {getMonthsForYear(year).map((month) => {
                      const monthNum = parseInt(month.split('-')[1]);
                      const monthNames = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
                      const isAvailable = availableMonths.includes(month);
                      const isSelected = value === month;

                      return (
                        <button
                          key={month}
                          onClick={() => isAvailable && handleMonthSelect(month)}
                          disabled={!isAvailable}
                          className={`py-1.5 rounded text-[12px] font-semibold transition-colors
                            ${isSelected
                              ? 'bg-primary-container text-on-surface border-2 border-on-surface'
                              : isAvailable
                              ? 'text-dark-on-surface hover:bg-dark-surface-high'
                              : 'text-outline cursor-default'
                            }
                          `}
                        >
                          {monthNames[monthNum]}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
