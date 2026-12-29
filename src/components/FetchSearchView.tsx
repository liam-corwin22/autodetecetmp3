import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Search,
  Link2,
  Play,
  Pause,
  Download,
  SlidersHorizontal,
  ExternalLink,
  Upload,
  Check,
  Loader2,
  Tv,
  AlertCircle,
  List,
  Headphones,
  ChevronDown,
  ChevronUp,
  Disc3,
  X,
  Clock,
} from 'lucide-react';
import type {
  ArchiveItemDetail,
  ArchiveTrackItem,
  BatchSearchItem,
  BitrateOption,
  CmsAd,
  ConversionJob,
  NozikaAlbumDetail,
  NozikaTrackItem,
  PlayerTrack,
  SearchMode,
  SearchResult,
  SearchSourceFilter,
  YouTubeInfo,
} from '../types';
import { formatCount, isHearthisLikeUrl, isNozikaLikeUrl, isYouTubeLikeUrl, sourceLabel } from '../lib/format';
import { readJsonResponse } from '../lib/http';
import { Artwork } from './Artwork';
import { ArchiveTracklistPanel } from './ArchiveTracklistPanel';
import { NozikaTracklistPanel } from './NozikaTracklistPanel';
import { AdSlot } from './AdSlot';

interface FetchSearchViewProps {
  searchMode: SearchMode;
  onSearchModeChange: (mode: SearchMode) => void;
  query: string;
  onQueryChange: (val: string) => void;
  batchText: string;
  onBatchTextChange: (val: string) => void;
  sourceFilter: SearchSourceFilter;
  onSourceFilterChange: (filter: SearchSourceFilter) => void;
  defaultBitrate: BitrateOption;
  onDefaultBitrateChange: (br: BitrateOption) => void;
  results: SearchResult[];
  batchItems: BatchSearchItem[];
  youtubeInfo: YouTubeInfo | null;
  loading: boolean;
  error: string | null;
  onSearch: (rawQuery: string, filter?: SearchSourceFilter) => Promise<void>;
  onBatchSearch: (lines: string[]) => Promise<void>;
  onFetchAllBestBatch: () => Promise<void>;
  onQuickFetch: (result: SearchResult) => Promise<void>;
  onFetchBatch: (results: SearchResult[]) => Promise<void>;
  onOpenOptions: (result: SearchResult) => void;
  onFetchYouTubeInfo: (info: YouTubeInfo) => Promise<void>;
  onOpenConvert: () => void;
  onOpenLocalPlay: () => void;
  activePlayerTrack: PlayerTrack | null;
  isPlaying: boolean;
  onPreviewResult: (result: SearchResult) => void;
  jobs: ConversionJob[];
  librarySourceIds: Set<string>;
  archiveTotalFound: number;
  archiveLoadingMore: boolean;
  onLoadMoreArchive: () => Promise<void>;
  youtubeHasMore: boolean;
  youtubeLoadingMore: boolean;
  onLoadMoreYouTube: () => Promise<void>;
  onPreviewArchiveTrack: (detail: ArchiveItemDetail, track: ArchiveTrackItem) => void;
  onFetchArchiveTrack: (detail: ArchiveItemDetail, track: ArchiveTrackItem) => void;
  onFetchAllArchiveTracks: (detail: ArchiveItemDetail) => void;
  onPreviewNozikaTrack: (detail: NozikaAlbumDetail, track: NozikaTrackItem) => void;
  onFetchNozikaTrack: (detail: NozikaAlbumDetail, track: NozikaTrackItem) => void;
  onFetchAllNozikaTracks: (detail: NozikaAlbumDetail) => void;
  heroTitle?: string;
  heroSubtitle?: string;
  batchSearchEnabled?: boolean;
  localPlayerEnabled?: boolean;
  ads?: CmsAd[];
  adsEnabled?: boolean;
}

const BITRATES: BitrateOption[] = ['auto', 128, 192, 256, 320];
const QUICK_QUERIES = [
  'Ambient Piano',
  'Synthwave',
  'Jazz Instrumental',
  'Acoustic Guitar',
  'Old Time Radio',
];

const SAMPLE_BATCH_LINES = [
  'Ambient piano solo',
  'Synthwave retro night',
  'Jazz saxophone instrumental',
].join('\n');

const SOURCE_TABS: Array<{ id: SearchSourceFilter; label: string }> = [
  { id: 'all', label: 'All Sources' },
  { id: 'audius', label: 'Audius' },
  { id: 'hearthis', label: 'Hearthis' },
  { id: 'ccmixter', label: 'ccMixter' },
  { id: 'podcast', label: 'Podcasts' },
  { id: 'librivox', label: 'LibriVox' },
  { id: 'archive', label: 'Archive.org' },
  { id: 'nozika', label: 'Nozika' },
  { id: 'youtube', label: 'YouTube' },
];

function parseBatchLines(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
    if (out.length >= 25) break;
  }
  return out;
}

