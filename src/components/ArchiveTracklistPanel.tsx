import { Play, Pause, Download, Loader2, ExternalLink } from 'lucide-react';
import type { ArchiveItemDetail, ArchiveTrackItem, PlayerTrack } from '../types';
import { formatBytes } from '../lib/format';

interface ArchiveTracklistPanelProps {
  detail?: ArchiveItemDetail;
  loading: boolean;
  error?: string;
  activePlayerTrack: PlayerTrack | null;
  isPlaying: boolean;
  onPreviewTrack: (detail: ArchiveItemDetail, track: ArchiveTrackItem) => void;
  onFetchTrack: (detail: ArchiveItemDetail, track: ArchiveTrackItem) => void;
  onFetchAllTracks: (detail: ArchiveItemDetail) => void;
}

export function ArchiveTracklistPanel({
  detail,
  loading,
  error,
  activePlayerTrack,
  isPlaying,
  onPreviewTrack,
  onFetchTrack,
  onFetchAllTracks,
}: ArchiveTracklistPanelProps) {
  if (loading) {
    return (
      <div className="px-4 py-3.5 bg-slate-50/70 dark:bg-[#0C0F14]/55 border-t border-slate-100 dark:border-white/[0.06] flex items-center gap-2 text-xs text-slate-500 dark:text-[#98A2B3]">
        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C2410C] dark:text-[#F97316]" />
        <span>Loading complete Archive.org metadata and MP3 tracklist...</span>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="px-4 py-3 bg-slate-50/70 dark:bg-[#0C0F14]/55 border-t border-slate-100 dark:border-white/[0.06] text-xs text-red-600 dark:text-red-400">
        {error || 'Could not load tracks for this Archive.org item.'}
      </div>
    );
  }

  return (
    <div className="bg-slate-50/80 dark:bg-[#0C0F14]/65 border-t border-slate-200/80 dark:border-white/[0.06]">
      <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/60 dark:border-white/[0.05]">
        <div className="min-w-0 space-y-1">
          <div className="text-xs text-slate-600 dark:text-[#98A2B3] flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-tabular">
            <span>{detail.tracks.length} MP3 {detail.tracks.length === 1 ? 'file' : 'files'}</span>
            {detail.totalSizeBytes > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{formatBytes(detail.totalSizeBytes)} total</span>
              </>
            )}
            {detail.year && (
              <>
                <span aria-hidden="true">·</span>
                <span>{detail.year}</span>
              </>
            )}
            {detail.genre && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-sans">{detail.genre}</span>
              </>
            )}
          </div>
          {detail.description && (
            <p className="text-xs text-slate-500 dark:text-[#98A2B3] line-clamp-2 max-w-2xl">
              {detail.description}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {detail.tracks.length > 1 && (
            <button
              type="button"
              onClick={() => onFetchAllTracks(detail)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Fetch All ({detail.tracks.length})</span>
            </button>
          )}
          <a
            href={detail.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
          >
            <span>Archive.org</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      <div className="divide-y divide-slate-200/50 dark:divide-white/[0.04] max-h-[320px] overflow-y-auto">
        {detail.tracks.map((tr) => {
          const trackPlayerId = `archive:${detail.identifier}:${tr.filename}`;
          const isCurrent = activePlayerTrack?.id === trackPlayerId && isPlaying;
          return (
            <div
              key={tr.filename}
              className="flex items-center gap-3 px-4 py-2 hover:bg-slate-100/80 dark:hover:bg-white/[0.03] transition-colors"
            >
              <span className="font-mono-tabular text-[11px] text-slate-400 dark:text-[#6B7485] w-6 text-right shrink-0">
                {String(tr.trackNumber).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={() => onPreviewTrack(detail, tr)}
                aria-label={isCurrent ? `Pause ${tr.title}` : `Play ${tr.title}`}
                className="w-7 h-7 rounded-md flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 dark:text-[#C4CBD6] dark:hover:text-white dark:hover:bg-white/[0.1] shrink-0 cursor-pointer"
              >
                {isCurrent ? (
                  <Pause className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#F97316] fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                )}
              </button>
              <div className="min-w-0 flex-1">
                <div className={`text-xs font-medium truncate ${isCurrent ? 'text-[#C2410C] dark:text-[#FB923C]' : 'text-slate-900 dark:text-[#F1F3F6]'}`}>
                  {tr.title}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-[#98A2B3] truncate flex items-center gap-1.5">
                  <span className="truncate">{tr.artist}</span>
                  {tr.sizeBytes > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular shrink-0">{formatBytes(tr.sizeBytes)}</span>
                    </>
                  )}
                </div>
              </div>
              <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-[#98A2B3] shrink-0 hidden sm:inline">
                {tr.durationText}
              </span>
              <button
                type="button"
                onClick={() => onFetchTrack(detail, tr)}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-900 dark:bg-white/[0.08] dark:border-transparent dark:hover:bg-white/[0.16] dark:text-[#F1F3F6] text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>MP3</span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
