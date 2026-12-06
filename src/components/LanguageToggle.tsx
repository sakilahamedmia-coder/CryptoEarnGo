import React from 'react';
import { Languages } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface LanguageToggleProps {
  compact?: boolean;
}

export const LanguageToggle: React.FC<LanguageToggleProps> = ({ compact = false }) => {
  const { language, setLanguage, t } = useApp();

  if (compact) {
    return (
      <div
        role="group"
        aria-label={t.language.label}
        className="inline-flex items-center p-[2px] rounded-full bg-slate-950/95 border border-slate-700/80 shadow-inner shrink-0"
      >
        <button
          type="button"
          onClick={() => setLanguage('en')}
          aria-pressed={language === 'en'}
          className={`h-[20px] px-1.5 rounded-full text-[9px] font-extrabold leading-none flex items-center justify-center transition-all whitespace-nowrap shrink-0 ${
            language === 'en'
              ? 'bg-amber-500 text-slate-950 shadow-sm'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          EN
        </button>
        <button
          type="button"
          onClick={() => setLanguage('bn')}
          aria-pressed={language === 'bn'}
          className={`h-[20px] px-1.5 rounded-full text-[9px] font-extrabold leading-none flex items-center justify-center transition-all whitespace-nowrap shrink-0 ${
            language === 'bn'
              ? 'bg-emerald-500 text-slate-950 shadow-sm'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          বাং
        </button>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={t.language.label}
      className="inline-flex items-center p-1 rounded-xl bg-slate-950 border border-slate-800 shrink-0"
    >
      <button
        type="button"
        onClick={() => setLanguage('en')}
        aria-pressed={language === 'en'}
        className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
          language === 'en'
            ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
            : 'text-slate-400 hover:text-white'
        }`}
      >
        <Languages className="w-3.5 h-3.5 shrink-0" />
        <span>English</span>
      </button>
      <button
        type="button"
        onClick={() => setLanguage('bn')}
        aria-pressed={language === 'bn'}
        className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all whitespace-nowrap shrink-0 ${
          language === 'bn'
            ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
            : 'text-slate-400 hover:text-white'
        }`}
      >
        বাংলা
      </button>
    </div>
  );
};
