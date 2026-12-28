import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import type {
  ActiveView,
  ArchiveItemDetail,
  ArchiveTrackItem,
  AudioSource,
  BatchSearchItem,
  BitrateOption,
  ConversionJob,
  LibraryResponse,
  LibrarySort,
  LibraryTrack,
  LegalPageId,
  NozikaAlbumDetail,
  NozikaTrackItem,
  PlayerTrack,
  SearchMode,
  SearchResult,
  SearchSourceFilter,
  YouTubeInfo,
} from './types';
import { TopBar } from './components/TopBar';
import { FetchSearchView } from './components/FetchSearchView';
import { QueueView } from './components/QueueView';
import { LibraryView } from './components/LibraryView';
import { ConvertFileView } from './components/ConvertFileView';
import { AudioPlayerDock } from './components/AudioPlayerDock';
import { TagEditModal } from './components/TagEditModal';
import { FetchOptionsModal, type FetchOptionsPayload } from './components/FetchOptionsModal';
import { Footer } from './components/Footer';
import { LegalPageView } from './components/LegalPageView';
import { readJsonResponse } from './lib/http';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('search');
  const [legalPage, setLegalPage] = useState<LegalPageId | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [defaultBitrate, setDefaultBitrate] = useState<BitrateOption>(192);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('soundfetch-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('soundfetch-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  // Search state
  const [searchMode, setSearchMode] = useState<SearchMode>('single');
  const [searchQuery, setSearchQuery] = useState('');
  const [batchText, setBatchText] = useState('');
  const [batchItems, setBatchItems] = useState<BatchSearchItem[]>([]);
  const [sourceFilter, setSourceFilter] = useState<SearchSourceFilter>('all');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [archiveTotalFound, setArchiveTotalFound] = useState(0);
  const [archivePage, setArchivePage] = useState(1);
  const [archiveLoadingMore, setArchiveLoadingMore] = useState(false);
  const [youtubeHasMore, setYoutubeHasMore] = useState(false);
  const [youtubeNextToken, setYoutubeNextToken] = useState<string | null>(null);
  const [youtubeLoadingMore, setYoutubeLoadingMore] = useState(false);
  const [youtubeInfo, setYoutubeInfo] = useState<YouTubeInfo | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchSeqRef = useRef(0);

  // Instant local file playback
  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const localObjectUrlRef = useRef<string | null>(null);
  const [activeLocalFileName, setActiveLocalFileName] = useState<string | null>(null);

  // Scroll-to-top button visibility
  const mainRef = useRef<HTMLElement | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  // Jobs state
  const [jobs, setJobs] = useState<ConversionJob[]>([]);

  // Library state
  const [libraryTracks, setLibraryTracks] = useState<LibraryTrack[]>([]);
  const [libraryTotalCount, setLibraryTotalCount] = useState(0);
  const [libraryTotalBytes, setLibraryTotalBytes] = useState(0);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [librarySourceFilter, setLibrarySourceFilter] = useState<'all' | AudioSource>('all');
  const [librarySort, setLibrarySort] = useState<LibrarySort>('newest');

  // Modals & player
  const [editingTrack, setEditingTrack] = useState<LibraryTrack | null>(null);
  const [optionsResult, setOptionsResult] = useState<SearchResult | null>(null);
  const [activePlayerTrack, setActivePlayerTrack] = useState<PlayerTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  // Toast notice (subtle, transient)
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    setToast({ text, tone });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  const fetchLibrary = useCallback(async (q = libraryQuery, source = librarySourceFilter, sort = librarySort) => {
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (source !== 'all') params.set('source', source);
      params.set('sort', sort);
      const res = await fetch(`/api/library?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load library.');
      const data = await readJsonResponse<LibraryResponse>(res, 'Failed to load library.');
      setLibraryTracks(data.tracks);
      setLibraryTotalCount(data.totalCount);
      setLibraryTotalBytes(data.totalBytes);
    } catch {
      // Keep previous list on transient failure
    } finally {
      setLibraryLoading(false);
    }
  }, [libraryQuery, librarySourceFilter, librarySort]);

  const fetchJobs = useCallback(async () => {
    try {
      const res = await fetch('/api/jobs');
      if (!res.ok) return;
      const data = await readJsonResponse<{ jobs: ConversionJob[] }>(res, 'Failed to load queue.');
      setJobs(data.jobs);
    } catch {
      // Ignore transient poll error
    }
  }, []);

  const runSearch = useCallback(async (rawQuery: string, filter: SearchSourceFilter = 'all') => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return;
    const seq = ++searchSeqRef.current;
    setSearchLoading(true);
    setArchiveLoadingMore(false);
    setYoutubeLoadingMore(false);
    setSearchError(null);
    setYoutubeInfo(null);
    setArchivePage(1);
    setArchiveTotalFound(0);
    setYoutubeHasMore(false);
    setYoutubeNextToken(null);
    try {
      const apiSource = filter === 'youtube' ? 'youtube' : 'all';
      const params = new URLSearchParams({ q: trimmed, source: apiSource, archivePage: '1', archiveRows: '20' });
      const res = await fetch(`/api/search?${params.toString()}`);
      const data = await readJsonResponse<{
        error?: string;
        type?: 'youtube_url' | 'nozika_url' | 'hearthis_url' | 'text_search';
        youtubeInfo?: YouTubeInfo;
        results?: SearchResult[];
        archiveTotalFound?: number;
        archivePage?: number;
        youtubeHasMore?: boolean;
        youtubeNextToken?: string;
      }>(res, 'Search request failed. Please try again.');
      if (seq !== searchSeqRef.current) return;
      if (!res.ok) {
        throw new Error(data.error || 'Search failed.');
      }
      setResults(data.results || []);
      setArchiveTotalFound(Number(data.archiveTotalFound || 0));
      setArchivePage(Number(data.archivePage || 1));
      setYoutubeHasMore(Boolean(data.youtubeHasMore));
      setYoutubeNextToken(data.youtubeNextToken || null);
      if (data.type === 'youtube_url' && data.youtubeInfo) {
        setYoutubeInfo(data.youtubeInfo);
        setSourceFilter('all');
      } else if (data.type === 'nozika_url' || data.type === 'hearthis_url') {
        setSourceFilter('all');
      } else {
        setSourceFilter(filter);
      }
    } catch (err) {
      if (seq !== searchSeqRef.current) return;
      setSearchError(err instanceof Error ? err.message : 'Unable to reach audio search.');
      setResults([]);
    } finally {
      if (seq === searchSeqRef.current) {
        setSearchLoading(false);
      }
    }
  }, []);

  const loadMoreArchive = useCallback(async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed || archiveLoadingMore) return;
    const seq = searchSeqRef.current;
    const nextPage = archivePage + 1;
    setArchiveLoadingMore(true);
    try {
      const params = new URLSearchParams({
        q: trimmed,
        source: 'archive',
        archivePage: String(nextPage),
        archiveRows: '20',
      });
      const res = await fetch(`/api/search?${params.toString()}`);
      if (seq !== searchSeqRef.current || !res.ok) return;
      const data = await readJsonResponse<{
        results?: SearchResult[];
        archiveTotalFound?: number;
        archivePage?: number;
      }>(res, 'Could not load more results.');
      const incoming = data.results || [];
      setResults((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const unique = incoming.filter((r) => !existingIds.has(r.id));
        return [...prev, ...unique];
      });
      if (typeof data.archiveTotalFound === 'number') setArchiveTotalFound(data.archiveTotalFound);
      setArchivePage(Number(data.archivePage || nextPage));
    } finally {
      if (seq === searchSeqRef.current) {
        setArchiveLoadingMore(false);
      }
    }
  }, [archiveLoadingMore, archivePage, searchQuery]);

  const loadMoreYouTube = useCallback(async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed || youtubeLoadingMore || !youtubeNextToken) return;
    const seq = searchSeqRef.current;
    setYoutubeLoadingMore(true);
    try {
      const params = new URLSearchParams({
        q: trimmed,
        source: 'youtube',
        ytToken: youtubeNextToken,
      });
      const res = await fetch(`/api/search?${params.toString()}`);
      if (seq !== searchSeqRef.current || !res.ok) return;
      const data = await readJsonResponse<{
        results?: SearchResult[];
        youtubeHasMore?: boolean;
        youtubeNextToken?: string;
      }>(res, 'Could not load more videos.');
      const incoming = data.results || [];
      setResults((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const unique = incoming.filter((r) => !existingIds.has(r.id));
        return [...prev, ...unique];
      });
      setYoutubeHasMore(Boolean(data.youtubeHasMore));
      setYoutubeNextToken(data.youtubeNextToken || null);
    } finally {
      if (seq === searchSeqRef.current) {
        setYoutubeLoadingMore(false);
      }
    }
  }, [searchQuery, youtubeLoadingMore, youtubeNextToken]);

  const runBatchSearch = useCallback(async (lines: string[]) => {
    if (lines.length === 0) return;
    setSearchLoading(true);
    setSearchError(null);
    setBatchItems([]);
    try {
      const res = await fetch('/api/search/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ queries: lines }),
      });
      const data = await readJsonResponse<{ items?: BatchSearchItem[]; error?: string }>(res, 'Batch search failed.');
      if (!res.ok) {
        throw new Error(data.error || 'Batch search failed.');
      }
      setBatchItems(data.items || []);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to complete batch search.');
    } finally {
      setSearchLoading(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (localObjectUrlRef.current) {
        URL.revokeObjectURL(localObjectUrlRef.current);
      }
    };
  }, []);

  const playLocalFileAsAudio = useCallback(
    (file: File) => {
      const cleanId = `local:${file.name}:${file.size}:${file.lastModified}`;
      if (activePlayerTrack?.id === cleanId) {
        setIsPlaying((p) => !p);
        return;
      }
      if (localObjectUrlRef.current) {
        URL.revokeObjectURL(localObjectUrlRef.current);
      }
      const objectUrl = URL.createObjectURL(file);
      localObjectUrlRef.current = objectUrl;
      setActiveLocalFileName(file.name);
      const displayTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_]+/g, ' ').trim() || file.name;
      setActivePlayerTrack({
        id: cleanId,
        title: displayTitle,
        artist: 'From Your Device',
        thumbnail: '',
        streamUrl: objectUrl,
        durationSec: 0,
        source: 'upload',
        sourceDisplay: 'Local Audio',
        isLibraryTrack: false,
        isLocalFile: true,
      });
      setIsPlaying(true);
      showToast(`Playing "${displayTitle}" as audio.`);
    },
    [activePlayerTrack?.id, showToast]
  );

  const openLocalFilePicker = useCallback(() => {
    localFileInputRef.current?.click();
  }, []);

  // Initial load
  const initialLoadedRef = useRef(false);
  useEffect(() => {
    if (initialLoadedRef.current) return;
    initialLoadedRef.current = true;
    void fetchLibrary('', 'all', 'newest');
    void fetchJobs();
  }, [fetchLibrary, fetchJobs]);

  // Refetch library when filters change
  useEffect(() => {
    void fetchLibrary(libraryQuery, librarySourceFilter, librarySort);
  }, [libraryQuery, librarySourceFilter, librarySort, fetchLibrary]);

  // Poll jobs while any job is active
  const activeJobCount = useMemo(
    () =>
      jobs.filter(
        (j) => j.status === 'queued' || j.status === 'fetching' || j.status === 'converting' || j.status === 'tagging'
      ).length,
    [jobs]
  );

  const prevActiveCountRef = useRef(0);
  useEffect(() => {
    if (activeJobCount < prevActiveCountRef.current) {
      void fetchLibrary();
    }
    prevActiveCountRef.current = activeJobCount;
  }, [activeJobCount, fetchLibrary]);

  useEffect(() => {
    if (activeJobCount === 0) return;
    const id = window.setInterval(() => {
      void fetchJobs();
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeJobCount, fetchJobs]);

  const librarySourceIds = useMemo(() => {
    const s = new Set<string>();
    for (const t of libraryTracks) {
      if (t.sourceId) s.add(`${t.source}:${t.sourceId}`);
    }
    return s;
  }, [libraryTracks]);

  const startFetchJob = useCallback(
    async (payload: {
      source: 'audius' | 'archive' | 'nozika' | 'hearthis' | 'ccmixter' | 'podcast' | 'librivox' | 'youtube';
      sourceId: string;
      sourceUrl: string;
      title: string;
      artist: string;
      album?: string;
      genre?: string;
      year?: string;
      archiveFile?: string;
      nozikaIndex?: number;
      thumbnail?: string;
      durationSec?: number;
      bitrate: BitrateOption;
      sampleRate?: 44100 | 48000;
      startSec?: number;
      endSec?: number;
    }) => {
      const res = await fetch('/api/jobs/fetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await readJsonResponse<ConversionJob & { error?: string }>(res, 'Could not queue MP3 fetch.');
      if (!res.ok) {
        throw new Error(data.error || 'Could not queue MP3 fetch.');
      }
      setJobs((prev) => [data, ...prev.filter((j) => j.id !== data.id)]);
      showToast(`Added "${payload.title}" to queue.`);
    },
    [showToast]
  );

  const handleQuickFetch = useCallback(
    async (item: SearchResult) => {
      try {
        await startFetchJob({
          source: item.source,
          sourceId: item.sourceId,
          sourceUrl: item.url,
          title: item.title,
          artist: item.artist,
          genre: item.genre,
          year: item.year,
          archiveFile: item.archiveFile,
          nozikaIndex: item.nozikaIndex,
          thumbnail: item.thumbnail,
          durationSec: item.durationSec,
          bitrate: defaultBitrate,
        });
        if (item.source === 'youtube') {
          setActiveView('queue');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to start fetch.', 'error');
      }
    },
    [defaultBitrate, showToast, startFetchJob]
  );

  const handleBatchFetch = useCallback(
    async (items: SearchResult[]) => {
      const selectable = items.filter((item) => !item.isLive).slice(0, 30);
      if (selectable.length === 0) {
        showToast('No fetchable tracks selected.', 'error');
        return;
      }
      try {
        const payload = selectable.map((item) => ({
          source: item.source,
          sourceId: item.sourceId,
          sourceUrl: item.url,
          title: item.title,
          artist: item.artist,
          genre: item.genre,
          year: item.year,
          archiveFile: item.archiveFile,
          nozikaIndex: item.nozikaIndex,
          thumbnail: item.thumbnail,
          durationSec: item.durationSec,
          bitrate: defaultBitrate,
        }));
        const res = await fetch('/api/jobs/fetch/batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: payload }),
        });
        const data = await readJsonResponse<{ jobs?: ConversionJob[]; error?: string }>(
          res,
          'Could not queue selected tracks.'
        );
        if (!res.ok) {
          throw new Error(data.error || 'Could not queue selected tracks.');
        }
        const created = data.jobs || [];
        if (created.length > 0) {
          setJobs((prev) => {
            const newIds = new Set(created.map((j) => j.id));
            return [...created, ...prev.filter((j) => !newIds.has(j.id))];
          });
          setActiveView('queue');
          showToast(
            `Queued ${created.length} ${created.length === 1 ? 'track' : 'tracks'} — converting 1 by 1.`
          );
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to queue selected tracks.', 'error');
      }
    },
    [defaultBitrate, showToast]
  );

  const handleFetchArchiveTrack = useCallback(
    async (detail: ArchiveItemDetail, track: ArchiveTrackItem) => {
      try {
        await startFetchJob({
          source: 'archive',
          sourceId: detail.identifier,
          sourceUrl: detail.url,
          title: track.title,
          artist: track.artist,
          album: track.album || detail.title,
          genre: detail.genre,
          year: detail.year,
          archiveFile: track.filename,
          thumbnail: detail.thumbnail,
          durationSec: track.durationSec,
          bitrate: defaultBitrate,
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not fetch Archive track.', 'error');
      }
    },
    [defaultBitrate, showToast, startFetchJob]
  );

  const handleFetchAllArchiveTracks = useCallback(
    async (detail: ArchiveItemDetail) => {
      const cap = detail.tracks.slice(0, 25);
      let queued = 0;
      for (const tr of cap) {
        try {
          await startFetchJob({
            source: 'archive',
            sourceId: detail.identifier,
            sourceUrl: detail.url,
            title: tr.title,
            artist: tr.artist,
            album: tr.album || detail.title,
            genre: detail.genre,
            year: detail.year,
            archiveFile: tr.filename,
            thumbnail: detail.thumbnail,
            durationSec: tr.durationSec,
            bitrate: defaultBitrate,
          });
          queued += 1;
        } catch {
          // continue queueing remaining tracks
        }
      }
      if (queued > 0) {
        setActiveView('queue');
        showToast(
          detail.tracks.length > 25
            ? `Queued first 25 of ${detail.tracks.length} Archive.org MP3 tracks.`
            : `Queued all ${queued} Archive.org MP3 tracks.`
        );
      }
    },
    [defaultBitrate, showToast, startFetchJob]
  );

  const handlePreviewArchiveTrack = useCallback(
    (detail: ArchiveItemDetail, track: ArchiveTrackItem) => {
      const id = `archive:${detail.identifier}:${track.filename}`;
      if (activePlayerTrack?.id === id) {
        setIsPlaying((p) => !p);
        return;
      }
      setActivePlayerTrack({
        id,
        title: track.title,
        artist: track.artist,
        thumbnail: detail.thumbnail,
        streamUrl: track.previewUrl,
        durationSec: track.durationSec,
        source: 'archive',
        isLibraryTrack: false,
        sourceResult: {
          id,
          source: 'archive',
          sourceId: detail.identifier,
          title: track.title,
          artist: track.artist,
          durationSec: track.durationSec,
          durationText: track.durationText,
          thumbnail: detail.thumbnail,
          url: detail.url,
          genre: detail.genre,
          year: detail.year,
          archiveFile: track.filename,
          previewUrl: track.previewUrl,
          directMp3Available: true,
        },
      });
      setIsPlaying(true);
    },
    [activePlayerTrack?.id]
  );

  const handleFetchNozikaTrack = useCallback(
    async (detail: NozikaAlbumDetail, track: NozikaTrackItem) => {
      try {
        await startFetchJob({
          source: 'nozika',
          sourceId: detail.playlistId,
          sourceUrl: detail.url,
          title: track.title,
          artist: track.artist,
          album: track.album || detail.title,
          genre: track.genre || detail.genre,
          nozikaIndex: track.index,
          thumbnail: detail.thumbnail,
          bitrate: defaultBitrate,
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not fetch Nozika track.', 'error');
      }
    },
    [defaultBitrate, showToast, startFetchJob]
  );

  const handleFetchAllNozikaTracks = useCallback(
    async (detail: NozikaAlbumDetail) => {
      const cap = detail.tracks.slice(0, 25);
      let queued = 0;
      for (const tr of cap) {
        try {
          await startFetchJob({
            source: 'nozika',
            sourceId: detail.playlistId,
            sourceUrl: detail.url,
            title: tr.title,
            artist: tr.artist,
            album: tr.album || detail.title,
            genre: tr.genre || detail.genre,
            nozikaIndex: tr.index,
            thumbnail: detail.thumbnail,
            bitrate: defaultBitrate,
          });
          queued += 1;
        } catch {
          // continue queueing remaining tracks
        }
      }
      if (queued > 0) {
        setActiveView('queue');
        showToast(
          detail.tracks.length > 25
            ? `Queued first 25 of ${detail.tracks.length} Nozika MP3 tracks.`
            : `Queued all ${queued} Nozika MP3 tracks.`
        );
      }
    },
    [defaultBitrate, showToast, startFetchJob]
  );

  const handlePreviewNozikaTrack = useCallback(
    (detail: NozikaAlbumDetail, track: NozikaTrackItem) => {
      const id = `nozika:${detail.playlistId}:${track.index}`;
      if (activePlayerTrack?.id === id) {
        setIsPlaying((p) => !p);
        return;
      }
      setActivePlayerTrack({
        id,
        title: track.title,
        artist: track.artist,
        thumbnail: detail.thumbnail,
        streamUrl: track.previewUrl,
        durationSec: 0,
        source: 'nozika',
        isLibraryTrack: false,
        sourceResult: {
          id,
          source: 'nozika',
          sourceId: detail.playlistId,
          title: track.title,
          artist: track.artist,
          durationSec: 0,
          durationText: 'MP3',
          thumbnail: detail.thumbnail,
          url: detail.url,
          genre: track.genre || detail.genre,
          nozikaPlaylistId: detail.playlistId,
          nozikaIndex: track.index,
          previewUrl: track.previewUrl,
          directMp3Available: true,
        },
      });
      setIsPlaying(true);
    },
    [activePlayerTrack?.id]
  );

  const handleFetchAllBestBatch = useCallback(async () => {
    const targets = batchItems
      .map((item) => item.results.find((r) => r.directMp3Available))
      .filter((r): r is SearchResult => Boolean(r));
    if (targets.length === 0) {
      showToast('No direct MP3 matches found to queue.', 'error');
      return;
    }
    let queued = 0;
    for (const target of targets) {
      try {
        await startFetchJob({
          source: target.source,
          sourceId: target.sourceId,
          sourceUrl: target.url,
          title: target.title,
          artist: target.artist,
          genre: target.genre,
          year: target.year,
          archiveFile: target.archiveFile,
          nozikaIndex: target.nozikaIndex,
          thumbnail: target.thumbnail,
          durationSec: target.durationSec,
          bitrate: defaultBitrate,
        });
        queued += 1;
      } catch {
        // continue queueing remaining items
      }
    }
    if (queued > 0) {
      setActiveView('queue');
      showToast(`Queued ${queued} MP3 ${queued === 1 ? 'track' : 'tracks'}.`);
    }
  }, [batchItems, defaultBitrate, showToast, startFetchJob]);

  const handleConfirmOptions = useCallback(
    async (item: SearchResult, opts: FetchOptionsPayload) => {
      await startFetchJob({
        source: item.source,
        sourceId: item.sourceId,
        sourceUrl: item.url,
        title: opts.title,
        artist: opts.artist,
        album: opts.album,
        genre: opts.genre,
        year: item.year,
        archiveFile: item.archiveFile,
        nozikaIndex: item.nozikaIndex,
        thumbnail: item.thumbnail,
        durationSec: item.durationSec,
        bitrate: opts.bitrate,
        sampleRate: opts.sampleRate,
        startSec: opts.startSec,
        endSec: opts.endSec,
      });
    },
    [startFetchJob]
  );

  const handleFetchYouTubeInfo = useCallback(
    async (info: YouTubeInfo) => {
      try {
        await startFetchJob({
          source: 'youtube',
          sourceId: info.videoId,
          sourceUrl: info.url,
          title: info.title,
          artist: info.author,
          thumbnail: info.thumbnail,
          durationSec: info.durationSec,
          bitrate: defaultBitrate,
        });
        setActiveView('queue');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not start YouTube fetch.', 'error');
      }
    },
    [defaultBitrate, showToast, startFetchJob]
  );

  const handlePreviewResult = useCallback(
    (item: SearchResult) => {
      if (!item.previewUrl) return;
      if (activePlayerTrack?.id === item.id) {
        setIsPlaying((p) => !p);
        return;
      }
      setActivePlayerTrack({
        id: item.id,
        title: item.title,
        artist: item.artist,
        thumbnail: item.thumbnail,
        streamUrl: item.previewUrl,
        durationSec: item.durationSec,
        source: item.source,
        isLibraryTrack: false,
        sourceResult: item,
      });
      setIsPlaying(true);
    },
    [activePlayerTrack?.id]
  );

  const handlePlayLibraryTrack = useCallback(
    (track: LibraryTrack) => {
      if (activePlayerTrack?.id === track.id) {
        setIsPlaying((p) => !p);
        return;
      }
      setActivePlayerTrack({
        id: track.id,
        title: track.title,
        artist: track.artist,
        thumbnail: track.thumbnail,
        streamUrl: track.streamUrl,
        durationSec: track.durationSec,
        source: track.source,
        bitrate: track.bitrate,
        isLibraryTrack: true,
        downloadUrl: track.downloadUrl,
      });
      setIsPlaying(true);
    },
    [activePlayerTrack?.id]
  );

  const handleSaveTags = useCallback(
    async (id: string, updates: { title: string; artist: string; album: string; genre: string; year: string }) => {
      const res = await fetch(`/api/library/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await readJsonResponse<LibraryTrack & { error?: string }>(res, 'Failed to save tags.');
      if (!res.ok) throw new Error(data.error || 'Failed to save tags.');
      setLibraryTracks((prev) => prev.map((t) => (t.id === id ? data : t)));
      if (activePlayerTrack?.id === id) {
        setActivePlayerTrack((prev) => (prev ? { ...prev, title: data.title, artist: data.artist } : prev));
      }
      showToast('Updated ID3v2 tags in MP3 file.');
    },
    [activePlayerTrack?.id, showToast]
  );

  const handleDeleteTrack = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/library/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        showToast('Could not delete track.', 'error');
        return;
      }
      if (activePlayerTrack?.id === id) {
        setActivePlayerTrack(null);
        setIsPlaying(false);
      }
      await fetchLibrary();
      showToast('Removed MP3 from library.');
    },
    [activePlayerTrack?.id, fetchLibrary, showToast]
  );

  const handleDeleteJob = useCallback(async (id: string) => {
    const res = await fetch(`/api/jobs/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setJobs((prev) => prev.filter((j) => j.id !== id));
    }
  }, []);

  // Prev/Next navigation across library or preview results
  const currentPlaylistContext = useMemo(() => {
    if (!activePlayerTrack) return { index: -1, items: [] as PlayerTrack[] };
    if (activePlayerTrack.isLibraryTrack) {
      const items: PlayerTrack[] = libraryTracks.map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        thumbnail: t.thumbnail,
        streamUrl: t.streamUrl,
        durationSec: t.durationSec,
        source: t.source,
        bitrate: t.bitrate,
        isLibraryTrack: true,
        downloadUrl: t.downloadUrl,
      }));
      return { index: items.findIndex((i) => i.id === activePlayerTrack.id), items };
    }
    const previewable = results.filter((r) => Boolean(r.previewUrl));
    const items: PlayerTrack[] = previewable.map((r) => ({
      id: r.id,
      title: r.title,
      artist: r.artist,
      thumbnail: r.thumbnail,
      streamUrl: r.previewUrl!,
      durationSec: r.durationSec,
      source: r.source,
      isLibraryTrack: false,
      sourceResult: r,
    }));
    return { index: items.findIndex((i) => i.id === activePlayerTrack.id), items };
  }, [activePlayerTrack, libraryTracks, results]);

  const handlePrev = () => {
    if (currentPlaylistContext.index > 0) {
      setActivePlayerTrack(currentPlaylistContext.items[currentPlaylistContext.index - 1]);
      setIsPlaying(true);
    }
  };

  const handleNext = () => {
    if (
      currentPlaylistContext.index >= 0 &&
      currentPlaylistContext.index < currentPlaylistContext.items.length - 1
    ) {
      setActivePlayerTrack(currentPlaylistContext.items[currentPlaylistContext.index + 1]);
      setIsPlaying(true);
    }
  };

  return (
    <div className="h-dvh flex flex-col bg-[#F7F8FA] dark:bg-[#0C0F14] text-slate-900 dark:text-[#F1F3F6] overflow-hidden transition-colors">
      <TopBar
        activeView={activeView}
        onSelectView={(view) => {
          setLegalPage(null);
          setActiveView(view);
          mainRef.current?.scrollTo({ top: 0 });
        }}
        activeJobCount={activeJobCount}
        libraryCount={libraryTotalCount}
        libraryBytes={libraryTotalBytes}
        mobileOpen={mobileMenuOpen}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
        onCloseMobileMenu={() => setMobileMenuOpen(false)}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">

        <main
          ref={mainRef}
          onScroll={(e) => {
            const next = e.currentTarget.scrollTop > 220;
            setShowScrollTop((prev) => (prev === next ? prev : next));
          }}
          className="flex-1 overflow-y-auto flex flex-col"
        >
          <div className="flex-1">
          <input
            ref={localFileInputRef}
            type="file"
            accept="audio/*,video/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,.webm,.mp4,.mov,.mkv"
            className="hidden"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) playLocalFileAsAudio(selected);
              e.target.value = '';
            }}
          />

          {legalPage ? (
            <LegalPageView
              page={legalPage}
              onSelectPage={(next) => {
                setLegalPage(next);
                mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onBack={() => {
                setLegalPage(null);
                mainRef.current?.scrollTo({ top: 0 });
              }}
            />
          ) : (
            <>
          {activeView === 'search' && (
            <FetchSearchView
              searchMode={searchMode}
              onSearchModeChange={setSearchMode}
              query={searchQuery}
              onQueryChange={setSearchQuery}
              batchText={batchText}
              onBatchTextChange={setBatchText}
              sourceFilter={sourceFilter}
              onSourceFilterChange={setSourceFilter}
              defaultBitrate={defaultBitrate}
              onDefaultBitrateChange={setDefaultBitrate}
              results={results}
              batchItems={batchItems}
              youtubeInfo={youtubeInfo}
              loading={searchLoading}
              error={searchError}
              onSearch={runSearch}
              onBatchSearch={runBatchSearch}
              onFetchAllBestBatch={handleFetchAllBestBatch}
              archiveTotalFound={archiveTotalFound}
              archiveLoadingMore={archiveLoadingMore}
              onLoadMoreArchive={loadMoreArchive}
              youtubeHasMore={youtubeHasMore}
              youtubeLoadingMore={youtubeLoadingMore}
              onLoadMoreYouTube={loadMoreYouTube}
              onPreviewArchiveTrack={handlePreviewArchiveTrack}
              onFetchArchiveTrack={handleFetchArchiveTrack}
              onFetchAllArchiveTracks={handleFetchAllArchiveTracks}
              onPreviewNozikaTrack={handlePreviewNozikaTrack}
              onFetchNozikaTrack={handleFetchNozikaTrack}
              onFetchAllNozikaTracks={handleFetchAllNozikaTracks}
              onQuickFetch={handleQuickFetch}
              onFetchBatch={handleBatchFetch}
              onOpenOptions={setOptionsResult}
              onFetchYouTubeInfo={handleFetchYouTubeInfo}
              onOpenConvert={() => setActiveView('convert')}
              onOpenLocalPlay={openLocalFilePicker}
              activePlayerTrack={activePlayerTrack}
              isPlaying={isPlaying}
              onPreviewResult={handlePreviewResult}
              jobs={jobs}
              librarySourceIds={librarySourceIds}
            />
          )}

          {activeView === 'queue' && (
            <QueueView
              jobs={jobs}
              onPlayTrack={handlePlayLibraryTrack}
              onDeleteJob={handleDeleteJob}
              onSearchSimilar={(q) => {
                setSearchMode('single');
                setSearchQuery(q);
                setActiveView('search');
                void runSearch(q, 'all');
              }}
              onOpenSearch={() => setActiveView('search')}
              onOpenConvert={() => setActiveView('convert')}
            />
          )}

          {activeView === 'library' && (
            <LibraryView
              tracks={libraryTracks}
              totalCount={libraryTotalCount}
              totalBytes={libraryTotalBytes}
              loading={libraryLoading}
              searchQuery={libraryQuery}
              onSearchQueryChange={setLibraryQuery}
              sourceFilter={librarySourceFilter}
              onSourceFilterChange={setLibrarySourceFilter}
              sortBy={librarySort}
              onSortByChange={setLibrarySort}
              activePlayerTrack={activePlayerTrack}
              isPlaying={isPlaying}
              onPlayTrack={handlePlayLibraryTrack}
              onEditTags={setEditingTrack}
              onDeleteTrack={handleDeleteTrack}
              onOpenSearch={() => setActiveView('search')}
              onOpenConvert={() => setActiveView('convert')}
              onOpenLocalPlay={openLocalFilePicker}
            />
          )}

          {activeView === 'convert' && (
            <ConvertFileView
              defaultBitrate={defaultBitrate}
              onPlayLocalFile={playLocalFileAsAudio}
              activeLocalFileName={activeLocalFileName}
              isPlaying={isPlaying}
              onJobCreated={(job) => {
                setJobs((prev) => [job, ...prev]);
                setActiveView('queue');
                showToast(`Converting "${job.title}" to MP3...`);
              }}
            />
          )}
            </>
          )}
          </div>
          <Footer
            activeLegalPage={legalPage}
            onOpenLegal={(page) => {
              setLegalPage(page);
              mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </main>

        <AudioPlayerDock
          track={activePlayerTrack}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onPrev={handlePrev}
          onNext={handleNext}
          canPrev={currentPlaylistContext.index > 0}
          canNext={
            currentPlaylistContext.index >= 0 &&
            currentPlaylistContext.index < currentPlaylistContext.items.length - 1
          }
          onClose={() => {
            setActivePlayerTrack(null);
            setIsPlaying(false);
          }}
          onFetchPreview={(track) => {
            if (track.sourceResult) {
              void handleQuickFetch(track.sourceResult);
            }
          }}
        />
      </div>

      <TagEditModal
        track={editingTrack}
        onClose={() => setEditingTrack(null)}
        onSave={handleSaveTags}
      />

      <FetchOptionsModal
        result={optionsResult}
        defaultBitrate={defaultBitrate}
        onClose={() => setOptionsResult(null)}
        onConfirm={handleConfirmOptions}
      />

      {showScrollTop && (
        <button
          type="button"
          onClick={() => mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll back to top"
          title="Back to top"
          className={`fixed right-5 z-40 h-11 w-11 rounded-full bg-white hover:bg-slate-50 text-slate-900 border border-slate-200 shadow-lg dark:bg-[#1A1F2A] dark:hover:bg-[#232A38] dark:text-[#F1F3F6] dark:border-white/[0.14] inline-flex items-center justify-center transition-all duration-150 cursor-pointer ${
            activePlayerTrack ? 'bottom-24' : 'bottom-6'
          }`}
        >
          <ArrowUp className="w-5 h-5" />
        </button>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-5 z-50 px-4 py-2.5 rounded-lg text-xs font-medium border shadow-lg transition-all ${
            activePlayerTrack
              ? showScrollTop
                ? 'bottom-38'
                : 'bottom-24'
              : showScrollTop
                ? 'bottom-20'
                : 'bottom-6'
          } ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-800 dark:bg-[#2A1416] dark:border-red-500/35 dark:text-red-200'
              : 'bg-white border-slate-200 text-slate-900 dark:bg-[#1A1F2A] dark:border-white/[0.14] dark:text-[#F1F3F6]'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
