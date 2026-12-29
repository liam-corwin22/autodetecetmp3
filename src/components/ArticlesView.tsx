import { useMemo, useState } from 'react';
import { ArrowLeft, Search, BookOpen } from 'lucide-react';
import type { CmsAd, CmsArticle } from '../types';
import { isSafeHttpUrl } from '../lib/content';
import { RichContent } from './RichContent';
import { AdSlot } from './AdSlot';

interface ArticlesViewProps {
  articles: CmsArticle[];
  ads: CmsAd[];
  adsEnabled: boolean;
  onBackToApp: () => void;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function ArticlesView({ articles, ads, adsEnabled, onBackToApp }: ArticlesViewProps) {
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const a of articles) {
      if (a.category.trim()) set.add(a.category.trim());
    }
    return ['all', ...Array.from(set)];
  }, [articles]);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return articles.filter((a) => {
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.excerpt.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.author.toLowerCase().includes(q)
      );
    });
  }, [articles, searchQuery, categoryFilter]);

  const activeArticle = selectedSlug
    ? articles.find((a) => a.slug === selectedSlug) || null
    : null;

  const markImageFailed = (id: string) => {
    setFailedImages((prev) => new Set(prev).add(id));
  };

  if (activeArticle) {
    const safeCover =
      isSafeHttpUrl(activeArticle.coverImageUrl) && !failedImages.has(activeArticle.id)
        ? activeArticle.coverImageUrl.trim()
        : '';

    return (
      <div className="max-w-[920px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
        <button
          type="button"
          onClick={() => setSelectedSlug(null)}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Articles</span>
        </button>

        <AdSlot ads={ads} placement="articles_top" enabled={adsEnabled} />

        <article className="rounded-2xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
          {safeCover && (
            <div className="aspect-[16/7] w-full bg-slate-100 dark:bg-white/[0.04] overflow-hidden">
              <img
                src={safeCover}
                alt={activeArticle.title}
                referrerPolicy="no-referrer"
                onError={() => markImageFailed(activeArticle.id)}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div className="p-6 sm:p-10 space-y-8">
            <header className="space-y-3 border-b border-slate-100 dark:border-white/[0.06] pb-6">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#98A2B3]">
                <span>{activeArticle.category}</span>
                <span aria-hidden="true">·</span>
                <span>{activeArticle.author}</span>
                {activeArticle.updatedAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{formatDate(activeArticle.updatedAt)}</span>
                  </>
                )}
                {activeArticle.readTime && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{activeArticle.readTime}</span>
                  </>
                )}
              </div>
              <h1
                className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-[#F1F3F6]"
                style={{ textWrap: 'balance' }}
              >
                {activeArticle.title}
              </h1>
              {activeArticle.excerpt && (
                <p className="text-sm sm:text-base text-slate-600 dark:text-[#98A2B3] leading-relaxed max-w-[70ch]">
                  {activeArticle.excerpt}
                </p>
              )}
            </header>

            <RichContent body={activeArticle.body} />
          </div>
        </article>
      </div>
    );
  }

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-white/[0.07] pb-5">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-[#F1F3F6]">
            Articles &amp; Guides
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#98A2B3] max-w-xl">
            Plain-language guides on audio formats, bitrate quality, MP3 tagging, and organizing your library.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToApp}
          className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-[#F1F3F6] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Search</span>
        </button>
      </div>

      <AdSlot ads={ads} placement="articles_top" enabled={adsEnabled} />

      {/* Search & Category filters */}
      {articles.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 dark:text-[#6B7485] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search articles..."
              className="w-full h-10 pl-10 pr-3 rounded-lg bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] text-sm text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
            />
          </div>

          {categories.length > 2 && (
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#13171F] border border-slate-200/70 dark:border-white/[0.07] overflow-x-auto">
              {categories.map((cat) => {
                const active = cat === categoryFilter;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-white/[0.14] dark:text-white dark:shadow-none'
                        : 'text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white'
                    }`}
                  >
                    {cat === 'all' ? 'All' : cat}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {filteredArticles.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] px-6 py-16 text-center space-y-2">
          <BookOpen className="w-6 h-6 text-slate-400 dark:text-[#6B7485] mx-auto" />
          <div className="font-display text-base font-medium text-slate-900 dark:text-[#F1F3F6]">
            {articles.length === 0 ? 'No articles published yet' : 'No matching articles'}
          </div>
          <p className="text-sm text-slate-600 dark:text-[#98A2B3]">
            {articles.length === 0
              ? 'Published guides and updates from the site administrator will appear here.'
              : 'Try a different keyword or category.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
          {filteredArticles.map((article) => {
            const safeCover =
              isSafeHttpUrl(article.coverImageUrl) && !failedImages.has(article.id)
                ? article.coverImageUrl.trim()
                : '';

            return (
              <button
                key={article.id}
                type="button"
                onClick={() => setSelectedSlug(article.slug)}
                className="group text-left rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] hover:border-[#C2410C]/45 dark:hover:border-[#F97316]/45 overflow-hidden flex flex-col transition-colors cursor-pointer"
              >
                {safeCover && (
                  <div className="aspect-[16/9] w-full bg-slate-100 dark:bg-white/[0.04] overflow-hidden shrink-0">
                    <img
                      src={safeCover}
                      alt={article.title}
                      referrerPolicy="no-referrer"
                      onError={() => markImageFailed(article.id)}
                      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                  </div>
                )}

                <div className="p-5 flex-1 flex flex-col space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#98A2B3]">
                    <span>{article.category}</span>
                    {article.featured && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[#C2410C] dark:text-[#FB923C]">Featured</span>
                      </>
                    )}
                    {article.readTime && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{article.readTime}</span>
                      </>
                    )}
                  </div>

                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-[#F1F3F6] leading-snug group-hover:text-[#C2410C] dark:group-hover:text-[#FB923C] transition-colors">
                    {article.title}
                  </h2>

                  {article.excerpt && (
                    <p className="text-sm text-slate-600 dark:text-[#98A2B3] leading-relaxed line-clamp-3 flex-1">
                      {article.excerpt}
                    </p>
                  )}

                  <div className="pt-2 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-xs text-slate-500 dark:text-[#6B7485]">
                    <span>{article.author}</span>
                    <span className="font-mono-tabular">{formatDate(article.updatedAt)}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
