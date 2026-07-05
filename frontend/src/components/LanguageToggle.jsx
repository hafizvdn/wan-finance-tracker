import React from 'react';
import { useTranslation } from 'react-i18next';

export default function LanguageToggle() {
  const { i18n } = useTranslation();

  const isEn = (i18n.language || 'en').startsWith('en');

  const toggleLanguage = () => {
    const newLanguage = isEn ? 'bm' : 'en';
    i18n.changeLanguage(newLanguage);
    localStorage.setItem('language', newLanguage);
  };

  return (
    <button
      onClick={toggleLanguage}
      title={`Switch to ${isEn ? 'Bahasa Melayu' : 'English'}`}
      className="flex items-center justify-center gap-2 px-3 py-2 border-2 border-outline
        bg-surface hover:bg-surface-container-low text-on-surface transition-colors"
    >
      <span className="text-sm font-semibold leading-none tracking-wide">
        {isEn ? 'EN' : 'BM'}
      </span>
    </button>
  );
}
