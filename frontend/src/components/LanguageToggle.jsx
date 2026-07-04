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
      className="flex items-center gap-2 px-4 py-2 bg-surface-container-high hover:bg-surface-container-highest text-on-surface rounded-lg transition text-sm font-medium"
      title={`Switch to ${i18n.language === 'en' ? 'Bahasa Melayu' : 'English'}`}
    >
      <span className="text-lg">
        {i18n.language === 'en' ? '🇬🇧' : '🇲🇾'}
      </span>
    </button>
  );
}
