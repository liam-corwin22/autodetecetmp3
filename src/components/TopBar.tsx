import { useState, type FormEvent } from 'react';
import { Menu, Search, Upload } from 'lucide-react';
import type { ActiveView } from '../types';

interface TopBarProps {
  activeView: ActiveView;
  onOpenMobileMenu: () => void;
  onQuickSearch: (query: string) => void;
  onOpenConvert: () => void;
}

const VIEW_TITLES: Record<ActiveView, string> = {
  search: 'Fetch & Search',
  queue: 'Conversion Queue',
  library: 'MP3 Library',
  convert: 'Convert Local File',
};

export function TopBar({ activeView, onOpenMobileMenu, onQuickSearch, onOpenConvert }: TopBarProps) {
  const [quickQuery, setQuickQuery] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!quickQuery.trim()) return;
    onQuickSearch(quickQuery.trim());
    setQuickQuery('');
  };

  return (
    <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200 dark:border-white/[0.07] bg-white/95 dark:bg-[#0C0F14]/95 backdrop-blur-sm flex items-center justify-between gap-4 sm:gap-8 shrink-0 transition-colors">
      {/* Zone 1: View heading */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-[#98A2B3] hover:text-slate-900 dark:hover:text-white rounded-md cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>
        <span className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-900 dark:text-[#F1F3F6] whitespace-nowrap truncate">
          {VIEW_TITLES[activeView]}
        </span>
      </div>

      {/* Zone 2: Quick search input */}
      <form onSubmit={handleSubmit} className="hidden md:flex flex-1 max-w-md relative">
        <Search className="w-4 h-4 text-slate-400 dark:text-[#6B7485] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={quickQuery}
          onChange={(e) => setQuickQuery(e.target.value)}
          placeholder="Search audio or paste YouTube / Nozika / Hearthis URL..."
          className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#F7F8FA] dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] text-sm text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]/70 transition-colors"
        />
      </form>

      {/* Zone 3: Single primary action */}
      <button
        type="button"
        onClick={onOpenConvert}
        className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Upload className="w-4 h-4 shrink-0" />
        <span>Convert File</span>
      </button>
    </header>
  );
}
