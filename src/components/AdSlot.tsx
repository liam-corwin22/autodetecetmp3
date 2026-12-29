import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { CmsAd, CmsAdPlacement } from '../types';
import { isSafeHttpUrl } from '../lib/content';

interface AdCardProps {
  ad: CmsAd;
  compact?: boolean;
}

export function AdCard({ ad, compact = false }: AdCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeTarget = isSafeHttpUrl(ad.targetUrl) ? ad.targetUrl.trim() : '';
  const safeImage = isSafeHttpUrl(ad.imageUrl) && !imgFailed ? ad.imageUrl.trim() : '';

  const surfaceClass =
    ad.style === 'accent'
      ? 'bg-orange-50/75 dark:bg-[#F97316]/[0.08] border border-orange-200/80 dark:border-[#F97316]/25'
      : ad.style === 'subtle'
        ? 'bg-slate-50 dark:bg-[#10141C] border border-slate-200/80 dark:border-white/[0.06]'
        : 'bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08]';

  const content = (
    <div
      className={`rounded-xl ${surfaceClass} ${
        compact ? 'px-4 py-3' : 'p-4 sm:p-5'
      } flex flex-col sm:flex-row sm:items-center gap-4 transition-colors ${
        safeTarget ? 'hover:border-[#C2410C]/45 dark:hover:border-[#F97316]/45' : ''
      }`}
    >
      {safeImage && (
        <img
          src={safeImage}
          alt={ad.title}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${
            compact ? 'w-14 h-14' : 'w-full sm:w-28 h-36 sm:h-20'
          } rounded-lg object-cover shrink-0 bg-slate-200/60 dark:bg-white/[0.05]`}
        />
      )}

      <div className="min-w-0 flex-1 space-y-1">
        <div className="text-[11px] font-medium text-slate-500 dark:text-[#98A2B3]">
          {ad.label || 'Sponsored'}
        </div>
        <div className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-[#F1F3F6] leading-snug">
          {ad.title}
        </div>
        {ad.description && (
          <p className="text-xs sm:text-sm text-slate-600 dark:text-[#98A2B3] leading-relaxed line-clamp-2">
            {ad.description}
          </p>
        )}
      </div>

      {safeTarget && (
        <span className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#C2410C] text-white dark:bg-[#F97316] dark:text-[#0C0F14] text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center">
          <span>{ad.ctaText || 'Learn more'}</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </span>
      )}
    </div>
  );

  if (!safeTarget) return content;

  return (
    <a
      href={safeTarget}
      target="_blank"
      rel="noopener noreferrer sponsored"
      className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C] dark:focus-visible:ring-[#F97316]"
    >
      {content}
    </a>
  );
}

interface AdSlotProps {
  ads: CmsAd[];
  placement: CmsAdPlacement;
  enabled: boolean;
  className?: string;
}

export function AdSlot({ ads, placement, enabled, className = '' }: AdSlotProps) {
  if (!enabled) return null;
  const matching = ads.filter((ad) => ad.enabled && ad.placement === placement);
  if (matching.length === 0) return null;

  return (
    <aside
      aria-label="Sponsored notices"
      className={`space-y-3 ${className}`}
    >
      {matching.map((ad) => (
        <AdCard key={ad.id} ad={ad} compact={placement === 'footer_banner'} />
      ))}
    </aside>
  );
}
