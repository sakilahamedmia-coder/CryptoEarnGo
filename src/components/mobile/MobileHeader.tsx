import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { LanguageToggle } from '../LanguageToggle';
import { UserSearchModal } from './UserSearchModal';
import { useApp } from '../../context/AppContext';

export const MobileHeader: React.FC = () => {
  const { tr } = useApp();
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  return (
    <>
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

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            aria-label={tr('Search User ID or Product', 'ইউজার আইডি বা প্রোডাক্ট সার্চ করুন')}
            title={tr('Search User ID or Product', 'ইউজার আইডি বা প্রোডাক্ট সার্চ করুন')}
            className="w-8 h-8 rounded-full bg-slate-800/90 hover:bg-slate-700 border border-slate-700/90 text-amber-400 flex items-center justify-center transition-colors shrink-0"
          >
            <Search className="w-3.5 h-3.5" />
          </button>
          <LanguageToggle compact />
        </div>
      </header>

      <UserSearchModal isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
    </>
  );
};
