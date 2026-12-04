import React from 'react';
import { LanguageToggle } from '../LanguageToggle';

export const MobileHeader: React.FC = () => {
  return (
    <header className="sticky top-0 z-30 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 px-3.5 py-2 flex items-center justify-between gap-2 text-white shadow-sm">
      <div className="flex items-center gap-2.5 min-w-0">
        <img
          src="/assets/aistudio/file_00000000b1a881fa9f8249d48e315dcc_d0d81d28.png"
          alt="Crypto Earn Go Logo"
          className="w-8 h-8 rounded-xl object-cover border border-amber-500/40 shadow-md shadow-amber-500/10 shrink-0"
        />
        <h1 className="font-extrabold text-base tracking-tight text-white truncate whitespace-nowrap">
          Crypto Earn Go
        </h1>
      </div>

      <LanguageToggle compact />
    </header>
  );
};
