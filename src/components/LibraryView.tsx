import { useEffect, useState } from 'react';
import {
  Search,
  Play,
  Pause,
  Download,
  Tag,
  Trash2,
  Upload,
  Headphones,
  Check,
  Archive,
  Loader2,
} from 'lucide-react';
import type { AudioSource, LibrarySort, LibraryTrack, PlayerTrack } from '../types';
import { formatBytes, formatTime } from '../lib/format';
import { downloadTracksZip } from '../lib/http';
import { Artwork } from './Artwork';

interface LibraryViewProps {
  tracks: LibraryTrack[];
  totalCount: number;
  totalBytes: number;
  loading: boolean;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  sourceFilter: 'all' | AudioSource;
  onSourceFilterChange: (s: 'all' | AudioSource) => void;
  sortBy: LibrarySort;
  onSortByChange: (s: LibrarySort) => void;
  activePlayerTrack: PlayerTrack | null;
  isPlaying: boolean;
  onPlayTrack: (track: LibraryTrack) => void;
  onEditTags: (track: LibraryTrack) => void;
  onDeleteTrack: (id: string) => Promise<void>;
  onOpenSearch: () => void;
  onOpenConvert: () => void;
  onOpenLocalPlay: () => void;
}

export function LibraryView({
  tracks,
  totalCount,
  totalBytes,
  loading,
  searchQuery,
  onSearchQueryChange,
  sourceFilter,
  onSourceFilterChange,
  sortBy,
  onSortByChange,
  activePlayerTrack,
  isPlaying,
  onPlayTrack,
  onEditTags,
  onDeleteTrack,
  onOpenSearch,
  onOpenConvert,
  onOpenLocalPlay,
}: LibraryViewProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(tracks.map((t) => t.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [tracks]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected = tracks.length > 0 && tracks.every((t) => selectedIds.has(t.id));
  const someSelected = tracks.some((t) => selectedIds.has(t.id)) && !allSelected;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(tracks.map((t) => t.id)));
    }
  };

  const handleDownloadZip = async (mode: 'all' | 'selected') => {
    if (zipBusy) return;
    setZipError(null);
    setZipBusy(true);
    try {
      if (mode === 'all') {
        const isFiltered = Boolean(searchQuery.trim()) || sourceFilter !== 'all';
        if (isFiltered && tracks.length > 0) {
          await downloadTracksZip({ ids: tracks.map((t) => t.id) });
        } else {
          await downloadTracksZip({ all: true });
        }
      } else {
        const ids = tracks.filter((t) => selectedIds.has(t.id)).map((t) => t.id);
        await downloadTracksZip({ ids });
      }
    } catch (err) {
      setZipError(err instanceof Error ? err.message : 'Could not download ZIP archive.');
    } finally {
      setZipBusy(false);
    }
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-white/[0.07] pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-[#F1F3F6]">
            MP3 Library
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#98A2B3] mt-1 font-mono-tabular">
            {totalCount} {totalCount === 1 ? 'file' : 'files'} · {formatBytes(totalBytes)} total
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tracks.length > 0 && (
            <button
              type="button"
              disabled={zipBusy}
              onClick={() => void handleDownloadZip('all')}
              className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-xs font-medium dark:text-[#F1F3F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {zipBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
              <span>
                {searchQuery.trim() || sourceFilter !== 'all'
                  ? `Download Shown ZIP (${tracks.length})`
                  : `Download All ZIP (${totalCount})`}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenLocalPlay}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-xs font-medium dark:text-[#F1F3F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>Play File</span>
          </button>
          <button
            type="button"
            onClick={onOpenConvert}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-xs font-medium dark:text-[#F1F3F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Convert File</span>
          </button>
          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] text-xs font-semibold dark:text-[#0C0F14] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Find Tracks</span>
          </button>
        </div>
      </div>

      {/* Filter & search toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 dark:text-[#6B7485] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Filter your MP3 files by title, artist, album, genre..."
            className="w-full h-10 pl-10 pr-3 rounded-lg bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] text-sm text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316] transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Sort library"
            value={sortBy}
            onChange={(e) => onSortByChange(e.target.value as LibrarySort)}
            className="h-9 px-3 rounded-lg bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] text-xs font-medium text-slate-900 dark:text-[#F1F3F6] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316] cursor-pointer"
          >
            <option value="newest">Newest First</option>
            <option value="title">Title A–Z</option>
            <option value="duration">Longest</option>
            <option value="size">Largest File</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="divide-y divide-slate-100 dark:divide-white/[0.06] rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07]">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="flex items-center gap-4 px-4 py-3.5 animate-pulse">
              <div className="w-11 h-11 rounded-md bg-slate-200 dark:bg-white/[0.06] shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-1/3 rounded bg-slate-200 dark:bg-white/[0.06]" />
                <div className="h-3 w-1/4 rounded bg-slate-100 dark:bg-white/[0.05]" />
              </div>
              <div className="h-8 w-20 rounded bg-slate-200 dark:bg-white/[0.06]" />
            </div>
          ))}
        </div>
      ) : tracks.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] px-6 py-16 text-center space-y-3">
          <div className="font-display text-lg font-medium text-slate-900 dark:text-[#F1F3F6]">
            {totalCount === 0 ? 'Your MP3 library is empty' : 'No matching MP3 files'}
          </div>
          <p className="text-sm text-slate-600 dark:text-[#98A2B3] max-w-md mx-auto">
            {totalCount === 0
              ? 'Search and fetch audio tracks, or upload a local file to convert to MP3.'
              : 'Try clearing your search filter.'}
          </p>
          <div className="flex items-center justify-center gap-2.5 pt-2">
            {totalCount === 0 ? (
              <>
                <button
                  type="button"
                  onClick={onOpenSearch}
                  className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] text-sm font-semibold dark:text-[#0C0F14] cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  <span>Search Tracks</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenConvert}
                  className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-sm font-medium dark:text-[#F1F3F6] cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Convert File</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onSearchQueryChange('');
                  onSourceFilterChange('all');
                }}
                className="inline-flex items-center h-9 px-4 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-sm font-medium dark:text-[#F1F3F6] cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {zipError && (
            <div className="px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 dark:bg-red-500/10 dark:border-red-500/20 dark:text-red-200">
              {zipError}
            </div>
          )}

          {/* Multi-select ZIP download toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07]">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                role="checkbox"
                aria-checked={allSelected ? true : someSelected ? 'mixed' : false}
                onClick={toggleSelectAll}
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
                <span>{allSelected ? 'Deselect all' : `Select all (${tracks.length})`}</span>
              </button>

              {selectedIds.size > 0 ? (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-white/15">|</span>
                  <span className="text-xs font-mono-tabular text-slate-700 dark:text-[#C4CBD6]">
                    {selectedIds.size} selected
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white transition-colors cursor-pointer"
                  >
                    Clear
                  </button>
                </>
              ) : (
                <span className="text-xs text-slate-500 dark:text-[#6B7485] hidden sm:inline">
                  Select tracks to download together as a ZIP file
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  disabled={zipBusy}
                  onClick={() => void handleDownloadZip('selected')}
                  className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {zipBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
                  <span>Download Selected ZIP ({selectedIds.size})</span>
                </button>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] overflow-hidden overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[720px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.07] text-[11px] font-medium text-slate-500 dark:text-[#98A2B3] bg-slate-50/70 dark:bg-transparent">
                  <th className="py-3 pl-4 pr-2 w-10">
                    <span className="sr-only">Select</span>
                  </th>
                  <th className="py-3 pl-2 pr-3 font-medium">Track</th>
                  <th className="py-3 px-3 font-medium text-right">Duration</th>
                  <th className="py-3 px-3 font-medium text-right">Bitrate</th>
                  <th className="py-3 px-3 font-medium text-right">Size</th>
                  <th className="py-3 pl-3 pr-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                {tracks.map((track) => {
                  const isCurrent = activePlayerTrack?.id === track.id && isPlaying;
                  const confirming = confirmDeleteId === track.id;
                  const isSelected = selectedIds.has(track.id);

                  return (
                    <tr
                      key={track.id}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-orange-50/70 dark:bg-[#F97316]/[0.07]'
                          : 'hover:bg-slate-50 dark:hover:bg-white/[0.025]'
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2 w-10">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={isSelected}
                          aria-label={`Select ${track.title}`}
                          onClick={() => toggleSelect(track.id)}
                          className={`w-4.5 h-4.5 rounded flex items-center justify-center border transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#C2410C] border-[#C2410C] text-white dark:bg-[#F97316] dark:border-[#F97316] dark:text-[#0C0F14]'
                              : 'border-slate-300 hover:border-[#C2410C] dark:border-white/25 dark:hover:border-[#F97316] bg-white dark:bg-transparent'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                        </button>
                      </td>
                      <td className="py-2.5 pl-2 pr-3">
                        <div className="flex items-center gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => onPlayTrack(track)}
                          aria-label={isCurrent ? `Pause ${track.title}` : `Play ${track.title}`}
                          className="relative group shrink-0 cursor-pointer"
                        >
                          <Artwork
                            src={track.thumbnail}
                            alt={track.title}
                            seed={track.id}
                            className="w-10 h-10 rounded-md"
                          />
                          <span
                            className={`absolute inset-0 rounded-md flex items-center justify-center bg-black/55 transition-opacity ${
                              isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                            }`}
                          >
                            {isCurrent ? (
                              <Pause className="w-4 h-4 text-[#FB923C] fill-current" />
                            ) : (
                              <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                            )}
                          </span>
                        </button>
                        <div className="min-w-0">
                          <div className={`text-sm font-medium truncate max-w-[280px] ${isCurrent ? 'text-[#C2410C] dark:text-[#FB923C]' : 'text-slate-900 dark:text-[#F1F3F6]'}`}>
                            {track.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-[#98A2B3] truncate max-w-[280px]">
                            {track.artist}
                            {track.album ? ` · ${track.album}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-xs font-mono-tabular text-slate-700 dark:text-[#C4CBD6] text-right whitespace-nowrap">
                      {track.durationSec > 0 ? formatTime(track.durationSec) : '--:--'}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-mono-tabular text-slate-700 dark:text-[#C4CBD6] text-right whitespace-nowrap">
                      {track.bitrate} kbps
                    </td>
                    <td className="py-2.5 px-3 text-xs font-mono-tabular text-slate-500 dark:text-[#98A2B3] text-right whitespace-nowrap">
                      {formatBytes(track.sizeBytes)}
                    </td>

                    <td className="py-2.5 pl-3 pr-4">
                      <div className="flex items-center justify-end gap-1.5">
                        {confirming ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                void onDeleteTrack(track.id);
                                setConfirmDeleteId(null);
                              }}
                              className="h-7 px-2.5 rounded-md bg-red-600 hover:bg-red-500 text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-7 px-2 rounded-md text-[11px] text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white cursor-pointer whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onEditTags(track)}
                              title="Edit ID3 tags"
                              aria-label={`Edit tags for ${track.title}`}
                              className="h-8 w-8 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.07] inline-flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Tag className="w-3.5 h-3.5" />
                            </button>
                            <a
                              href={track.downloadUrl}
                              download
                              title="Download MP3 file"
                              aria-label={`Download ${track.title} as MP3`}
                              className="h-8 px-2.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.07] dark:hover:bg-white/[0.14] text-xs font-medium dark:text-[#F1F3F6] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>MP3</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(track.id)}
                              title="Delete MP3"
                              aria-label={`Delete ${track.title}`}
                              className="h-8 w-8 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:text-[#6B7485] dark:hover:text-red-400 dark:hover:bg-red-500/10 inline-flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </div>
  );
}