export function FetchSearchView({
  searchMode,
  onSearchModeChange,
  query,
  onQueryChange,
  batchText,
  onBatchTextChange,
  sourceFilter,
  onSourceFilterChange,
  defaultBitrate,
  onDefaultBitrateChange,
  results,
  batchItems,
  youtubeInfo,
  loading,
  error,
  onSearch,
  onBatchSearch,
  onFetchAllBestBatch,
  onQuickFetch,
  onFetchBatch,
  onOpenOptions,
  onFetchYouTubeInfo,
  onOpenConvert,
  onOpenLocalPlay,
  activePlayerTrack,
  isPlaying,
  onPreviewResult,
  jobs,
  librarySourceIds,
  archiveTotalFound,
  archiveLoadingMore,
  onLoadMoreArchive,
  youtubeHasMore,
  youtubeLoadingMore,
  onLoadMoreYouTube,
  onPreviewArchiveTrack,
  onFetchArchiveTrack,
  onFetchAllArchiveTracks,
  onPreviewNozikaTrack,
  onFetchNozikaTrack,
  onFetchAllNozikaTracks,
  heroTitle = 'Fetch, search, and play MP3 audio.',
  heroSubtitle = 'Search songs, artists, or albums, paste audio links or multiple titles line-by-line, or play local audio files.',
  batchSearchEnabled = true,
  localPlayerEnabled = true,
  ads = [],
  adsEnabled = true,
}: FetchSearchViewProps) {
  const [showEmbed, setShowEmbed] = useState(false);
  const [watchVideo, setWatchVideo] = useState<SearchResult | null>(null);
  const [ytSort, setYtSort] = useState<'relevance' | 'views' | 'shortest' | 'longest'>('relevance');
  const [ytHideLive, setYtHideLive] = useState(false);
  const [selectedYtIds, setSelectedYtIds] = useState<Set<string>>(new Set());
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const [expandedBatchIdx, setExpandedBatchIdx] = useState<Set<number>>(new Set());
  const [expandedArchiveIds, setExpandedArchiveIds] = useState<Set<string>>(new Set());
  const [archiveDetails, setArchiveDetails] = useState<Record<string, ArchiveItemDetail>>({});
  const [archiveDetailLoading, setArchiveDetailLoading] = useState<Set<string>>(new Set());
  const [archiveDetailErrors, setArchiveDetailErrors] = useState<Record<string, string>>({});
  const [expandedNozikaIds, setExpandedNozikaIds] = useState<Set<string>>(new Set());
  const [nozikaDetails, setNozikaDetails] = useState<Record<string, NozikaAlbumDetail>>({});
  const [nozikaDetailLoading, setNozikaDetailLoading] = useState<Set<string>>(new Set());
  const [nozikaDetailErrors, setNozikaDetailErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!watchVideo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWatchVideo(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [watchVideo]);

  const looksLikeUrl = isYouTubeLikeUrl(query) || isNozikaLikeUrl(query) || isHearthisLikeUrl(query);
  const parsedBatchLines = parseBatchLines(batchText);

  const handleSubmitSingle = (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setShowEmbed(false);
    setSelectedYtIds(new Set());
    void onSearch(query.trim(), sourceFilter);
  };

  const handleSubmitBatch = (e: FormEvent) => {
    e.preventDefault();
    if (parsedBatchLines.length === 0) return;
    setExpandedBatchIdx(new Set());
    void onBatchSearch(parsedBatchLines);
  };

  const toggleExpandBatch = (idx: number) => {
    setExpandedBatchIdx((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const toggleArchiveItem = async (sourceId: string) => {
    const isCurrentlyExpanded = expandedArchiveIds.has(sourceId);
    setExpandedArchiveIds((prev) => {
      const next = new Set(prev);
      if (isCurrentlyExpanded) next.delete(sourceId);
      else next.add(sourceId);
      return next;
    });

    if (isCurrentlyExpanded || archiveDetails[sourceId] || archiveDetailLoading.has(sourceId)) {
      return;
    }

    setArchiveDetailLoading((prev) => {
      const next = new Set(prev);
      next.add(sourceId);
      return next;
    });
    setArchiveDetailErrors((prev) => {
      const next = { ...prev };
      delete next[sourceId];
      return next;
    });

    try {
      const res = await fetch(`/api/archive/${encodeURIComponent(sourceId)}`);
      const data = await readJsonResponse<ArchiveItemDetail & { error?: string }>(
        res,
        'Failed to load tracklist.'
      );
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load tracklist.');
      }
      setArchiveDetails((prev) => ({ ...prev, [sourceId]: data }));
    } catch (err) {
      setArchiveDetailErrors((prev) => ({
        ...prev,
        [sourceId]: err instanceof Error ? err.message : 'Failed to load Archive.org tracklist.',
      }));
    } finally {
      setArchiveDetailLoading((prev) => {
        const next = new Set(prev);
        next.delete(sourceId);
        return next;
      });
    }
  };

  const toggleNozikaItem = async (sourceId: string) => {
    const isCurrentlyExpanded = expandedNozikaIds.has(sourceId);
    setExpandedNozikaIds((prev) => {
      const next = new Set(prev);
      if (isCurrentlyExpanded) next.delete(sourceId);
      else next.add(sourceId);
      return next;
    });

    if (isCurrentlyExpanded || nozikaDetails[sourceId] || nozikaDetailLoading.has(sourceId)) {
      return;
    }

    setNozikaDetailLoading((prev) => {
      const next = new Set(prev);
      next.add(sourceId);
      return next;
    });
    setNozikaDetailErrors((prev) => {
      const next = { ...prev };
      delete next[sourceId];
      return next;
    });

    try {
      const res = await fetch(`/api/nozika/${encodeURIComponent(sourceId)}`);
      const data = await readJsonResponse<NozikaAlbumDetail & { error?: string }>(
        res,
        'Failed to load playlist.'
      );
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load playlist.');
      }
      setNozikaDetails((prev) => ({ ...prev, [sourceId]: data }));
    } catch (err) {
      setNozikaDetailErrors((prev) => ({
        ...prev,
        [sourceId]: err instanceof Error ? err.message : 'Failed to load Nozika playlist.',
      }));
    } finally {
      setNozikaDetailLoading((prev) => {
        const next = new Set(prev);
        next.delete(sourceId);
        return next;
      });
    }
  };

  const getJobStateForSource = (source: string, sourceId: string): ConversionJob | undefined => {
    return jobs.find(
      (j) =>
        j.source === source &&
        j.sourceId === sourceId &&
        (j.status === 'queued' || j.status === 'fetching' || j.status === 'converting' || j.status === 'tagging')
    );
  };

  const renderResultRow = (item: SearchResult, compact = false) => {
    const isCurrentPreview = activePlayerTrack?.id === item.id && isPlaying;
    const activeJob = getJobStateForSource(item.source, item.sourceId);
    const canPreview = Boolean(item.previewUrl);
    const isArchive = item.source === 'archive';
    const isNozika = item.source === 'nozika';
    const isPodcast = item.source === 'podcast';
    const isLibriVox = item.source === 'librivox';
    const isArchiveExpanded = isArchive && expandedArchiveIds.has(item.sourceId);
    const isNozikaExpanded = isNozika && expandedNozikaIds.has(item.sourceId);
    const archiveDetail = isArchive ? archiveDetails[item.sourceId] : undefined;
    const nozikaDetail = isNozika ? nozikaDetails[item.sourceId] : undefined;
    const trackCount = isArchive
      ? archiveDetail?.tracks.length ?? item.fileCount
      : isNozika
        ? nozikaDetail?.tracks.length ?? item.fileCount
        : isLibriVox
          ? item.fileCount
          : undefined;
    const isMultiTrackItem = (isArchive || isNozika) && (trackCount ?? 0) > 1;
    const savedInLib = !isMultiTrackItem && librarySourceIds.has(`${item.source}:${item.sourceId}`);

    return (
      <div key={item.id}>
        <div
          className={`flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 ${
            compact ? 'px-3.5 py-2.5' : 'px-4 py-3'
          } hover:bg-slate-50 dark:hover:bg-white/[0.025] transition-colors`}
        >
          <div className="flex items-center gap-3.5 flex-1 min-w-0">
            <div className="relative group shrink-0">
              <Artwork
                src={item.thumbnail}
                alt={item.title}
                seed={item.id}
                className={compact ? 'w-10 h-10 rounded-md' : 'w-12 h-12 rounded-md'}
              />
              {canPreview && (
                <button
                  type="button"
                  onClick={() => onPreviewResult(item)}
                  aria-label={isCurrentPreview ? `Pause ${item.title}` : `Preview ${item.title}`}
                  className={`absolute inset-0 rounded-md flex items-center justify-center bg-black/55 transition-opacity cursor-pointer ${
                    isCurrentPreview ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                  }`}
                >
                  {isCurrentPreview ? (
                    <Pause className="w-4 h-4 text-[#FB923C] fill-current" />
                  ) : (
                    <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                  )}
                </button>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-slate-900 dark:text-[#F1F3F6] truncate">{item.title}</div>
              <div className="text-xs text-slate-500 dark:text-[#98A2B3] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="truncate max-w-[200px]">{item.artist}</span>
                <span aria-hidden="true">·</span>
                <span>{sourceLabel(item.source)}</span>
                {item.durationText && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{item.durationText}</span>
                  </>
                )}
                {(isArchive || isNozika) && trackCount !== undefined && trackCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {trackCount} {trackCount === 1 ? 'track' : 'tracks'}
                    </span>
                  </>
                )}
                {!compact && item.plays !== undefined && item.plays > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{formatCount(item.plays)} plays</span>
                  </>
                )}
                {!compact && item.year && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{item.year}</span>
                  </>
                )}
                {!compact && item.genre && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="hidden md:inline truncate max-w-[160px]">{item.genre}</span>
                  </>
                )}
              </div>
              {!compact && (isArchive || isNozika || isPodcast || isLibriVox) && item.description && (
                <p
                  title={item.description}
                  className="text-[11px] text-slate-400 dark:text-[#6B7485] mt-0.5 truncate max-w-2xl"
                >
                  {item.description}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 justify-end">
            {(isArchive || isNozika) && (
              <button
                type="button"
                onClick={() => void (isArchive ? toggleArchiveItem(item.sourceId) : toggleNozikaItem(item.sourceId))}
                className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isArchiveExpanded || isNozikaExpanded
                    ? 'bg-orange-50 text-[#C2410C] dark:bg-[#F97316]/15 dark:text-[#FB923C]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.07]'
                }`}
              >
                <Disc3 className="w-3.5 h-3.5" />
                <span>{trackCount && trackCount > 1 ? `Tracks (${trackCount})` : 'Tracks'}</span>
                {isArchiveExpanded || isNozikaExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            )}

            {canPreview && (
              <button
                type="button"
                onClick={() => onPreviewResult(item)}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 dark:text-[#C4CBD6] dark:hover:text-white dark:hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isCurrentPreview ? <Pause className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#F97316]" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isCurrentPreview ? 'Pause' : 'Play'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenOptions(item)}
              title="Custom bitrate, trim, and ID3 tags"
              aria-label={`Options for ${item.title}`}
              className="h-8 w-8 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.07] inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>

            {activeJob ? (
              <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300 text-xs font-mono-tabular whitespace-nowrap shrink-0">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{activeJob.progress}%</span>
              </span>
            ) : savedInLib ? (
              <button
                type="button"
                onClick={() => void onQuickFetch(item)}
                title="Already in library — click to fetch another copy"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 dark:text-emerald-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Saved</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void onQuickFetch(item)}
                className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  item.directMp3Available
                    ? 'bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14]'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-[#F1F3F6]'
                }`}
              >
                <Download className="w-3.5 h-3.5" />
                <span>{item.directMp3Available ? 'Fetch MP3' : 'Try Fetch'}</span>
              </button>
            )}

            {item.source === 'youtube' && (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                title="Open on YouTube"
                aria-label={`Open ${item.title} on YouTube`}
                className="h-8 w-8 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:text-[#6B7485] dark:hover:text-white dark:hover:bg-white/[0.07] inline-flex items-center justify-center transition-colors shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>

        {isArchiveExpanded && (
          <ArchiveTracklistPanel
            detail={archiveDetail}
            loading={archiveDetailLoading.has(item.sourceId)}
            error={archiveDetailErrors[item.sourceId]}
            activePlayerTrack={activePlayerTrack}
            isPlaying={isPlaying}
            onPreviewTrack={onPreviewArchiveTrack}
            onFetchTrack={onFetchArchiveTrack}
            onFetchAllTracks={onFetchAllArchiveTracks}
          />
        )}

        {isNozikaExpanded && (
          <NozikaTracklistPanel
            detail={nozikaDetail}
            loading={nozikaDetailLoading.has(item.sourceId)}
            error={nozikaDetailErrors[item.sourceId]}
            activePlayerTrack={activePlayerTrack}
            isPlaying={isPlaying}
            onPreviewTrack={onPreviewNozikaTrack}
            onFetchTrack={onFetchNozikaTrack}
            onFetchAllTracks={onFetchAllNozikaTracks}
          />
        )}
      </div>
    );
  };

  const youtubeResultsRaw = useMemo(
    () => results.filter((r) => r.source === 'youtube'),
    [results]
  );

  // Prune any selected YouTube IDs that are no longer in the current results or are live
  useEffect(() => {
    setSelectedYtIds((prev) => {
      if (prev.size === 0) return prev;
      const validIds = new Set(youtubeResultsRaw.filter((v) => !v.isLive).map((v) => v.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [youtubeResultsRaw]);

  const sortedYoutubeResults = useMemo(() => {
    const base = ytHideLive ? youtubeResultsRaw.filter((v) => !v.isLive) : youtubeResultsRaw;
    if (ytSort === 'views') return [...base].sort((a, b) => (b.plays || 0) - (a.plays || 0));
    if (ytSort === 'shortest') return [...base].sort((a, b) => (a.durationSec || 999999) - (b.durationSec || 999999));
    if (ytSort === 'longest') return [...base].sort((a, b) => (b.durationSec || 0) - (a.durationSec || 0));
    return base;
  }, [youtubeResultsRaw, ytHideLive, ytSort]);

  const toggleSelectYt = (id: string) => {
    setSelectedYtIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllYt = (pool: SearchResult[]) => {
    const selectable = pool.filter((v) => !v.isLive);
    if (selectable.length === 0) return;
    const allSelected = selectable.every((v) => selectedYtIds.has(v.id));
    setSelectedYtIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const v of selectable) next.delete(v.id);
      } else {
        for (const v of selectable) next.add(v.id);
      }
      return next;
    });
  };

  const handleSubmitSelectedYt = async () => {
    const selectedItems = sortedYoutubeResults.filter((v) => !v.isLive && selectedYtIds.has(v.id));
    const fallbackItems =
      selectedItems.length > 0
        ? selectedItems
        : youtubeResultsRaw.filter((v) => !v.isLive && selectedYtIds.has(v.id));
    if (fallbackItems.length === 0 || batchSubmitting) return;
    setBatchSubmitting(true);
    try {
      await onFetchBatch(fallbackItems);
      setSelectedYtIds(new Set());
    } finally {
      setBatchSubmitting(false);
    }
  };

  const renderYouTubeBatchToolbar = (pool: SearchResult[]) => {
    const selectable = pool.filter((v) => !v.isLive);
    if (selectable.length === 0) return null;
    const selectedInPool = selectable.filter((v) => selectedYtIds.has(v.id)).length;
    const totalSelected = selectedYtIds.size;
    const allSelected = selectedInPool > 0 && selectedInPool === selectable.length;
    const someSelected = selectedInPool > 0 && !allSelected;

    return (
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08]">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            role="checkbox"
            aria-checked={allSelected ? true : someSelected ? 'mixed' : false}
            onClick={() => toggleSelectAllYt(pool)}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-[#E2E8F0] hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
          >
            <span
              className={`w-4 h-4 rounded flex items-center justify-center border transition-colors ${
                allSelected || someSelected
                  ? 'bg-[#C2410C] border-[#C2410C] text-white dark:bg-[#F97316] dark:border-[#F97316] dark:text-[#0C0F14]'
                  : 'border-slate-300 dark:border-white/25 bg-transparent'
              }`}
            >
              {allSelected ? (
                <Check className="w-3 h-3 stroke-[3]" />
              ) : someSelected ? (
                <span className="w-2 h-0.5 bg-current rounded-full" />
              ) : null}
            </span>
            <span>{allSelected ? 'Deselect all' : `Select all (${selectable.length})`}</span>
          </button>

          {totalSelected > 0 ? (
            <>
              <span aria-hidden="true" className="text-slate-300 dark:text-white/15">|</span>
              <span className="text-xs font-mono-tabular text-slate-700 dark:text-[#C4CBD6]">
                {totalSelected} selected · converts 1 by 1 · {defaultBitrate === 'auto' ? 'Auto' : `${defaultBitrate}k`} MP3
              </span>
              <button
                type="button"
                onClick={() => setSelectedYtIds(new Set())}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white transition-colors cursor-pointer"
              >
                Clear
              </button>
            </>
          ) : (
            <span className="text-xs text-slate-500 dark:text-[#6B7485] hidden sm:inline">
              Select multiple videos to fetch & convert 1 by 1
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={totalSelected === 0 || batchSubmitting}
          onClick={() => void handleSubmitSelectedYt()}
          className={`inline-flex items-center gap-2 h-9 px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
            totalSelected > 0
              ? 'bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14]'
              : 'bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-[#6B7485]'
          }`}
        >
          {batchSubmitting ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Queueing...</span>
            </>
          ) : (
            <>
              <Download className="w-3.5 h-3.5" />
              <span>
                {totalSelected > 0
                  ? `Fetch & Convert Selected (${totalSelected})`
                  : 'Fetch & Convert Selected'}
              </span>
            </>
          )}
        </button>
      </div>
    );
  };

  const renderYouTubeLine = (item: SearchResult) => {
    const activeJob = getJobStateForSource(item.source, item.sourceId);
    const isQueued = activeJob?.status === 'queued';
    const savedInLib = librarySourceIds.has(`${item.source}:${item.sourceId}`);
    const isSelected = !item.isLive && selectedYtIds.has(item.id);
    const viewsLabel =
      item.viewsText ||
      (item.plays !== undefined && item.plays > 0
        ? `${formatCount(item.plays)} ${item.isLive ? 'watching' : 'views'}`
        : '');

    return (
      <article
        key={item.id}
        className={`group flex items-start sm:items-center gap-3 sm:gap-4 px-3.5 sm:px-5 py-3.5 sm:py-4 transition-colors ${
          isSelected
            ? 'bg-orange-50/70 dark:bg-[#F97316]/[0.07]'
            : 'hover:bg-slate-50/80 dark:hover:bg-white/[0.025]'
        }`}
      >
        {/* Multi-select checkbox */}
        <div className="pt-1 sm:pt-0 shrink-0">
          {item.isLive ? (
            <span
              className="w-5 h-5 rounded border border-dashed border-slate-200 dark:border-white/10 inline-flex items-center justify-center"
              title="Live streams cannot be batch converted"
              aria-hidden="true"
            />
          ) : (
            <button
              type="button"
              role="checkbox"
              aria-checked={isSelected}
              aria-label={`Select ${item.title}`}
              onClick={() => toggleSelectYt(item.id)}
              className={`w-5 h-5 rounded flex items-center justify-center border transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[#C2410C] border-[#C2410C] text-white dark:bg-[#F97316] dark:border-[#F97316] dark:text-[#0C0F14]'
                  : 'border-slate-300 hover:border-[#C2410C] dark:border-white/25 dark:hover:border-[#F97316] bg-white dark:bg-transparent'
              }`}
            >
              {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </button>
          )}
        </div>

        {/* Widescreen 16:9 thumbnail + content line */}
        <div className="flex flex-1 flex-col lg:flex-row lg:items-center gap-3 lg:gap-5 min-w-0">
          <div className="flex flex-1 items-start sm:items-center gap-3.5 sm:gap-5 min-w-0">
            <button
              type="button"
              onClick={() => setWatchVideo(item)}
              aria-label={`Watch ${item.title}`}
              className="relative w-32 sm:w-48 md:w-56 aspect-video rounded-lg overflow-hidden bg-slate-900 shrink-0 text-left cursor-pointer"
            >
              <Artwork
                src={item.thumbnail}
                alt={item.title}
                seed={item.id}
                className="w-full h-full transition-transform duration-200 ease-out group-hover:scale-[1.03]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-80 group-hover:opacity-100 transition-opacity"
              />
              <span className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">
                <span className="w-11 h-11 rounded-full bg-black/75 border border-white/25 text-white flex items-center justify-center">
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </span>
              </span>
              {(item.isLive || item.durationText) && (
                <span
                  className={`absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded text-[11px] font-mono-tabular font-semibold tracking-tight ${
                    item.isLive ? 'bg-red-600 text-white' : 'bg-black/85 text-white'
                  }`}
                >
                  {item.isLive ? 'LIVE' : item.durationText}
                </span>
              )}
            </button>

            <div className="min-w-0 flex-1 space-y-1.5">
              <button
                type="button"
                onClick={() => setWatchVideo(item)}
                dir="auto"
                title={item.title}
                className="block w-full text-left text-[14px] sm:text-[15px] font-semibold text-slate-900 dark:text-[#F1F3F6] leading-snug line-clamp-2 hover:text-[#C2410C] dark:hover:text-[#FB923C] transition-colors cursor-pointer"
              >
                {item.title}
              </button>
              <div className="text-xs text-slate-500 dark:text-[#98A2B3] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <span dir="auto" className="font-medium text-slate-700 dark:text-[#C4CBD6] truncate max-w-[200px]">
                  {item.artist}
                </span>
                {viewsLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular whitespace-nowrap">{viewsLabel}</span>
                  </>
                )}
                {item.ago && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">{item.ago}</span>
                  </>
                )}
              </div>
              {item.description && (
                <p
                  dir="auto"
                  className="hidden sm:block text-xs text-slate-500 dark:text-[#6B7485] leading-relaxed line-clamp-2 max-w-2xl"
                >
                  {item.description}
                </p>
              )}
            </div>
          </div>

          {/* Right action cluster */}
          <div className="flex items-center gap-1.5 shrink-0 justify-start lg:justify-end">
            {item.isLive ? (
              <span className="inline-flex items-center h-9 px-3 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-xs font-medium text-slate-500 dark:text-[#98A2B3] whitespace-nowrap">
                Live stream
              </span>
            ) : isQueued ? (
              <span className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-slate-100 text-slate-700 dark:bg-white/[0.08] dark:text-[#C4CBD6] text-xs font-medium whitespace-nowrap">
                <Clock className="w-3.5 h-3.5" />
                <span>Queued</span>
              </span>
            ) : activeJob ? (
              <span className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300 text-xs font-mono-tabular whitespace-nowrap">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{activeJob.progress}%</span>
              </span>
            ) : savedInLib ? (
              <button
                type="button"
                onClick={() => void onQuickFetch(item)}
                title="Already in library — click to fetch another copy"
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 dark:text-emerald-300 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Saved</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void onQuickFetch(item)}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Fetch MP3</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setWatchVideo(item)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] dark:text-[#E2E8F0] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <Tv className="w-3.5 h-3.5" />
              <span>Watch</span>
            </button>

            {!item.isLive && (
              <button
                type="button"
                onClick={() => onOpenOptions(item)}
                title="Custom bitrate, trim, and ID3 tags"
                aria-label={`Options for ${item.title}`}
                className="h-9 w-9 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.07] inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            )}

            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              title="Open on YouTube"
              aria-label={`Open ${item.title} on YouTube`}
              className="h-9 w-9 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:text-[#6B7485] dark:hover:text-white dark:hover:bg-white/[0.07] inline-flex items-center justify-center transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </div>
      </article>
    );
  };

  const visibleResults =
    sourceFilter === 'all' ? results : results.filter((r) => r.source === sourceFilter);

  const nonYoutubeResults = useMemo(
    () => results.filter((r) => r.source !== 'youtube'),
    [results]
  );

  const audiusCount = results.filter((r) => r.source === 'audius').length;
  const hearthisCount = results.filter((r) => r.source === 'hearthis').length;
  const ccmixterCount = results.filter((r) => r.source === 'ccmixter').length;
  const podcastCount = results.filter((r) => r.source === 'podcast').length;
  const librivoxCount = results.filter((r) => r.source === 'librivox').length;
  const archiveCount = results.filter((r) => r.source === 'archive').length;
  const nozikaCount = results.filter((r) => r.source === 'nozika').length;
  const youtubeCount = youtubeResultsRaw.length;
  const youtubeLiveCount = youtubeResultsRaw.filter((v) => v.isLive).length;

  const batchDirectMatchCount = batchItems.filter((item) =>
    item.results.some((r) => r.directMp3Available)
  ).length;

  return (
    <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8">
      {/* Hero command deck with studio backdrop */}
      <section className="relative rounded-2xl overflow-hidden border border-slate-200/80 dark:border-white/[0.08] bg-[#13171F] shadow-sm dark:shadow-none">
        <img
          src="/src/assets/images/studio_hero_backdrop_1798388111423.jpg"
          alt="Audio mastering console in dark studio"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0C0F14] via-[#0C0F14]/82 to-[#0C0F14]/50"
        />

        <div className="relative p-6 sm:p-8 lg:p-10 space-y-5">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <h1
                className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#F1F3F6]"
                style={{ textWrap: 'balance' }}
              >
                {heroTitle}
              </h1>
              <p className="text-sm sm:text-base text-[#D0D5DD] leading-relaxed">
                {heroSubtitle}
              </p>
            </div>

            {batchSearchEnabled && (
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center gap-0.5 p-1 rounded-lg bg-black/50 border border-white/[0.18]">
                <button
                  type="button"
                  onClick={() => onSearchModeChange('single')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    searchMode === 'single'
                      ? 'bg-white text-slate-900'
                      : 'text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Single</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSearchModeChange('batch')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    searchMode === 'batch'
                      ? 'bg-white text-slate-900'
                      : 'text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>Multi-Line</span>
                </button>
              </div>
            </div>
            )}
          </div>

          {searchMode === 'single' ? (
            <form onSubmit={handleSubmitSingle} className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  {looksLikeUrl ? (
                    <Link2 className="w-4 h-4 text-[#FB923C] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  ) : (
                    <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  )}
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => onQueryChange(e.target.value)}
                    placeholder="Search a song, artist, or album, or paste an audio URL..."
                    className="w-full h-12 pl-11 pr-4 rounded-xl bg-white text-slate-900 placeholder-slate-500 border border-white/80 dark:bg-[#0C0F14]/90 dark:border-white/[0.14] text-sm sm:text-[15px] dark:text-[#F1F3F6] dark:placeholder-[#6B7485] focus:outline-none focus:border-[#F97316] transition-colors"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading || !query.trim()}
                  className="h-12 px-6 rounded-xl bg-[#F97316] hover:bg-[#FB923C] disabled:opacity-50 text-[#0C0F14] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Searching...</span>
                    </>
                  ) : looksLikeUrl ? (
                    <span>Fetch Link</span>
                  ) : (
                    <span>Search MP3</span>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {localPlayerEnabled && (
                  <button
                    type="button"
                    onClick={onOpenLocalPlay}
                    className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md bg-white text-slate-900 hover:bg-slate-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer mr-1"
                  >
                    <Headphones className="w-3.5 h-3.5 text-[#C2410C]" />
                    <span>Play Local File</span>
                  </button>
                  )}
                  <span className="text-xs text-[#CBD5E1] mr-0.5 hidden sm:inline">Try:</span>
                  {QUICK_QUERIES.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => {
                        onQueryChange(term);
                        setShowEmbed(false);
                        void onSearch(term, sourceFilter);
                      }}
                      className="h-7 px-2.5 rounded-md bg-white/[0.12] hover:bg-white/[0.2] text-xs text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {term}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-[#CBD5E1] whitespace-nowrap">Output MP3:</span>
                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-black/45 border border-white/[0.16]">
                    {BITRATES.map((br) => (
                      <button
                        key={br}
                        type="button"
                        onClick={() => onDefaultBitrateChange(br)}
                        title={br === 'auto' ? 'Auto-pick best MP3 bitrate (128–320 kbps) from the source audio' : `${br} kbps MP3`}
                        className={`px-2 py-1 rounded-md font-mono-tabular text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          defaultBitrate === br
                            ? 'bg-white text-slate-900 dark:bg-white/[0.16] dark:text-white'
                            : 'text-[#CBD5E1] hover:text-white'
                        }`}
                      >
                        {br === 'auto' ? 'Auto' : `${br}k`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmitBatch} className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5 items-stretch">
                <textarea
                  value={batchText}
                  onChange={(e) => onBatchTextChange(e.target.value)}
                  rows={5}
                  placeholder={'Paste one song title, artist, or audio URL per line (up to 25 lines)'}
                  className="flex-1 px-4 py-3 rounded-xl bg-white text-slate-900 placeholder-slate-500 border border-white/80 dark:bg-[#0C0F14]/90 dark:border-white/[0.14] text-sm dark:text-[#F1F3F6] dark:placeholder-[#6B7485] focus:outline-none focus:border-[#F97316] transition-colors resize-y min-h-[120px] leading-relaxed"
                />
                <div className="flex sm:flex-col gap-2 shrink-0">
                  <button
                    type="submit"
                    disabled={loading || parsedBatchLines.length === 0}
                    className="h-12 sm:h-auto sm:flex-1 px-6 rounded-xl bg-[#F97316] hover:bg-[#FB923C] disabled:opacity-50 text-[#0C0F14] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Searching...</span>
                      </>
                    ) : (
                      <span>Search All ({parsedBatchLines.length})</span>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenLocalPlay}
                    className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md bg-white text-slate-900 hover:bg-slate-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Headphones className="w-3.5 h-3.5 text-[#C2410C]" />
                    <span>Play Local File</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onBatchTextChange(SAMPLE_BATCH_LINES)}
                    className="h-7 px-2.5 rounded-md bg-white/[0.12] hover:bg-white/[0.2] text-xs text-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Load Sample List
                  </button>
                  {batchText.trim() && (
                    <button
                      type="button"
                      onClick={() => onBatchTextChange('')}
                      className="h-7 px-2.5 rounded-md bg-white/[0.08] hover:bg-white/[0.16] text-xs text-[#CBD5E1] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                  <span className="text-xs font-mono-tabular text-[#CBD5E1]">
                    {parsedBatchLines.length} / 25 lines
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-[#CBD5E1] whitespace-nowrap">Output MP3:</span>
                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-black/45 border border-white/[0.16]">
                    {BITRATES.map((br) => (
                      <button
                        key={br}
                        type="button"
                        onClick={() => onDefaultBitrateChange(br)}
                        title={br === 'auto' ? 'Auto-pick best MP3 bitrate (128–320 kbps) from the source audio' : `${br} kbps MP3`}
                        className={`px-2 py-1 rounded-md font-mono-tabular text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          defaultBitrate === br
                            ? 'bg-white text-slate-900 dark:bg-white/[0.16] dark:text-white'
                            : 'text-[#CBD5E1] hover:text-white'
                        }`}
                      >
                        {br === 'auto' ? 'Auto' : `${br}k`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </form>
          )}
        </div>
      </section>

      <AdSlot ads={ads} placement="home_top" enabled={adsEnabled} />

      {error && (
        <div className="flex items-start gap-3 px-4 py-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 dark:bg-red-500/10 dark:border-red-500/25 dark:text-red-200">
          <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Batch Multi-Line Search Results */}
      {searchMode === 'batch' ? (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.07] pb-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-[#F1F3F6]">
                Multi-Line Results
              </h2>
              {!loading && batchItems.length > 0 && (
                <div className="text-xs text-slate-500 dark:text-[#98A2B3] font-mono-tabular mt-0.5">
                  {batchItems.length} lines searched · {batchDirectMatchCount} with direct MP3 ready
                </div>
              )}
            </div>

            {batchDirectMatchCount > 0 && (
              <button
                type="button"
                onClick={() => void onFetchAllBestBatch()}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Fetch All Best MP3s ({batchDirectMatchCount})</span>
              </button>
            )}
          </div>

          {loading ? (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07]">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="p-4 space-y-3 animate-pulse">
                  <div className="h-4 w-48 rounded bg-slate-200 dark:bg-white/[0.06]" />
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-md bg-slate-200 dark:bg-white/[0.06]" />
                    <div className="flex-1 h-4 w-1/3 rounded bg-slate-100 dark:bg-white/[0.05]" />
                  </div>
                </div>
              ))}
            </div>
          ) : batchItems.length === 0 ? (
            <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] px-6 py-12 text-center space-y-3">
              <div className="font-display text-base font-medium text-slate-900 dark:text-[#F1F3F6]">
                Ready for multi-title search
              </div>
              <p className="text-sm text-slate-600 dark:text-[#98A2B3] max-w-md mx-auto">
                Paste several song titles, artists, or YouTube URLs (one per line) above, then press Search All to preview and fetch every best MP3 match at once.
              </p>
              <button
                type="button"
                onClick={() => {
                  onBatchTextChange(SAMPLE_BATCH_LINES);
                  void onBatchSearch(parseBatchLines(SAMPLE_BATCH_LINES));
                }}
                className="inline-flex items-center h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] text-sm font-semibold dark:text-[#0C0F14] cursor-pointer"
              >
                Try Sample 4-Line Search
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {batchItems.map((group, idx) => {
                const bestDirect = group.results.find((r) => r.directMp3Available) || group.results[0];
                const alternatives = group.results.filter((r) => r.id !== bestDirect?.id);
                const expanded = expandedBatchIdx.has(idx);

                return (
                  <div
                    key={`${group.query}-${idx}`}
                    className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-50/80 dark:bg-white/[0.025] border-b border-slate-100 dark:border-white/[0.06]">
                      <div className="flex items-center gap-2 min-w-0 text-xs">
                        <span className="font-mono-tabular text-slate-500 dark:text-[#6B7485] shrink-0">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <span className="font-medium text-slate-900 dark:text-[#F1F3F6] truncate">
                          {group.youtubeInfo ? group.youtubeInfo.title : group.query}
                        </span>
                        {group.youtubeInfo && (
                          <>
                            <span aria-hidden="true" className="text-slate-400">·</span>
                            <span className="text-slate-500 dark:text-[#98A2B3] shrink-0">YouTube Link</span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0 text-xs">
                        <span className="font-mono-tabular text-slate-500 dark:text-[#98A2B3]">
                          {group.results.length} {group.results.length === 1 ? 'match' : 'matches'}
                        </span>
                        {alternatives.length > 0 && (
                          <button
                            type="button"
                            onClick={() => toggleExpandBatch(idx)}
                            className="inline-flex items-center gap-1 font-medium text-[#C2410C] dark:text-[#FB923C] hover:underline cursor-pointer whitespace-nowrap"
                          >
                            <span>{expanded ? 'Hide' : `${alternatives.length} more`}</span>
                            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                        )}
                      </div>
                    </div>

                    {group.error ? (
                      <div className="px-4 py-3 text-xs text-red-600 dark:text-red-400">{group.error}</div>
                    ) : !bestDirect ? (
                      <div className="px-4 py-3 text-xs text-slate-500 dark:text-[#98A2B3]">
                        No matching audio found for this line.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                        {renderResultRow(bestDirect, true)}
                        {expanded && alternatives.map((alt) => renderResultRow(alt, true))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <>
          {/* YouTube URL resolved inspector */}
          {youtubeInfo && (
            <section className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
              <div className="p-5 sm:p-6 flex flex-col md:flex-row gap-5 items-stretch">
                <div className="w-full md:w-64 shrink-0">
                  {showEmbed ? (
                    <div className="aspect-video w-full rounded-lg overflow-hidden bg-black">
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${youtubeInfo.videoId}?autoplay=0`}
                        title={youtubeInfo.title}
                        className="w-full h-full border-0"
                        allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  ) : (
                    <Artwork
                      src={youtubeInfo.thumbnail}
                      alt={youtubeInfo.title}
                      seed={youtubeInfo.videoId}
                      className="aspect-video w-full rounded-lg"
                    />
                  )}
                </div>

                <div className="flex-1 min-w-0 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="text-xs text-slate-600 dark:text-[#98A2B3] flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>YouTube</span>
                      <span aria-hidden="true">·</span>
                      <span>{youtubeInfo.author}</span>
                      {youtubeInfo.durationSec > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{youtubeInfo.durationText}</span>
                        </>
                      )}
                      {youtubeInfo.views > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{formatCount(youtubeInfo.views)} views</span>
                        </>
                      )}
                    </div>
                    <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-[#F1F3F6] leading-snug">
                      {youtubeInfo.title}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-[#98A2B3] leading-relaxed max-w-2xl">
                      {youtubeInfo.directExtractionNote}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void onFetchYouTubeInfo(youtubeInfo)}
                      className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Try Direct Fetch</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEmbed((prev) => !prev)}
                      className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-sm font-medium dark:text-[#F1F3F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Tv className="w-4 h-4" />
                      <span>{showEmbed ? 'Hide Preview' : 'Watch Video'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenConvert}
                      className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-sm font-medium dark:text-[#F1F3F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Convert Downloaded File</span>
                    </button>
                    <a
                      href={youtubeInfo.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Open YouTube</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Single search results section */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.07] pb-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-[#F1F3F6]">
                  {youtubeInfo ? 'Matching MP3 Streams' : 'Search Results'}
                </h2>
                {!loading && results.length > 0 && (
                  <div className="text-xs text-slate-500 dark:text-[#98A2B3] font-mono-tabular mt-0.5">
                    {results.length} {results.length === 1 ? 'result' : 'results'}
                  </div>
                )}
              </div>

              {(() => {
                const sourceCounts: Record<SearchSourceFilter, number> = {
                  all: results.length,
                  audius: audiusCount,
                  hearthis: hearthisCount,
                  ccmixter: ccmixterCount,
                  podcast: podcastCount,
                  librivox: librivoxCount,
                  archive: archiveCount,
                  nozika: nozikaCount,
                  youtube: youtubeCount,
                };
                const nonEmptyTabs = SOURCE_TABS.filter(
                  (tab) => tab.id !== 'all' && sourceCounts[tab.id] > 0
                );
                const shouldShowBar =
                  !loading &&
                  results.length > 0 &&
                  (nonEmptyTabs.length >= 2 ||
                    (nonEmptyTabs.length === 1 &&
                      sourceFilter !== 'all' &&
                      sourceFilter !== nonEmptyTabs[0].id));
                if (!shouldShowBar) return null;
                const tabsToShow = [SOURCE_TABS[0], ...nonEmptyTabs];
                return (
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F1F3F6] dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] overflow-x-auto">
                    {tabsToShow.map((tab) => {
                      const active = sourceFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => onSourceFilterChange(tab.id)}
                          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-white/[0.12] dark:text-white dark:shadow-none'
                              : 'text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {loading ? (
              sourceFilter === 'youtube' ? (
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06] rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
                  {[0, 1, 2, 3, 4, 5].map((idx) => (
                    <div key={idx} className="flex items-center gap-4 px-5 py-4 animate-pulse">
                      <div className="w-5 h-5 rounded bg-slate-200 dark:bg-white/[0.06] shrink-0" />
                      <div className="w-40 sm:w-52 aspect-video rounded-lg bg-slate-200 dark:bg-white/[0.06] shrink-0" />
                      <div className="flex-1 space-y-2.5">
                        <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-white/[0.06]" />
                        <div className="h-3 w-1/3 rounded bg-slate-100 dark:bg-white/[0.05]" />
                      </div>
                      <div className="hidden sm:flex gap-2 shrink-0">
                        <div className="h-9 w-28 rounded-lg bg-slate-200 dark:bg-white/[0.06]" />
                        <div className="h-9 w-20 rounded-lg bg-slate-100 dark:bg-white/[0.05]" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06] rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07]">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <div key={idx} className="flex items-center gap-4 px-4 py-3.5 animate-pulse">
                      <div className="w-12 h-12 rounded-md bg-slate-200 dark:bg-white/[0.06] shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-4 w-2/5 rounded bg-slate-200 dark:bg-white/[0.06]" />
                        <div className="h-3 w-1/4 rounded bg-slate-100 dark:bg-white/[0.05]" />
                      </div>
                      <div className="h-8 w-24 rounded-md bg-slate-200 dark:bg-white/[0.06] shrink-0" />
                    </div>
                  ))}
                </div>
              )
            ) : sourceFilter === 'youtube' ? (
              youtubeCount === 0 ? (
                <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] px-6 py-14 text-center space-y-3">
                  <div className="font-display text-base font-medium text-slate-900 dark:text-[#F1F3F6]">
                    No YouTube videos loaded for this search
                  </div>
                  <p className="text-sm text-slate-600 dark:text-[#98A2B3] max-w-md mx-auto">
                    Run a search with the YouTube filter active to load up to 40 videos by line with multi-select 1-by-1 MP3 conversion.
                  </p>
                  {query.trim() && (
                    <button
                      type="button"
                      onClick={() => void onSearch(query.trim(), 'youtube')}
                      className="inline-flex items-center h-10 px-5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] text-sm font-semibold dark:text-[#0C0F14] cursor-pointer"
                    >
                      Search YouTube Videos
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-6">
                  {/* YouTube sort & live filter controls */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-600 dark:text-[#98A2B3] font-mono-tabular">
                      Showing {sortedYoutubeResults.length} YouTube {sortedYoutubeResults.length === 1 ? 'video' : 'videos'}
                      {youtubeHasMore ? ' · more available' : ''}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {youtubeLiveCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setYtHideLive((prev) => !prev)}
                          className={`h-8 px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                            ytHideLive
                              ? 'bg-[#C2410C] text-white border-[#C2410C] dark:bg-[#F97316] dark:text-[#0C0F14] dark:border-[#F97316]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-[#13171F] dark:text-[#C4CBD6] dark:border-white/[0.1] dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          {ytHideLive ? `Hiding Live (${youtubeLiveCount})` : `Hide Live (${youtubeLiveCount})`}
                        </button>
                      )}
                      <div className="flex items-center gap-0.5 p-1 rounded-lg bg-[#F1F3F6] dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07]">
                        {(
                          [
                            { id: 'relevance', label: 'Relevance' },
                            { id: 'views', label: 'Most Viewed' },
                            { id: 'shortest', label: 'Shortest' },
                            { id: 'longest', label: 'Longest' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setYtSort(opt.id)}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                              ytSort === opt.id
                                ? 'bg-white text-slate-900 shadow-xs dark:bg-white/[0.12] dark:text-white dark:shadow-none'
                                : 'text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Multi-select 1-by-1 batch toolbar */}
                  {renderYouTubeBatchToolbar(sortedYoutubeResults)}

                  {/* Clean horizontal YouTube lines */}
                  <div className="divide-y divide-slate-100 dark:divide-white/[0.06] rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
                    {sortedYoutubeResults.map((item) => renderYouTubeLine(item))}
                  </div>

                  {youtubeHasMore && (
                    <div className="flex items-center justify-center pt-2">
                      <button
                        type="button"
                        disabled={youtubeLoadingMore}
                        onClick={() => void onLoadMoreYouTube()}
                        className="inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 dark:bg-[#13171F] dark:hover:bg-white/[0.06] dark:border-white/[0.12] dark:text-[#F1F3F6] text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                      >
                        {youtubeLoadingMore ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin text-[#C2410C] dark:text-[#F97316]" />
                            <span>Loading more YouTube videos...</span>
                          </>
                        ) : (
                          <span>Load More YouTube Videos ({youtubeCount} loaded)</span>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )
            ) : visibleResults.length === 0 ? (
              <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] px-6 py-12 text-center space-y-3">
                <div className="font-display text-base font-medium text-slate-900 dark:text-[#F1F3F6]">
                  {results.length > 0 ? 'No results in this source filter' : 'Start searching for audio'}
                </div>
                <p className="text-sm text-slate-600 dark:text-[#98A2B3] max-w-md mx-auto">
                  {results.length > 0
                    ? 'Switch to All Sources to view tracks returned from other providers.'
                    : 'Enter a track name, artist, keyword, or audio link above to preview streams and fetch tagged MP3 files.'}
                </p>
                {results.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onSourceFilterChange('all')}
                    className="inline-flex items-center h-9 px-4 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-sm font-medium dark:text-[#F1F3F6] cursor-pointer"
                  >
                    Show All Sources
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-8">
                {/* YouTube results shown first at the top in All Sources */}
                {sourceFilter === 'all' && youtubeCount > 0 && !youtubeInfo && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.07] pb-3">
                      <div>
                        <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-[#F1F3F6]">
                          YouTube Videos
                        </h3>
                        <div className="text-xs text-slate-500 dark:text-[#98A2B3] font-mono-tabular mt-0.5">
                          {youtubeCount} videos loaded{youtubeHasMore ? ' · more available' : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSourceFilterChange('youtube')}
                        className="h-9 px-4 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.07] dark:hover:bg-white/[0.14] dark:text-[#F1F3F6] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Expand YouTube View ({youtubeCount})
                      </button>
                    </div>

                    {renderYouTubeBatchToolbar(youtubeResultsRaw.slice(0, 12))}

                    <div className="divide-y divide-slate-100 dark:divide-white/[0.06] rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] overflow-hidden">
                      {youtubeResultsRaw.slice(0, 12).map((item) => renderYouTubeLine(item))}
                    </div>

                    {(youtubeCount > 12 || youtubeHasMore) && (
                      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                        {youtubeCount > 12 && (
                          <button
                            type="button"
                            onClick={() => onSourceFilterChange('youtube')}
                            className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 dark:bg-[#13171F] dark:hover:bg-white/[0.06] dark:border-white/[0.1] dark:text-[#F1F3F6] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <span>Show All {youtubeCount} YouTube Videos</span>
                          </button>
                        )}
                        {youtubeHasMore && (
                          <button
                            type="button"
                            disabled={youtubeLoadingMore}
                            onClick={() => {
                              onSourceFilterChange('youtube');
                              void onLoadMoreYouTube();
                            }}
                            className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                          >
                            {youtubeLoadingMore ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Loading more...</span>
                              </>
                            ) : (
                              <span>Load More YouTube Videos</span>
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Other sources list directly below YouTube */}
                {(sourceFilter === 'all' ? nonYoutubeResults : visibleResults).length > 0 && (
                  <div className="space-y-4">
                    {sourceFilter === 'all' && youtubeCount > 0 && !youtubeInfo && (
                      <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.07] pb-3 pt-2">
                        <div>
                          <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-[#F1F3F6]">
                            Other Sources
                          </h3>
                          <div className="text-xs text-slate-500 dark:text-[#98A2B3] font-mono-tabular mt-0.5">
                            {nonYoutubeResults.length} audio results
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="divide-y divide-slate-100 dark:divide-white/[0.06] rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] overflow-hidden">
                      {(sourceFilter === 'all' ? nonYoutubeResults : visibleResults).map((item) => renderResultRow(item, false))}
                    </div>
                  </div>
                )}

                {(sourceFilter === 'all' || sourceFilter === 'archive') &&
                  archiveCount < archiveTotalFound &&
                  !youtubeInfo && (
                    <div className="flex items-center justify-center pt-1">
                      <button
                        type="button"
                        disabled={archiveLoadingMore}
                        onClick={() => void onLoadMoreArchive()}
                        className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 dark:bg-[#13171F] dark:hover:bg-white/[0.05] dark:border-white/[0.09] dark:text-[#F1F3F6] text-xs font-medium transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
                      >
                        {archiveLoadingMore ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C2410C] dark:text-[#F97316]" />
                            <span>Loading more Archive.org items...</span>
                          </>
                        ) : (
                          <span>
                            Load More Archive.org ({archiveCount.toLocaleString()} of {archiveTotalFound.toLocaleString()})
                          </span>
                        )}
                      </button>
                    </div>
                  )}
              </div>
            )}
          </section>
        </>
      )}

      <AdSlot ads={ads} placement="home_mid" enabled={adsEnabled} />

      {/* Clean in-app YouTube video preview modal */}
      {watchVideo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setWatchVideo(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={watchVideo.title}
            className="w-full max-w-4xl rounded-2xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.1] overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08]">
              <div className="min-w-0">
                <h3 dir="auto" className="text-sm sm:text-base font-semibold text-slate-900 dark:text-[#F1F3F6] truncate">
                  {watchVideo.title}
                </h3>
                <div className="text-xs text-slate-500 dark:text-[#98A2B3] truncate mt-0.5">
                  {watchVideo.artist}
                  {watchVideo.viewsText ? ` · ${watchVideo.viewsText}` : ''}
                  {watchVideo.ago ? ` · ${watchVideo.ago}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWatchVideo(null)}
                aria-label="Close video preview"
                className="h-9 w-9 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.08] inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="aspect-video w-full bg-black">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${watchVideo.sourceId}?autoplay=1`}
                title={watchVideo.title}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-200 dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                {!watchVideo.isLive && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        void onQuickFetch(watchVideo);
                        setWatchVideo(null);
                      }}
                      className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Fetch MP3</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenOptions(watchVideo);
                        setWatchVideo(null);
                      }}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.07] dark:hover:bg-white/[0.14] dark:text-[#F1F3F6] text-xs font-medium transition-colors cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Options</span>
                    </button>
                  </>
                )}
              </div>
              <a
                href={watchVideo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white transition-colors"
              >
                <span>Open on YouTube</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
