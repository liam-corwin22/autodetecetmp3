import type { CmsPage, LegalPageId } from '../types';

interface FooterProps {
  activeLegalPage: LegalPageId | null;
  activeIsAdmin?: boolean;
  activeIsArticles?: boolean;
  siteName?: string;
  pages?: CmsPage[];
  showArticlesLink?: boolean;
  onOpenLegal: (page: LegalPageId) => void;
  onOpenArticles?: () => void;
  onOpenAdmin?: () => void;
}

const FALLBACK_LINKS: Array<{ id: LegalPageId; label: string }> = [
  { id: 'about', label: 'About' },
  { id: 'terms', label: 'Terms of Use' },
  { id: 'privacy', label: 'Privacy Policy' },
  { id: 'dmca', label: 'Copyright & DMCA' },
  { id: 'cookies', label: 'Cookie Policy' },
  { id: 'disclaimer', label: 'Disclaimer' },
];

export function Footer({
  activeLegalPage,
  activeIsAdmin = false,
  activeIsArticles = false,
  siteName = 'SoundFetch',
  pages,
  showArticlesLink = false,
  onOpenLegal,
  onOpenArticles,
  onOpenAdmin,
}: FooterProps) {
  const year = new Date().getFullYear();
  const visibleLinks =
    pages && pages.length > 0
      ? pages.filter((p) => p.showInFooter).map((p) => ({ id: p.id, label: p.label }))
      : FALLBACK_LINKS;

  return (
    <footer className="mt-auto border-t border-slate-200 dark:border-white/[0.07] bg-white/70 dark:bg-[#0C0F14]/80 transition-colors">
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 text-xs text-slate-500 dark:text-[#98A2B3]">
          <span className="inline-flex items-center gap-2 font-display font-semibold text-sm text-slate-900 dark:text-[#F1F3F6]">
            <img
              src="/favicon.svg"
              alt=""
              width={20}
              height={20}
              className="w-5 h-5 rounded-[5px] shrink-0"
            />
            <span>{siteName}</span>
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-white/15">
            ·
          </span>
          <span>© {year} {siteName}. Simple audio search, conversion, and MP3 management.</span>
        </div>

        <nav
          aria-label="Legal and information"
          className="flex flex-wrap items-center gap-x-5 gap-y-2"
        >
          {showArticlesLink && onOpenArticles && (
            <button
              type="button"
              onClick={onOpenArticles}
              className={`text-xs transition-colors whitespace-nowrap cursor-pointer ${
                activeIsArticles
                  ? 'font-semibold text-[#C2410C] dark:text-[#FB923C]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white'
              }`}
            >
              Articles
            </button>
          )}
          {visibleLinks.map((link) => {
            const isActive = activeLegalPage === link.id;
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => onOpenLegal(link.id)}
                className={`text-xs transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'font-semibold text-[#C2410C] dark:text-[#FB923C]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white'
                }`}
              >
                {link.label}
              </button>
            );
          })}
          {onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className={`text-xs transition-colors whitespace-nowrap cursor-pointer ${
                activeIsAdmin
                  ? 'font-semibold text-[#C2410C] dark:text-[#FB923C]'
                  : 'text-slate-500 hover:text-slate-900 dark:text-[#6B7485] dark:hover:text-white'
              }`}
            >
              Admin
            </button>
          )}
        </nav>
      </div>
    </footer>
  );
}
