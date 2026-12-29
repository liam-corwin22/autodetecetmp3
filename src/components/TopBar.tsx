import { Menu, Search, Download, Disc3, Upload, BookOpen, Sun, Moon, X } from 'lucide-react';
import type { ActiveView } from '../types';
import { formatBytes } from '../lib/format';

interface TopBarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  activeJobCount: number;
  libraryCount: number;
  libraryBytes: number;
  mobileOpen: boolean;
  onOpenMobileMenu: () => void;
  onCloseMobileMenu: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  siteName?: string;
  showConverter?: boolean;
  showArticles?: boolean;
}

const ALL_NAV_ITEMS: Array<{ id: ActiveView; label: string; icon: typeof Search }> = [
  { id: 'search', label: 'Fetch & Search', icon: Search },
  { id: 'queue', label: 'Queue', icon: Download },
  { id: 'library', label: 'MP3 Library', icon: Disc3 },
  { id: 'convert', label: 'Convert File', icon: Upload },
  { id: 'articles', label: 'Articles', icon: BookOpen },
];

export function TopBar({
  activeView,
  onSelectView,
  activeJobCount,
  libraryCount,
  libraryBytes,
  mobileOpen,
  onOpenMobileMenu,
  onCloseMobileMenu,
  theme,
  onToggleTheme,
  siteName = 'SoundFetch',
  showConverter = true,
  showArticles = true,
}: TopBarProps) {
  const navItems = ALL_NAV_ITEMS.filter((item) => {
    if (item.id === 'convert' && !showConverter) return false;
    if (item.id === 'articles' && !showArticles) return false;
    return true;
  });

  return (
    <>
      <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200 dark:border-white/[0.07] bg-white/95 dark:bg-[#0C0F14]/95 backdrop-blur-sm flex items-center justify-between gap-4 shrink-0 transition-colors">
        {/* Left: Mobile menu toggle + Brand */}
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="md:hidden p-2 -ml-2 text-slate-600 dark:text-[#98A2B3] hover:text-slate-900 dark:hover:text-white rounded-md cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => onSelectView('search')}
            className="flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-[#F1F3F6] whitespace-nowrap shrink-0 cursor-pointer hover:text-slate-950 dark:hover:text-white transition-colors"
          >
            <img
              src="/favicon.svg"
              alt=""
              width={26}
              height={26}
              className="w-[26px] h-[26px] rounded-[7px] shrink-0"
            />
            <span>{siteName}</span>
          </button>
        </div>

        {/* Center: Primary top navigation menu */}
        <nav className="hidden md:flex items-center gap-1" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`inline-flex items-center gap-2 h-9 px-3.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-slate-100 text-slate-900 dark:bg-white/[0.1] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.05]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#C2410C] dark:text-[#F97316]' : ''}`} />
                <span>{item.label}</span>
                {item.id === 'queue' && activeJobCount > 0 && (
                  <span className="font-mono-tabular text-xs text-[#C2410C] dark:text-[#FB923C]">
                    {activeJobCount}
                  </span>
                )}
                {item.id === 'library' && libraryCount > 0 && (
                  <span className="font-mono-tabular text-xs text-slate-500 dark:text-[#6B7485]">
                    {libraryCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Storage hint + Theme toggle */}
        <div className="flex items-center gap-2.5 shrink-0">
          {libraryCount > 0 && (
            <span className="hidden lg:inline font-mono-tabular text-xs text-slate-500 dark:text-[#6B7485] whitespace-nowrap">
              {formatBytes(libraryBytes)} saved
            </span>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            title={theme === 'light' ? 'Dark Mode' : 'Light Mode'}
            className="h-9 w-9 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-[#F7F8FA] hover:bg-slate-100 dark:bg-[#13171F] dark:hover:bg-white/[0.08] text-slate-700 dark:text-[#D0D5DD] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            {theme === 'light' ? (
              <Sun className="w-4 h-4 text-[#C2410C]" />
            ) : (
              <Moon className="w-4 h-4 text-[#FB923C]" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile slide-over navigation menu */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <button
            type="button"
            aria-label="Dismiss navigation"
            onClick={onCloseMobileMenu}
            className="fixed inset-0 bg-slate-900/40 dark:bg-black/65 backdrop-blur-xs cursor-pointer"
          />
          <div className="relative z-10 flex flex-col h-full bg-[#F1F3F6] dark:bg-[#10131A] border-r border-slate-200 dark:border-white/[0.07] w-[256px] shrink-0">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.06] shrink-0">
              <button
                type="button"
                onClick={() => {
                  onSelectView('search');
                  onCloseMobileMenu();
                }}
                className="flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-[#F1F3F6] whitespace-nowrap cursor-pointer"
              >
                <img
                  src="/favicon.svg"
                  alt=""
                  width={26}
                  height={26}
                  className="w-[26px] h-[26px] rounded-[7px] shrink-0"
                />
                <span>{siteName}</span>
              </button>
              <button
                type="button"
                onClick={onCloseMobileMenu}
                aria-label="Close navigation menu"
                className="p-2 -mr-2 text-slate-600 dark:text-[#98A2B3] hover:text-slate-900 dark:hover:text-white rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Mobile navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectView(item.id);
                      onCloseMobileMenu();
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
                      <span className="font-mono-tabular text-xs text-[#C2410C] dark:text-[#FB923C]">
                        {activeJobCount}
                      </span>
                    )}
                    {item.id === 'library' && libraryCount > 0 && (
                      <span className="font-mono-tabular text-xs text-slate-500 dark:text-[#6B7485]">
                        {libraryCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="px-4 py-4 border-t border-slate-200/80 dark:border-white/[0.06] shrink-0 space-y-3">
              <div className="px-1">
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
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-200/80 hover:bg-slate-50 dark:bg-white/[0.05] dark:border-white/[0.08] dark:text-[#D0D5DD] dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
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
        </div>
      )}
    </>
  );
}
