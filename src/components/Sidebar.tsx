import { Search, Download, Disc3, Upload, X, Sun, Moon } from 'lucide-react';
import type { ActiveView } from '../types';
import { formatBytes } from '../lib/format';

interface SidebarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  activeJobCount: number;
  libraryCount: number;
  libraryBytes: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveView; label: string; icon: typeof Search }> = [
  { id: 'search', label: 'Fetch & Search', icon: Search },
  { id: 'queue', label: 'Queue', icon: Download },
  { id: 'library', label: 'MP3 Library', icon: Disc3 },
  { id: 'convert', label: 'Convert File', icon: Upload },
];

export function Sidebar({
  activeView,
  onSelectView,
  activeJobCount,
  libraryCount,
  libraryBytes,
  mobileOpen,
  onCloseMobile,
  theme,
  onToggleTheme,
}: SidebarProps) {
  const content = (
    <div className="flex flex-col h-full bg-[#F1F3F6] dark:bg-[#10131A] border-r border-slate-200 dark:border-white/[0.07] w-[240px] shrink-0 transition-colors">
      <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.06] shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectView('search');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-[#F1F3F6] whitespace-nowrap shrink-0 cursor-pointer hover:text-slate-950 dark:hover:text-white transition-colors"
        >
          <img
            src="/favicon.svg"
            alt=""
            width={26}
            height={26}
            className="w-[26px] h-[26px] rounded-[7px] shrink-0"
          />
          <span>SoundFetch</span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 -mr-2 text-slate-600 dark:text-[#98A2B3] hover:text-slate-900 dark:hover:text-white rounded-md cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/70 dark:border-transparent dark:bg-white/[0.08] dark:text-white dark:shadow-none'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#C2410C] dark:text-[#F97316]' : ''}`} />
                <span>{item.label}</span>
              </span>
              {item.id === 'queue' && activeJobCount > 0 && (
                <span className="font-mono-tabular text-xs text-[#C2410C] dark:text-[#FB923C]">{activeJobCount}</span>
              )}
              {item.id === 'library' && libraryCount > 0 && (
                <span className="font-mono-tabular text-xs text-slate-500 dark:text-[#6B7485]">{libraryCount}</span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-4 py-4 border-t border-slate-200/80 dark:border-white/[0.06] shrink-0 space-y-4">
        <div className="px-1">
          <div className="text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1">Local MP3 Storage</div>
          <div className="font-mono-tabular text-sm text-slate-900 dark:text-[#F1F3F6]">
            {libraryCount} {libraryCount === 1 ? 'track' : 'tracks'}
          </div>
          <div className="font-mono-tabular text-xs text-slate-500 dark:text-[#6B7485] mt-0.5">
            {formatBytes(libraryBytes)} saved on disk
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-200/80 hover:bg-slate-50 dark:bg-white/[0.05] dark:border-white/[0.08] dark:text-[#D0D5DD] dark:hover:bg-white/[0.1] transition-colors cursor-pointer whitespace-nowrap"
        >
          <span>{theme === 'light' ? 'Light Mode' : 'Dark Mode'}</span>
          {theme === 'light' ? (
            <Sun className="w-3.5 h-3.5 text-[#C2410C]" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-[#FB923C]" />
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block h-full shrink-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="Dismiss navigation"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-slate-900/40 dark:bg-black/65 backdrop-blur-xs cursor-pointer"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
