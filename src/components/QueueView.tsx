import { useEffect, useState } from 'react';
import {
  Play,
  Download,
  Trash2,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Upload,
  Clock,
  X,
  Check,
  Archive,
} from 'lucide-react';
import type { ConversionJob, LibraryTrack } from '../types';
import { formatTime, sourceLabel } from '../lib/format';
import { downloadTracksZip } from '../lib/http';
import { Artwork } from './Artwork';

interface QueueViewProps {
  jobs: ConversionJob[];
  onPlayTrack: (track: LibraryTrack) => void;
  onDeleteJob: (id: string) => Promise<void>;
  onSearchSimilar: (query: string) => void;
  onOpenSearch: () => void;
  onOpenConvert: () => void;
  zipDownloadsEnabled?: boolean;
}

export function QueueView({
  jobs,
  onPlayTrack,
  onDeleteJob,
  onSearchSimilar,
  onOpenSearch,
  onOpenConvert,
  zipDownloadsEnabled = true,
}: QueueViewProps) {
  const [selectedTrackIds, setSelectedTrackIds] = useState<Set<string>>(new Set());
  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);

  const runningJobs = jobs.filter(
    (j) => j.status === 'fetching' || j.status === 'converting' || j.status === 'tagging'
  );
  const queuedJobs = jobs
    .filter((j) => j.status === 'queued')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const finishedJobs = jobs
    .filter((j) => j.status === 'completed' || j.status === 'failed')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const orderedJobs = [...runningJobs, ...queuedJobs, ...finishedJobs];
  const queuedPositionById = new Map<string, number>();
  queuedJobs.forEach((j, idx) => queuedPositionById.set(j.id, idx + 1));

  const downloadableTracks = finishedJobs
    .filter((j): j is ConversionJob & { track: LibraryTrack } => j.status === 'completed' && Boolean(j.track))
    .map((j) => j.track);
  const downloadableIds = downloadableTracks.map((t) => t.id);

  useEffect(() => {
    setSelectedTrackIds((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(downloadableIds);
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [downloadableIds.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const allSelected =
    downloadableIds.length > 0 && downloadableIds.every((id) => selectedTrackIds.has(id));
  const someSelected = downloadableIds.some((id) => selectedTrackIds.has(id)) && !allSelected;

  const toggleSelectTrack = (trackId: string) => {
    setSelectedTrackIds((prev) => {
      const next = new Set(prev);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return next;
    });
  };

  const toggleSelectAllTracks = () => {
    if (allSelected) {
      setSelectedTrackIds(new Set());
    } else {
      setSelectedTrackIds(new Set(downloadableIds));
    }
  };

  const handleDownloadZip = async (mode: 'all' | 'selected') => {
    if (zipBusy) return;
    setZipError(null);
    setZipBusy(true);
    try {
      const ids =
        mode === 'all'
          ? downloadableIds
          : downloadableIds.filter((id) => selectedTrackIds.has(id));
      await downloadTracksZip({ ids });
    } catch (err) {
      setZipError(err instanceof Error ? err.message : 'Could not download ZIP archive.');
    } finally {
      setZipBusy(false);
    }
  };

  const completedCount = jobs.filter((j) => j.status === 'completed').length;

  const handleClearFinished = () => {
    finishedJobs.forEach((j) => {
      void onDeleteJob(j.id);
    });
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-white/[0.07] pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-[#F1F3F6]">
            Conversion Queue
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#98A2B3] mt-1 font-mono-tabular">
            {runningJobs.length} running · {queuedJobs.length} waiting · {completedCount} completed · {jobs.length} total
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {zipDownloadsEnabled && downloadableIds.length > 0 && (
            <button
              type="button"
              disabled={zipBusy}
              onClick={() => void handleDownloadZip('all')}
              className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-xs font-medium dark:text-[#F1F3F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {zipBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
              <span>Download All ZIP ({downloadableIds.length})</span>
            </button>
          )}
          {finishedJobs.length > 0 && (
            <button
              type="button"
              onClick={handleClearFinished}
              className="h-9 px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-xs font-medium dark:text-[#F1F3F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Clear Finished
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSearch}
            className="h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] text-xs font-semibold dark:text-[#0C0F14] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            New Fetch
          </button>
        </div>
      </div>

      {zipError && (
        <div className="px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 dark:bg-red-500/10 dark:border-red-500/20 dark:text-red-200">
          {zipError}
        </div>
      )}

      {queuedJobs.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-lg bg-orange-50/70 dark:bg-[#F97316]/[0.08] border border-orange-200/80 dark:border-[#F97316]/20 text-xs text-slate-800 dark:text-[#E2E8F0]">
          <div className="flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#FB923C] shrink-0" />
            <span>
              Converting strictly <strong className="font-semibold">1 by 1</strong> — {runningJobs.length > 0 ? '1 running' : 'starting next'} ·{' '}
              <span className="font-mono-tabular">{queuedJobs.length}</span> waiting in queue. Automatically advances to the next track after each finishes.
            </span>
          </div>
        </div>
      )}

      {zipDownloadsEnabled && downloadableIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07]">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              role="checkbox"
              aria-checked={allSelected ? true : someSelected ? 'mixed' : false}
              onClick={toggleSelectAllTracks}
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
              <span>{allSelected ? 'Deselect completed' : `Select completed (${downloadableIds.length})`}</span>
            </button>

            {selectedTrackIds.size > 0 ? (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-white/15">|</span>
                <span className="text-xs font-mono-tabular text-slate-700 dark:text-[#C4CBD6]">
                  {selectedTrackIds.size} selected
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedTrackIds(new Set())}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white transition-colors cursor-pointer"
                >
                  Clear
                </button>
              </>
            ) : (
              <span className="text-xs text-slate-500 dark:text-[#6B7485] hidden sm:inline">
                Select finished tracks to download together as a ZIP file
              </span>
            )}
          </div>

          {selectedTrackIds.size > 0 && (
            <button
              type="button"
              disabled={zipBusy}
              onClick={() => void handleDownloadZip('selected')}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {zipBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
              <span>Download Selected ZIP ({selectedTrackIds.size})</span>
            </button>
          )}
        </div>
      )}

      {orderedJobs.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] px-6 py-16 text-center space-y-3">
          <div className="font-display text-lg font-medium text-slate-900 dark:text-[#F1F3F6]">Queue is empty</div>
          <p className="text-sm text-slate-600 dark:text-[#98A2B3] max-w-md mx-auto">
            Fetched tracks and local file conversions appear here and run 1 by 1 with real-time FFmpeg encoding progress.
          </p>
          <div className="flex items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onOpenSearch}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] text-sm font-semibold dark:text-[#0C0F14] cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>Search Audio</span>
            </button>
            <button
              type="button"
              onClick={onOpenConvert}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-sm font-medium dark:text-[#F1F3F6] cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Convert Local File</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-white/[0.06] rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] overflow-hidden">
          {orderedJobs.map((job) => {
            const isRunning =
              job.status === 'fetching' ||
              job.status === 'converting' ||
              job.status === 'tagging';
            const isQueued = job.status === 'queued';
            const waitPos = queuedPositionById.get(job.id);
            const isSelectable = job.status === 'completed' && Boolean(job.track);
            const isSelected = isSelectable && job.track ? selectedTrackIds.has(job.track.id) : false;

            return (
              <div
                key={job.id}
                className={`p-4 sm:p-5 space-y-3 transition-colors ${
                  isSelected ? 'bg-orange-50/70 dark:bg-[#F97316]/[0.07]' : ''
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    {downloadableIds.length > 0 && (
                      <div className="shrink-0 w-5 flex items-center justify-center">
                        {isSelectable && job.track ? (
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={isSelected}
                            aria-label={`Select ${job.title}`}
                            onClick={() => toggleSelectTrack(job.track!.id)}
                            className={`w-4.5 h-4.5 rounded flex items-center justify-center border transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#C2410C] border-[#C2410C] text-white dark:bg-[#F97316] dark:border-[#F97316] dark:text-[#0C0F14]'
                                : 'border-slate-300 hover:border-[#C2410C] dark:border-white/25 dark:hover:border-[#F97316] bg-white dark:bg-transparent'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </button>
                        ) : null}
                      </div>
                    )}

                    <Artwork
                      src={job.thumbnail}
                      alt={job.title}
                      seed={job.id}
                      className="w-12 h-12 rounded-md shrink-0"
                    />

                    <div className="flex-1 min-w-0">
                      <div dir="auto" className="text-sm font-medium text-slate-900 dark:text-[#F1F3F6] truncate">
                        {job.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-[#98A2B3] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span dir="auto" className="truncate max-w-[180px]">{job.artist}</span>
                        <span aria-hidden="true">·</span>
                        <span>{sourceLabel(job.source)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {job.bitrate === 'auto'
                            ? job.track
                              ? `Auto (${job.track.bitrate} kbps)`
                              : 'Auto'
                            : `${job.bitrate} kbps`}
                        </span>
                        {(job.startSec !== undefined || job.endSec !== undefined) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">
                              Trim {formatTime(job.startSec ?? 0)}–{job.endSec ? formatTime(job.endSec) : 'end'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 justify-end">
                    {isRunning && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 font-mono-tabular">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{job.progress}%</span>
                      </span>
                    )}

                    {isQueued && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-[#98A2B3] font-mono-tabular mr-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{waitPos === 1 ? 'Next' : `Waiting #${waitPos ?? ''}`}</span>
                      </span>
                    )}

                    {job.status === 'completed' && job.track && (
                      <>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 mr-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Ready</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => onPlayTrack(job.track!)}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-xs font-medium dark:text-[#F1F3F6] transition-colors cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Play</span>
                        </button>
                        <a
                          href={job.track.downloadUrl}
                          download
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] text-xs font-semibold dark:text-[#0C0F14] transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download MP3</span>
                        </a>
                      </>
                    )}

                    {job.status === 'failed' && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>Failed</span>
                      </span>
                    )}

                    {!isRunning && (
                      <button
                        type="button"
                        onClick={() => void onDeleteJob(job.id)}
                        title={isQueued ? 'Cancel and remove from queue' : 'Remove from queue'}
                        aria-label={isQueued ? `Cancel ${job.title}` : `Remove ${job.title} from queue`}
                        className="h-8 w-8 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:text-[#6B7485] dark:hover:text-white dark:hover:bg-white/[0.07] inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        {isQueued ? <X className="w-4 h-4" /> : <Trash2 className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                </div>

                {isRunning && (
                  <div className="space-y-1.5">
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                      <div
                        className="h-full bg-[#C2410C] dark:bg-[#F97316] transition-all duration-300"
                        style={{ width: `${Math.max(4, job.progress)}%` }}
                      />
                    </div>
                    <div className="text-xs text-slate-600 dark:text-[#98A2B3]">{job.message}</div>
                  </div>
                )}

                {isQueued && (
                  <div className="text-xs text-slate-500 dark:text-[#6B7485]">
                    {job.message || 'Waiting for the current track to finish...'}
                  </div>
                )}

                {job.status === 'failed' && job.error && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg bg-red-50 border border-red-200 dark:bg-red-500/10 dark:border-red-500/20 px-3.5 py-2.5">
                    <p className="text-xs text-red-800 dark:text-red-200 leading-relaxed">{job.error}</p>
                    <div className="flex items-center gap-2 shrink-0">
                      {job.suggestedQuery && (
                        <button
                          type="button"
                          onClick={() => onSearchSimilar(job.suggestedQuery!)}
                          className="h-7 px-3 rounded-md bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] text-[11px] font-semibold dark:text-[#0C0F14] whitespace-nowrap cursor-pointer"
                        >
                          Find Matching MP3
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onOpenConvert}
                        className="h-7 px-3 rounded-md bg-white border border-red-200 hover:bg-red-100/60 text-slate-900 dark:bg-white/[0.08] dark:border-transparent dark:hover:bg-white/[0.14] text-[11px] font-medium dark:text-[#F1F3F6] whitespace-nowrap cursor-pointer"
                      >
                        Convert File
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
