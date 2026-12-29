import { ArrowLeft } from 'lucide-react';
import type { CmsPage, LegalPageId } from '../types';
import { RichContent } from './RichContent';

interface LegalPageViewProps {
  page: LegalPageId;
  pages?: CmsPage[];
  contactEmail?: string;
  onSelectPage: (page: LegalPageId) => void;
  onBack: () => void;
}

export function LegalPageView({
  page,
  pages = [],
  contactEmail = '',
  onSelectPage,
  onBack,
}: LegalPageViewProps) {
  const doc = pages.find((p) => p.id === page) || pages[0];

  if (!doc) {
    return (
      <div className="max-w-[920px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to app</span>
        </button>
        <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] p-8 text-sm text-slate-600 dark:text-[#98A2B3]">
          Page content is loading or unavailable.
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[920px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to app</span>
        </button>

        {/* Quick switcher across all managed pages */}
        <div
          role="tablist"
          aria-label="Site pages"
          className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-white/[0.07] pb-4"
        >
          {pages.map((tab) => {
            const active = tab.id === doc.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectPage(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#C2410C] text-white dark:bg-[#F97316] dark:text-[#0C0F14]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/[0.06] dark:text-[#C4CBD6] dark:hover:bg-white/[0.12]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Document content */}
      <article className="rounded-2xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] p-6 sm:p-10 space-y-8">
        <header className="space-y-3 border-b border-slate-100 dark:border-white/[0.06] pb-6">
          <div className="text-xs font-mono-tabular text-slate-500 dark:text-[#6B7485]">
            Last updated: {doc.updated}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-[#F1F3F6]">
            {doc.title}
          </h1>
          {doc.summary && (
            <p className="text-sm sm:text-base text-slate-600 dark:text-[#98A2B3] leading-relaxed max-w-[70ch]">
              {doc.summary}
            </p>
          )}
        </header>

        <RichContent body={doc.body} />

        {contactEmail && (doc.id === 'dmca' || doc.id === 'privacy' || doc.id === 'about') && (
          <div className="pt-6 border-t border-slate-100 dark:border-white/[0.06] text-sm text-slate-600 dark:text-[#98A2B3]">
            Contact:{' '}
            <a
              href={`mailto:${contactEmail}`}
              className="font-medium text-[#C2410C] dark:text-[#FB923C] hover:underline"
            >
              {contactEmail}
            </a>
          </div>
        )}
      </article>
    </div>
  );
}
