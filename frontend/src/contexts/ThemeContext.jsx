import React, { createContext, useContext, useState, useEffect } from 'react';

const ThemeContext = createContext();

const prefersDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;

const resolveDark = (t) => t === 'dark' || (t === 'system' && prefersDark());

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => localStorage.getItem('theme') || 'system');
  // Resolved boolean — 'system' collapses to the actual OS preference.
  // Exposed so non-CSS consumers (e.g. recharts SVG props) can pick colors.
  const [isDark, setIsDark] = useState(() => resolveDark(localStorage.getItem('theme') || 'system'));

  useEffect(() => {
    const root = document.documentElement;

    const apply = (t) => {
      const dark = resolveDark(t);
      root.classList.toggle('dark', dark);
      setIsDark(dark);
    };

    apply(theme);

    if (theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = () => apply('system');
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
  }, [theme]);

  const setTheme = (t) => {
    setThemeState(t);
    localStorage.setItem('theme', t);
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, isDark }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
