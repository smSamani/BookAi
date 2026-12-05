import React from 'react';
import { useLocale, type AppLanguage } from '../context/LocaleContext';

export const LanguageSwitcher: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { language, setLanguage, t } = useLocale();
  const choices: Array<{ id: AppLanguage; label: string }> = [
    { id: 'en', label: t('english') },
    { id: 'tr', label: t('turkish') },
  ];

  return (
    <div
      className={`relative inline-grid shrink-0 grid-cols-2 items-center rounded-full border border-outline-variant bg-surface/95 p-1 text-xs font-bold shadow-[0_8px_22px_rgba(15,23,42,0.08)] backdrop-blur transition-all duration-300 hover:border-primary/60 ${
        compact ? 'h-9 w-[80px]' : 'h-10 w-[88px]'
      }`}
      aria-label={t('languageLabel')}
      role="group"
    >
      <span
        className={`absolute left-1 rounded-full bg-primary shadow-[0_8px_18px_rgba(2,166,95,0.24)] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          compact ? 'top-1 h-7 w-9' : 'top-1 h-8 w-10'
        } ${language === 'tr' ? (compact ? 'translate-x-9' : 'translate-x-10') : 'translate-x-0'}`}
        aria-hidden="true"
      />
      {choices.map((choice) => (
        <button
          key={choice.id}
          type="button"
          onClick={() => setLanguage(choice.id)}
          aria-pressed={language === choice.id}
          className={`relative z-10 flex items-center justify-center rounded-full transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
            compact ? 'h-7 w-9' : 'h-8 w-10'
          } ${
            language === choice.id ? 'text-on-primary' : 'text-on-surface-variant hover:text-on-background'
          }`}
        >
          <span key={`${choice.id}-${language === choice.id}`} className={language === choice.id ? 'animate-language-toggle-label' : undefined}>
            {choice.label}
          </span>
        </button>
      ))}
    </div>
  );
};
