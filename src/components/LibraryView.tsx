import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Play,
  Pause,
  Shuffle,
  Repeat,
  Repeat1,
  Download,
  Tag,
  Trash2,
  Upload,
  Headphones,
  Check,
  Archive,
  Loader2,
  Clock,
  Disc3,
  User,
  X,
  HardDrive,
  Heart,
  ListMusic,
  Plus,
  LayoutGrid,
  List,
  Pencil,
  Copy,
  Music2,
  FolderMinus,
} from 'lucide-react';
import type {
  AudioSource,
  LibraryPlaylist,
  LibrarySort,
  LibraryTrack,
  PlayerTrack,
  RepeatMode,
} from '../types';
import { formatBytes, formatTime } from '../lib/format';
import { downloadTracksZip } from '../lib/http';
import { Artwork } from './Artwork';

const DEFAULT_MAX_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB

type LibrarySection =
  | { kind: 'all' }
  | { kind: 'liked' }
  | { kind: 'artists' }
  | { kind: 'albums' }
  | { kind: 'genres' }
  | { kind: 'playlist'; id: string };

type ViewMode = 'list' | 'grid';
type ExtendedSort = LibrarySort | 'artist';

interface LibraryViewProps {
  tracks: LibraryTrack[];
  totalCount: number;
  totalBytes: number;
  maxBytes?: number;
  loading: boolean;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  sourceFilter: 'all' | AudioSource;
  onSourceFilterChange: (s: 'all' | AudioSource) => void;
  sortBy: LibrarySort;
  onSortByChange: (s: LibrarySort) => void;
  activePlayerTrack: PlayerTrack | null;
  isPlaying: boolean;
  onPlayTrack: (track: LibraryTrack, queueIds?: string[]) => void;
  onEditTags: (track: LibraryTrack) => void;
  onDeleteTrack: (id: string) => Promise<void>;
  onBatchDeleteTracks: (ids: string[]) => Promise<void>;
  onOpenSearch: () => void;
  onOpenConvert: () => void;
  onOpenLocalPlay: () => void;
  zipDownloadsEnabled?: boolean;
  likedIds: string[];
  playlists: LibraryPlaylist[];
  shuffleEnabled: boolean;
  onToggleShuffle: () => void;
  repeatMode: RepeatMode;
  onCycleRepeat: () => void;
  onToggleLike: (trackId: string) => Promise<void>;
  onBatchLike: (trackIds: string[], liked: boolean) => Promise<void>;
  onCreatePlaylist: (name: string, description?: string, trackIds?: string[]) => Promise<LibraryPlaylist | null>;
  onUpdatePlaylist: (id: string, updates: { name?: string; description?: string }) => Promise<void>;
  onDeletePlaylist: (id: string) => Promise<void>;
  onAddTracksToPlaylist: (playlistId: string, trackIds: string[]) => Promise<void>;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  onToast?: (text: string, tone?: 'info' | 'error') => void;
}

function formatTotalDuration(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  if (sec < 60) return `${sec} sec`;
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (hrs > 0) return `${hrs} hr ${mins} min`;
  return `${mins} min`;
}

export function LibraryView({
  tracks,
  totalCount,
  totalBytes,
  maxBytes = DEFAULT_MAX_BYTES,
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
  onBatchDeleteTracks,
  onOpenSearch,
  onOpenConvert,
  onOpenLocalPlay,
  zipDownloadsEnabled = true,
  likedIds,
  playlists,
  shuffleEnabled,
  onToggleShuffle,
  repeatMode,
  onCycleRepeat,
  onToggleLike,
  onBatchLike,
  onCreatePlaylist,
  onUpdatePlaylist,
  onDeletePlaylist,
  onAddTracksToPlaylist,
  onRemoveTrackFromPlaylist,
  onToast,
}: LibraryViewProps) {
  const [section, setSection] = useState<LibrarySection>({ kind: 'all' });
  const [activeArtist, setActiveArtist] = useState<string | null>(null);
  const [activeAlbum, setActiveAlbum] = useState<string | null>(null);
  const [activeGenre, setActiveGenre] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [artistSortActive, setArtistSortActive] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeletePlaylist, setConfirmDeletePlaylist] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkDeleteBusy, setBulkDeleteBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);

  // Create playlist inline form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);

  // Edit active playlist inline form
  const [editingPlaylist, setEditingPlaylist] = useState(false);
  const [editPlaylistName, setEditPlaylistName] = useState('');
  const [editPlaylistDesc, setEditPlaylistDesc] = useState('');

  // Popover state for "Add to Playlist"
  const [playlistMenuFor, setPlaylistMenuFor] = useState<string | null>(null); // trackId or 'bulk'
  const [quickPlaylistName, setQuickPlaylistName] = useState('');
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const likedSet = useMemo(() => new Set(likedIds), [likedIds]);

  const activePlaylist = useMemo(() => {
    if (section.kind !== 'playlist') return null;
    return playlists.find((p) => p.id === section.id) || null;
  }, [section, playlists]);

  // If the currently open playlist was deleted, return to All Songs
  useEffect(() => {
    if (section.kind === 'playlist' && !activePlaylist) {
      setSection({ kind: 'all' });
    }
  }, [section, activePlaylist]);

  // Close add-to-playlist popover on outside click / Escape
  useEffect(() => {
    if (!playlistMenuFor) return;
    const onDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setPlaylistMenuFor(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlaylistMenuFor(null);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [playlistMenuFor]);

  const safeMaxBytes = maxBytes > 0 ? maxBytes : DEFAULT_MAX_BYTES;
  const usedPct = Math.min(100, Math.max(0, (totalBytes / safeMaxBytes) * 100));
  const remainingBytes = Math.max(0, safeMaxBytes - totalBytes);
  const isNearLimit = usedPct >= 80 && usedPct < 95;
  const isFull = usedPct >= 95;

  const effectiveSort: ExtendedSort = artistSortActive ? 'artist' : sortBy;

  const handleSortChange = (next: ExtendedSort) => {
    if (next === 'artist') {
      setArtistSortActive(true);
    } else {
      setArtistSortActive(false);
      onSortByChange(next);
    }
  };

  // Grouping collections
  const artistGroups = useMemo(() => {
    const map = new Map<string, { name: string; tracks: LibraryTrack[]; totalBytes: number; thumbnail: string; seed: string }>();
    for (const t of tracks) {
      const name = t.artist?.trim() || 'Unknown Artist';
      const existing = map.get(name);
      if (existing) {
        existing.tracks.push(t);
        existing.totalBytes += t.sizeBytes || 0;
        if (!existing.thumbnail && t.thumbnail) existing.thumbnail = t.thumbnail;
      } else {
        map.set(name, { name, tracks: [t], totalBytes: t.sizeBytes || 0, thumbnail: t.thumbnail || '', seed: t.id });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.tracks.length - a.tracks.length || a.name.localeCompare(b.name));
  }, [tracks]);

  const albumGroups = useMemo(() => {
    const map = new Map<string, { name: string; artist: string; tracks: LibraryTrack[]; thumbnail: string; seed: string }>();
    for (const t of tracks) {
      const name = t.album?.trim() || 'Single';
      const existing = map.get(name);
      if (existing) {
        existing.tracks.push(t);
        if (!existing.thumbnail && t.thumbnail) existing.thumbnail = t.thumbnail;
      } else {
        map.set(name, {
          name,
          artist: t.artist?.trim() || 'Unknown Artist',
          tracks: [t],
          thumbnail: t.thumbnail || '',
          seed: t.id,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.tracks.length - a.tracks.length || a.name.localeCompare(b.name));
  }, [tracks]);

  const genreGroups = useMemo(() => {
    const map = new Map<string, { name: string; tracks: LibraryTrack[]; totalBytes: number; thumbnail: string; seed: string }>();
    for (const t of tracks) {
      const name = t.genre?.trim() || 'Uncategorized';
      const existing = map.get(name);
      if (existing) {
        existing.tracks.push(t);
        existing.totalBytes += t.sizeBytes || 0;
        if (!existing.thumbnail && t.thumbnail) existing.thumbnail = t.thumbnail;
      } else {
        map.set(name, { name, tracks: [t], totalBytes: t.sizeBytes || 0, thumbnail: t.thumbnail || '', seed: t.id });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.tracks.length - a.tracks.length || a.name.localeCompare(b.name));
  }, [tracks]);

  // Tracks visible in the active section / drill-down
  const visibleTracks = useMemo(() => {
    let list: LibraryTrack[];
    if (section.kind === 'liked') {
      list = tracks.filter((t) => likedSet.has(t.id));
    } else if (section.kind === 'playlist' && activePlaylist) {
      const byId = new Map(tracks.map((t) => [t.id, t]));
      list = activePlaylist.trackIds.map((id) => byId.get(id)).filter((t): t is LibraryTrack => Boolean(t));
    } else {
      list = tracks.filter((t) => {
        if (activeArtist && (t.artist?.trim() || 'Unknown Artist') !== activeArtist) return false;
        if (activeAlbum && (t.album?.trim() || 'Single') !== activeAlbum) return false;
        if (activeGenre && (t.genre?.trim() || 'Uncategorized') !== activeGenre) return false;
        return true;
      });
    }

    if (artistSortActive) {
      return [...list].sort((a, b) =>
        (a.artist || 'Unknown Artist').localeCompare(b.artist || 'Unknown Artist') ||
        a.title.localeCompare(b.title)
      );
    }
    return list;
  }, [tracks, section, likedSet, activePlaylist, activeArtist, activeAlbum, activeGenre, artistSortActive]);

  const visibleTrackIds = useMemo(() => visibleTracks.map((t) => t.id), [visibleTracks]);

  const totalDurationSec = useMemo(
    () => visibleTracks.reduce((sum, t) => sum + (t.durationSec || 0), 0),
    [visibleTracks]
  );

  const visibleBytes = useMemo(
    () => visibleTracks.reduce((sum, t) => sum + (t.sizeBytes || 0), 0),
    [visibleTracks]
  );

  // Mosaic cover art tiles (up to 4 unique artworks)
  const mosaicCovers = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ src: string; seed: string; alt: string }> = [];
    for (const t of visibleTracks) {
      if (t.thumbnail && !seen.has(t.thumbnail)) {
        seen.add(t.thumbnail);
        list.push({ src: t.thumbnail, seed: t.id, alt: t.title });
        if (list.length === 4) break;
      }
    }
    return list;
  }, [visibleTracks]);

  // Clear invalid selections when view changes
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(visibleTracks.map((t) => t.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [visibleTracks]);

  useEffect(() => {
    if (selectedIds.size === 0 && confirmBulkDelete) {
      setConfirmBulkDelete(false);
    }
  }, [selectedIds.size, confirmBulkDelete]);

  // Clear inline states when switching sections
  const selectSection = (next: LibrarySection) => {
    setSection(next);
    setActiveArtist(null);
    setActiveAlbum(null);
    setActiveGenre(null);
    setEditingPlaylist(false);
    setConfirmDeletePlaylist(false);
    setConfirmBulkDelete(false);
    setPlaylistMenuFor(null);
    setSelectedIds(new Set());
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected = visibleTracks.length > 0 && visibleTracks.every((t) => selectedIds.has(t.id));
  const someSelected = visibleTracks.some((t) => selectedIds.has(t.id)) && !allSelected;

  const toggleSelectAll = () => {
    if (allSelected) setSelectedIds(new Set());
    else setSelectedIds(new Set(visibleTracks.map((t) => t.id)));
  };

  const isBrowseGridView =
    (section.kind === 'artists' && !activeArtist) ||
    (section.kind === 'albums' && !activeAlbum) ||
    (section.kind === 'genres' && !activeGenre);

  const activeIsInList = Boolean(
    activePlayerTrack && visibleTracks.some((t) => t.id === activePlayerTrack.id)
  );
  const headerIsPlaying = activeIsInList && isPlaying;

  const handlePlayAll = () => {
    if (visibleTracks.length === 0) return;
    if (activeIsInList) {
      const current = visibleTracks.find((t) => t.id === activePlayerTrack?.id);
      if (current) {
        onPlayTrack(current, visibleTrackIds);
        return;
      }
    }
    const start = shuffleEnabled
      ? visibleTracks[Math.floor(Math.random() * visibleTracks.length)]
      : visibleTracks[0];
    onPlayTrack(start, visibleTrackIds);
  };

  const handleDownloadZip = async (mode: 'all' | 'selected') => {
    if (zipBusy) return;
    setZipError(null);
    setZipBusy(true);
    try {
      if (mode === 'all') {
        const isScoped =
          section.kind !== 'all' ||
          Boolean(searchQuery.trim()) ||
          sourceFilter !== 'all' ||
          Boolean(activeArtist) ||
          Boolean(activeAlbum) ||
          Boolean(activeGenre);
        if (isScoped && visibleTracks.length > 0) {
          await downloadTracksZip({ ids: visibleTracks.map((t) => t.id) });
        } else {
          await downloadTracksZip({ all: true });
        }
      } else {
        const ids = visibleTracks.filter((t) => selectedIds.has(t.id)).map((t) => t.id);
        await downloadTracksZip({ ids });
      }
    } catch (err) {
      setZipError(err instanceof Error ? err.message : 'Could not download ZIP archive.');
    } finally {
      setZipBusy(false);
    }
  };

  const handleCreatePlaylistSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPlaylistName.trim();
    if (!trimmed || creatingPlaylist) return;
    setCreatingPlaylist(true);
    try {
      const created = await onCreatePlaylist(trimmed);
      setNewPlaylistName('');
      setShowCreateForm(false);
      if (created) {
        selectSection({ kind: 'playlist', id: created.id });
      }
    } finally {
      setCreatingPlaylist(false);
    }
  };

  const handleQuickCreateAndAdd = async (trackIds: string[]) => {
    const trimmed = quickPlaylistName.trim();
    if (!trimmed) return;
    const created = await onCreatePlaylist(trimmed, '', trackIds);
    setQuickPlaylistName('');
    setPlaylistMenuFor(null);
    if (created && trackIds.length === 0) {
      selectSection({ kind: 'playlist', id: created.id });
    }
  };

  const handleCopyTrackInfo = async (track: LibraryTrack) => {
    const text = `${track.title} — ${track.artist}${track.album ? ` (${track.album})` : ''}`;
    try {
      await navigator.clipboard.writeText(text);
      onToast?.('Copied track info to clipboard.');
    } catch {
      onToast?.('Could not copy to clipboard.', 'error');
    }
  };

  // Hero metadata label & heading
  const heroKicker = activePlaylist
    ? 'Playlist'
    : section.kind === 'liked'
      ? 'Playlist'
      : activeArtist
        ? 'Artist'
        : activeAlbum
          ? 'Album'
          : activeGenre
            ? 'Genre'
            : section.kind === 'artists'
              ? 'Collection'
              : section.kind === 'albums'
                ? 'Collection'
                : section.kind === 'genres'
                  ? 'Collection'
                  : 'Library';

  const heroTitle = activePlaylist
    ? activePlaylist.name
    : section.kind === 'liked'
      ? 'Liked Songs'
      : activeArtist || activeAlbum || activeGenre
        ? activeArtist || activeAlbum || activeGenre
        : section.kind === 'artists'
          ? 'Artists'
          : section.kind === 'albums'
            ? 'Albums'
            : section.kind === 'genres'
              ? 'Genres'
              : 'Your MP3 Library';

  const hasDrilldown = Boolean(activeArtist || activeAlbum || activeGenre);

  const selectedTrackList = visibleTracks.filter((t) => selectedIds.has(t.id));
  const selectedTrackIds = selectedTrackList.map((t) => t.id);

  // Reusable add-to-playlist popover menu
  const renderPlaylistMenu = (targetTrackIds: string[], align: 'right' | 'left' = 'right') => (
    <div
      ref={menuContainerRef}
      className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} top-full mt-1.5 z-40 w-60 rounded-xl bg-white dark:bg-[#1A1F2A] border border-slate-200 dark:border-white/[0.12] shadow-xl p-2 space-y-1.5 text-left`}
    >
      <div className="px-2 pt-1 text-[11px] font-medium text-slate-500 dark:text-[#98A2B3]">
        Add to playlist
      </div>
      <div className="max-h-44 overflow-y-auto space-y-0.5">
        {playlists.length === 0 ? (
          <div className="px-2 py-2 text-xs text-slate-500 dark:text-[#6B7485]">
            No playlists yet
          </div>
        ) : (
          playlists.map((pl) => {
            const allIn =
              targetTrackIds.length > 0 && targetTrackIds.every((id) => pl.trackIds.includes(id));
            return (
              <button
                key={pl.id}
                type="button"
                onClick={async () => {
                  if (allIn && targetTrackIds.length === 1) {
                    await onRemoveTrackFromPlaylist(pl.id, targetTrackIds[0]);
                  } else {
                    await onAddTracksToPlaylist(pl.id, targetTrackIds);
                  }
                  setPlaylistMenuFor(null);
                }}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-slate-800 dark:text-[#E2E8F0] hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <ListMusic className="w-3.5 h-3.5 text-slate-400 dark:text-[#6B7485] shrink-0" />
                  <span className="truncate">{pl.name}</span>
                </span>
                {allIn && (
                  <Check className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#FB923C] shrink-0" />
                )}
              </button>
            );
          })
        )}
      </div>
      <div className="pt-1.5 border-t border-slate-100 dark:border-white/[0.08] flex items-center gap-1.5">
        <input
          type="text"
          value={quickPlaylistName}
          onChange={(e) => setQuickPlaylistName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleQuickCreateAndAdd(targetTrackIds);
            }
          }}
          placeholder="New playlist..."
          maxLength={80}
          className="flex-1 min-w-0 h-7 px-2 rounded-md bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.08] text-xs text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
        />
        <button
          type="button"
          disabled={!quickPlaylistName.trim()}
          onClick={() => void handleQuickCreateAndAdd(targetTrackIds)}
          className="h-7 px-2 rounded-md bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
        >
          Add
        </button>
      </div>
    </div>
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Desktop Spotify-style "Your Library" Left Sidebar */}
        <aside className="hidden lg:flex flex-col w-[236px] shrink-0 sticky top-6 rounded-2xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] p-3.5 space-y-4">
          <div className="flex items-center justify-between px-2 pt-0.5">
            <span className="text-xs font-semibold text-slate-900 dark:text-[#F1F3F6] tracking-wide">
              Your Library
            </span>
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              title="New playlist"
              aria-label="Create new playlist"
              className="w-7 h-7 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.08] inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <nav className="space-y-0.5" aria-label="Library sections">
            {[
              { id: 'all' as const, label: 'All Songs', count: tracks.length, icon: Disc3 },
              { id: 'liked' as const, label: 'Liked Songs', count: likedIds.length, icon: Heart },
              { id: 'artists' as const, label: 'Artists', count: artistGroups.length, icon: User },
              { id: 'albums' as const, label: 'Albums', count: albumGroups.length, icon: Disc3 },
              { id: 'genres' as const, label: 'Genres', count: genreGroups.length, icon: Music2 },
            ].map((item) => {
              const Icon = item.icon;
              const active = section.kind === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectSection({ kind: item.id })}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-orange-50 text-[#C2410C] dark:bg-[#F97316]/12 dark:text-[#FB923C]'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-[#C4CBD6] dark:hover:bg-white/[0.06] dark:hover:text-white'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        item.id === 'liked' && active ? 'fill-current' : ''
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="font-mono-tabular text-[11px] opacity-75 shrink-0">
                    {item.count}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Playlists section */}
          <div className="pt-3 border-t border-slate-100 dark:border-white/[0.07] space-y-2">
            <div className="flex items-center justify-between px-2">
              <span className="text-[11px] font-medium text-slate-500 dark:text-[#6B7485]">
                Playlists
              </span>
              <button
                type="button"
                onClick={() => setShowCreateForm(true)}
                className="text-[11px] font-medium text-[#C2410C] hover:underline dark:text-[#FB923C] cursor-pointer"
              >
                + New
              </button>
            </div>

            {showCreateForm && (
              <form onSubmit={handleCreatePlaylistSubmit} className="space-y-1.5 px-1">
                <input
                  type="text"
                  autoFocus
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="Playlist name..."
                  maxLength={80}
                  className="w-full h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="submit"
                    disabled={!newPlaylistName.trim() || creatingPlaylist}
                    className="flex-1 h-7 rounded-md bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Create
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateForm(false);
                      setNewPlaylistName('');
                    }}
                    className="h-7 px-2 rounded-md text-xs text-slate-500 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="max-h-60 overflow-y-auto space-y-0.5">
              {playlists.length === 0 && !showCreateForm ? (
                <div className="px-2 py-2 text-[11px] text-slate-500 dark:text-[#6B7485]">
                  Create playlists to organize your MP3s.
                </div>
              ) : (
                playlists.map((pl) => {
                  const active = section.kind === 'playlist' && section.id === pl.id;
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => selectSection({ kind: 'playlist', id: pl.id })}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-orange-50 text-[#C2410C] font-medium dark:bg-[#F97316]/12 dark:text-[#FB923C]'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-[#C4CBD6] dark:hover:bg-white/[0.06] dark:hover:text-white'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <ListMusic className="w-3.5 h-3.5 shrink-0 opacity-75" />
                        <span className="truncate">{pl.name}</span>
                      </span>
                      <span className="font-mono-tabular text-[11px] opacity-70 shrink-0">
                        {pl.trackIds.length}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Sidebar compact 2 GB storage meter */}
          <div className="pt-3 border-t border-slate-100 dark:border-white/[0.07] px-2 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1 text-slate-600 dark:text-[#98A2B3] font-medium">
                <HardDrive className="w-3 h-3 text-[#C2410C] dark:text-[#FB923C]" />
                Storage
              </span>
              <span className="font-mono-tabular text-slate-500 dark:text-[#98A2B3]">
                {Math.round(usedPct)}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isFull
                    ? 'bg-red-600 dark:bg-red-500'
                    : isNearLimit
                      ? 'bg-amber-500 dark:bg-amber-400'
                      : 'bg-[#C2410C] dark:bg-[#F97316]'
                }`}
                style={{ width: `${totalBytes > 0 ? Math.max(2, usedPct) : 0}%` }}
              />
            </div>
            <div className="font-mono-tabular text-[11px] text-slate-500 dark:text-[#6B7485]">
              {formatBytes(totalBytes)} / {formatBytes(safeMaxBytes)}
            </div>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="flex-1 min-w-0 w-full space-y-6">
          {/* Mobile collection switcher */}
          <div className="flex lg:hidden items-center gap-2 overflow-x-auto pb-1">
            {[
              { id: 'all' as const, label: `All (${tracks.length})` },
              { id: 'liked' as const, label: `Liked (${likedIds.length})` },
              { id: 'artists' as const, label: `Artists (${artistGroups.length})` },
              { id: 'albums' as const, label: `Albums (${albumGroups.length})` },
              { id: 'genres' as const, label: `Genres (${genreGroups.length})` },
            ].map((item) => {
              const active = section.kind === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectSection({ kind: item.id })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                    active
                      ? 'bg-[#C2410C] border-[#C2410C] text-white dark:bg-[#F97316] dark:border-[#F97316] dark:text-[#0C0F14]'
                      : 'bg-white border-slate-200 text-slate-700 dark:bg-[#13171F] dark:border-white/[0.08] dark:text-[#C4CBD6]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            {playlists.map((pl) => {
              const active = section.kind === 'playlist' && section.id === pl.id;
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => selectSection({ kind: 'playlist', id: pl.id })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                    active
                      ? 'bg-[#C2410C] border-[#C2410C] text-white dark:bg-[#F97316] dark:border-[#F97316] dark:text-[#0C0F14]'
                      : 'bg-white border-slate-200 text-slate-700 dark:bg-[#13171F] dark:border-white/[0.08] dark:text-[#C4CBD6]'
                  }`}
                >
                  {pl.name} ({pl.trackIds.length})
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer bg-slate-100 text-slate-800 dark:bg-white/[0.08] dark:text-[#F1F3F6]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Playlist</span>
            </button>
          </div>

          {/* Mobile inline create playlist form */}
          {showCreateForm && (
            <form onSubmit={handleCreatePlaylistSubmit} className="flex lg:hidden items-center gap-2">
              <input
                type="text"
                autoFocus
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="New playlist name..."
                maxLength={80}
                className="flex-1 h-9 px-3 rounded-lg bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-[#F1F3F6]"
              />
              <button
                type="submit"
                disabled={!newPlaylistName.trim() || creatingPlaylist}
                className="h-9 px-3.5 rounded-lg bg-[#C2410C] text-white dark:bg-[#F97316] dark:text-[#0C0F14] text-xs font-semibold disabled:opacity-40 cursor-pointer"
              >
                Create
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreateForm(false);
                  setNewPlaylistName('');
                }}
                className="h-9 px-2 text-xs text-slate-500 dark:text-[#98A2B3] cursor-pointer"
              >
                Cancel
              </button>
            </form>
          )}

          {/* Hero Banner */}
          <section
            className={`relative rounded-2xl overflow-hidden border border-slate-200 dark:border-white/[0.08] p-6 sm:p-8 ${
              section.kind === 'liked'
                ? 'bg-gradient-to-br from-rose-100 via-white to-orange-50/70 dark:from-[#3A1926] dark:via-[#181722] dark:to-[#0F1219]'
                : 'bg-gradient-to-br from-slate-100 via-white to-orange-50/40 dark:from-[#1E2330] dark:via-[#141822] dark:to-[#0F1219]'
            }`}
          >
            <div className="flex flex-col md:flex-row md:items-end gap-6">
              {/* Cover Artwork */}
              <div className="w-32 h-32 sm:w-40 sm:h-40 rounded-xl overflow-hidden shrink-0 shadow-lg bg-slate-200/80 dark:bg-[#0C0F14] border border-slate-200/80 dark:border-white/[0.08]">
                {section.kind === 'liked' ? (
                  <div className="w-full h-full bg-gradient-to-br from-[#E11D48] via-[#C2410C] to-[#F97316] flex items-center justify-center">
                    <Heart className="w-16 h-16 text-white fill-current" />
                  </div>
                ) : mosaicCovers.length >= 4 ? (
                  <div className="grid grid-cols-2 grid-rows-2 w-full h-full">
                    {mosaicCovers.map((tile, i) => (
                      <Artwork
                        key={`${tile.seed}-${i}`}
                        src={tile.src}
                        alt={tile.alt}
                        seed={tile.seed}
                        className="w-full h-full rounded-none"
                      />
                    ))}
                  </div>
                ) : mosaicCovers.length >= 1 ? (
                  <Artwork
                    src={mosaicCovers[0].src}
                    alt={mosaicCovers[0].alt}
                    seed={mosaicCovers[0].seed}
                    className="w-full h-full rounded-none"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#C2410C]/20 via-slate-200/80 to-slate-300/60 dark:from-[#F97316]/30 dark:via-[#1F2533] dark:to-[#0C0F14] flex items-center justify-center">
                    {activePlaylist ? (
                      <ListMusic className="w-14 h-14 text-[#C2410C] dark:text-[#FB923C]" />
                    ) : (
                      <Disc3 className="w-14 h-14 text-[#C2410C] dark:text-[#FB923C]" />
                    )}
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-slate-600 dark:text-[#CBD5E1]">
                    {heroKicker}
                  </span>

                  {activePlaylist && !editingPlaylist && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditPlaylistName(activePlaylist.name);
                          setEditPlaylistDesc(activePlaylist.description || '');
                          setEditingPlaylist(true);
                          setConfirmDeletePlaylist(false);
                        }}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-white/80 hover:bg-white text-slate-700 border border-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:border-white/[0.08] dark:text-[#F1F3F6] text-[11px] font-medium cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      {confirmDeletePlaylist ? (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeletePlaylist(activePlaylist.id);
                              setConfirmDeletePlaylist(false);
                              selectSection({ kind: 'all' });
                            }}
                            className="h-7 px-2.5 rounded-md bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePlaylist(false)}
                            className="h-7 px-2 text-[11px] text-slate-600 dark:text-[#98A2B3] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePlaylist(true)}
                          title="Delete playlist"
                          className="h-7 w-7 rounded-md bg-white/80 hover:bg-red-50 text-slate-500 hover:text-red-600 border border-slate-200 dark:bg-white/[0.08] dark:hover:bg-red-500/15 dark:border-white/[0.08] dark:text-[#98A2B3] dark:hover:text-red-300 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {activePlaylist && editingPlaylist ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!editPlaylistName.trim()) return;
                      await onUpdatePlaylist(activePlaylist.id, {
                        name: editPlaylistName.trim(),
                        description: editPlaylistDesc.trim(),
                      });
                      setEditingPlaylist(false);
                    }}
                    className="space-y-2 max-w-lg"
                  >
                    <input
                      type="text"
                      value={editPlaylistName}
                      onChange={(e) => setEditPlaylistName(e.target.value)}
                      maxLength={80}
                      placeholder="Playlist name"
                      className="w-full h-9 px-3 rounded-lg bg-white dark:bg-[#0C0F14] border border-slate-300 dark:border-white/[0.14] text-sm font-semibold text-slate-900 dark:text-[#F1F3F6] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
                    />
                    <input
                      type="text"
                      value={editPlaylistDesc}
                      onChange={(e) => setEditPlaylistDesc(e.target.value)}
                      maxLength={240}
                      placeholder="Optional description..."
                      className="w-full h-8 px-3 rounded-lg bg-white dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-700 dark:text-[#C4CBD6] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={!editPlaylistName.trim()}
                        className="h-7 px-3 rounded-md bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:text-[#0C0F14] text-xs font-semibold disabled:opacity-40 cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingPlaylist(false)}
                        className="h-7 px-2.5 rounded-md text-xs text-slate-600 dark:text-[#98A2B3] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <h1
                      className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 dark:text-[#F1F3F6] leading-tight truncate"
                      style={{ textWrap: 'balance' }}
                    >
                      {heroTitle}
                    </h1>
                    {activePlaylist?.description && (
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-[#98A2B3] max-w-2xl">
                        {activePlaylist.description}
                      </p>
                    )}
                  </>
                )}

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-slate-600 dark:text-[#98A2B3] font-mono-tabular">
                  <span>
                    {visibleTracks.length} {visibleTracks.length === 1 ? 'song' : 'songs'}
                  </span>
                  {totalDurationSec > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{formatTotalDuration(totalDurationSec)}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>
                    {section.kind === 'all' && !hasDrilldown
                      ? `${formatBytes(totalBytes)} used`
                      : formatBytes(visibleBytes)}
                  </span>
                </div>

                {/* 2 GB Storage Quota Meter */}
                <div className="max-w-md pt-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-[#CBD5E1]">
                      <HardDrive className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#FB923C]" />
                      <span>Storage</span>
                      {isFull && (
                        <span className="text-red-600 dark:text-red-400 font-semibold">· Full</span>
                      )}
                      {isNearLimit && (
                        <span className="text-amber-700 dark:text-amber-400 font-semibold">
                          · Almost full
                        </span>
                      )}
                    </span>
                    <span className="font-mono-tabular text-slate-600 dark:text-[#98A2B3]">
                      {formatBytes(totalBytes)} / {formatBytes(safeMaxBytes)}
                      <span className="hidden sm:inline"> ({formatBytes(remainingBytes)} free)</span>
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Library storage used"
                    aria-valuenow={Math.round(usedPct)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2 w-full rounded-full bg-slate-200/90 dark:bg-white/[0.1] overflow-hidden"
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isFull
                          ? 'bg-red-600 dark:bg-red-500'
                          : isNearLimit
                            ? 'bg-amber-500 dark:bg-amber-400'
                            : 'bg-[#C2410C] dark:bg-[#F97316]'
                      }`}
                      style={{ width: `${totalBytes > 0 ? Math.max(2, usedPct) : 0}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Action Bar: Play / Shuffle / Repeat + Utility Actions */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={visibleTracks.length === 0}
                onClick={handlePlayAll}
                aria-label={headerIsPlaying ? 'Pause playback' : 'Play collection'}
                className="w-12 h-12 rounded-full bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] inline-flex items-center justify-center shadow-md transition-transform duration-150 hover:scale-105 disabled:opacity-40 disabled:hover:scale-100 cursor-pointer shrink-0"
              >
                {headerIsPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onToggleShuffle}
                aria-pressed={shuffleEnabled}
                title={shuffleEnabled ? 'Shuffle on' : 'Shuffle off'}
                aria-label={shuffleEnabled ? 'Disable shuffle' : 'Enable shuffle'}
                className={`w-10 h-10 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  shuffleEnabled
                    ? 'bg-orange-100 text-[#C2410C] dark:bg-[#F97316]/20 dark:text-[#FB923C]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.08]'
                }`}
              >
                <Shuffle className="w-4.5 h-4.5" />
              </button>

              <button
                type="button"
                onClick={onCycleRepeat}
                title={
                  repeatMode === 'off'
                    ? 'Repeat off'
                    : repeatMode === 'all'
                      ? 'Repeat all'
                      : 'Repeat one'
                }
                aria-label={
                  repeatMode === 'off'
                    ? 'Repeat off — click for repeat all'
                    : repeatMode === 'all'
                      ? 'Repeat all — click for repeat one'
                      : 'Repeat one — click to turn off'
                }
                className={`w-10 h-10 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  repeatMode !== 'off'
                    ? 'bg-orange-100 text-[#C2410C] dark:bg-[#F97316]/20 dark:text-[#FB923C]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.08]'
                }`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-4.5 h-4.5" />
                ) : (
                  <Repeat className="w-4.5 h-4.5" />
                )}
              </button>

              {hasDrilldown && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveArtist(null);
                    setActiveAlbum(null);
                    setActiveGenre(null);
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-slate-200/80 hover:bg-slate-300/70 text-slate-800 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-[#F1F3F6] text-xs font-medium cursor-pointer"
                >
                  <span>Back</span>
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {zipDownloadsEnabled && visibleTracks.length > 0 && !isBrowseGridView && (
                <button
                  type="button"
                  disabled={zipBusy}
                  onClick={() => void handleDownloadZip('all')}
                  className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 dark:bg-[#13171F] dark:hover:bg-white/[0.07] dark:border-white/[0.09] text-xs font-medium dark:text-[#F1F3F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {zipBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
                  <span>
                    {section.kind === 'all' && !searchQuery.trim() && !hasDrilldown
                      ? `Download All ZIP (${totalCount})`
                      : `Download ZIP (${visibleTracks.length})`}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenLocalPlay}
                className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 dark:bg-[#13171F] dark:hover:bg-white/[0.07] dark:border-white/[0.09] text-xs font-medium dark:text-[#F1F3F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Headphones className="w-3.5 h-3.5" />
                <span>Play File</span>
              </button>
              <button
                type="button"
                onClick={onOpenConvert}
                className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 dark:bg-[#13171F] dark:hover:bg-white/[0.07] dark:border-white/[0.09] text-xs font-medium dark:text-[#F1F3F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Convert File</span>
              </button>
              <button
                type="button"
                onClick={onOpenSearch}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:hover:bg-slate-200 dark:text-[#0C0F14] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Find Tracks</span>
              </button>
            </div>
          </div>

          {/* Search, Sort & List/Grid View Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 dark:text-[#6B7485] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Search in library..."
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] text-xs text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316] transition-colors"
              />
            </div>

            {!isBrowseGridView && (
              <div className="flex items-center gap-2.5 flex-wrap">
                <select
                  aria-label="Sort library"
                  value={effectiveSort}
                  onChange={(e) => handleSortChange(e.target.value as ExtendedSort)}
                  className="h-9 px-3 rounded-lg bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] text-xs font-medium text-slate-900 dark:text-[#F1F3F6] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316] cursor-pointer"
                >
                  <option value="newest">Recently Added</option>
                  <option value="title">Title A–Z</option>
                  <option value="artist">Artist A–Z</option>
                  <option value="duration">Longest</option>
                  <option value="size">Largest File</option>
                </select>

                <div className="flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#13171F] border border-slate-200/80 dark:border-white/[0.07]">
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    aria-label="List view"
                    title="List view"
                    className={`h-8 w-8 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${
                      viewMode === 'list'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-white/[0.14] dark:text-white dark:shadow-none'
                        : 'text-slate-500 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white'
                    }`}
                  >
                    <List className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    aria-label="Grid view"
                    title="Grid view"
                    className={`h-8 w-8 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${
                      viewMode === 'grid'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-white/[0.14] dark:text-white dark:shadow-none'
                        : 'text-slate-500 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white'
                    }`}
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Loading / Empty / Browse Grids / Tracks */}
          {loading ? (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07]">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="flex items-center gap-4 px-4 py-3 animate-pulse">
                  <div className="w-10 h-10 rounded-md bg-slate-200 dark:bg-white/[0.06] shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-1/3 rounded bg-slate-200 dark:bg-white/[0.06]" />
                    <div className="h-3 w-1/5 rounded bg-slate-100 dark:bg-white/[0.05]" />
                  </div>
                  <div className="h-6 w-16 rounded bg-slate-200 dark:bg-white/[0.06]" />
                </div>
              ))}
            </div>
          ) : section.kind === 'artists' && !activeArtist ? (
            artistGroups.length === 0 ? (
              <EmptyNotice
                title="No artists yet"
                body="Add songs to your MP3 library to browse them by artist."
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {artistGroups.map((group) => (
                  <button
                    key={group.name}
                    type="button"
                    onClick={() => setActiveArtist(group.name)}
                    className="group text-left rounded-xl bg-white dark:bg-[#13171F] hover:bg-slate-50 dark:hover:bg-[#1A1F2C] border border-slate-200 dark:border-white/[0.07] p-4 space-y-3 transition-colors cursor-pointer"
                  >
                    <div className="relative aspect-square w-full rounded-full overflow-hidden bg-slate-100 dark:bg-white/[0.05]">
                      {group.thumbnail ? (
                        <Artwork
                          src={group.thumbnail}
                          alt={group.name}
                          seed={group.seed}
                          className="w-full h-full rounded-full"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400 dark:text-[#6B7485]">
                          <User className="w-10 h-10" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-[#F1F3F6] truncate group-hover:text-[#C2410C] dark:group-hover:text-[#FB923C] transition-colors">
                        {group.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-[#98A2B3] font-mono-tabular mt-0.5">
                        {group.tracks.length} {group.tracks.length === 1 ? 'song' : 'songs'} · {formatBytes(group.totalBytes)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : section.kind === 'albums' && !activeAlbum ? (
            albumGroups.length === 0 ? (
              <EmptyNotice
                title="No albums yet"
                body="Add songs to your MP3 library to browse them by album."
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {albumGroups.map((group) => (
                  <button
                    key={group.name}
                    type="button"
                    onClick={() => setActiveAlbum(group.name)}
                    className="group text-left rounded-xl bg-white dark:bg-[#13171F] hover:bg-slate-50 dark:hover:bg-[#1A1F2C] border border-slate-200 dark:border-white/[0.07] p-4 space-y-3 transition-colors cursor-pointer"
                  >
                    <div className="relative aspect-square w-full rounded-lg overflow-hidden bg-slate-100 dark:bg-white/[0.05]">
                      <Artwork
                        src={group.thumbnail}
                        alt={group.name}
                        seed={group.seed}
                        className="w-full h-full rounded-lg"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-[#F1F3F6] truncate group-hover:text-[#C2410C] dark:group-hover:text-[#FB923C] transition-colors">
                        {group.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-[#98A2B3] truncate mt-0.5">
                        {group.artist} · {group.tracks.length} {group.tracks.length === 1 ? 'song' : 'songs'}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : section.kind === 'genres' && !activeGenre ? (
            genreGroups.length === 0 ? (
              <EmptyNotice
                title="No genres yet"
                body="Edit song ID3 tags to organize tracks by genre."
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {genreGroups.map((group) => (
                  <button
                    key={group.name}
                    type="button"
                    onClick={() => setActiveGenre(group.name)}
                    className="group text-left rounded-xl bg-white dark:bg-[#13171F] hover:bg-slate-50 dark:hover:bg-[#1A1F2C] border border-slate-200 dark:border-white/[0.07] p-4 space-y-3 transition-colors cursor-pointer"
                  >
                    <div className="w-11 h-11 rounded-lg bg-orange-50 dark:bg-[#F97316]/12 text-[#C2410C] dark:text-[#FB923C] flex items-center justify-center">
                      <Music2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-[#F1F3F6] truncate group-hover:text-[#C2410C] dark:group-hover:text-[#FB923C] transition-colors">
                        {group.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-[#98A2B3] font-mono-tabular mt-0.5">
                        {group.tracks.length} {group.tracks.length === 1 ? 'song' : 'songs'} · {formatBytes(group.totalBytes)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : visibleTracks.length === 0 ? (
            <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] px-6 py-16 text-center space-y-3">
              {section.kind === 'liked' ? (
                <Heart className="w-10 h-10 text-slate-400 dark:text-[#6B7485] mx-auto" />
              ) : activePlaylist ? (
                <ListMusic className="w-10 h-10 text-slate-400 dark:text-[#6B7485] mx-auto" />
              ) : (
                <Disc3 className="w-10 h-10 text-slate-400 dark:text-[#6B7485] mx-auto" />
              )}
              <div className="font-display text-lg font-medium text-slate-900 dark:text-[#F1F3F6]">
                {totalCount === 0
                  ? 'Your MP3 library is empty'
                  : section.kind === 'liked'
                    ? 'No liked songs yet'
                    : activePlaylist
                      ? 'This playlist is empty'
                      : 'No matching songs found'}
              </div>
              <p className="text-sm text-slate-600 dark:text-[#98A2B3] max-w-md mx-auto">
                {totalCount === 0
                  ? 'Save MP3 tracks from search or convert your own audio files. Up to 2.00 GB of storage is available.'
                  : section.kind === 'liked'
                    ? 'Tap the heart button next to any song in your library to save it here.'
                    : activePlaylist
                      ? 'Go to All Songs and use the playlist button on any track to add songs here.'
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
                ) : section.kind === 'liked' || activePlaylist ? (
                  <button
                    type="button"
                    onClick={() => selectSection({ kind: 'all' })}
                    className="inline-flex items-center h-9 px-4 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-sm font-medium dark:text-[#F1F3F6] cursor-pointer"
                  >
                    Browse All Songs
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onSearchQueryChange('');
                      onSourceFilterChange('all');
                      setActiveArtist(null);
                      setActiveAlbum(null);
                      setActiveGenre(null);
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

              {/* Selection & Bulk Actions Toolbar */}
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
                    <span>{allSelected ? 'Deselect all' : `Select all (${visibleTracks.length})`}</span>
                  </button>

                  {selectedIds.size > 0 ? (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-white/15">|</span>
                      <span className="text-xs font-mono-tabular text-slate-700 dark:text-[#C4CBD6]">
                        {selectedIds.size} selected
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedIds(new Set());
                          setConfirmBulkDelete(false);
                        }}
                        className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white transition-colors cursor-pointer"
                      >
                        Clear
                      </button>
                    </>
                  ) : (
                    <span className="text-xs text-slate-500 dark:text-[#6B7485] hidden sm:inline">
                      Select songs to like, add to playlists, download as ZIP, or delete
                    </span>
                  )}
                </div>

                {selectedIds.size > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await onBatchLike(selectedTrackIds, true);
                      }}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-[#F1F3F6] text-xs font-medium cursor-pointer"
                    >
                      <Heart className="w-3.5 h-3.5" />
                      <span>Like</span>
                    </button>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() =>
                          setPlaylistMenuFor((prev) => (prev === 'bulk' ? null : 'bulk'))
                        }
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-[#F1F3F6] text-xs font-medium cursor-pointer"
                      >
                        <ListMusic className="w-3.5 h-3.5" />
                        <span>Add to Playlist</span>
                      </button>
                      {playlistMenuFor === 'bulk' && renderPlaylistMenu(selectedTrackIds, 'right')}
                    </div>

                    {activePlaylist && (
                      <button
                        type="button"
                        onClick={async () => {
                          for (const id of selectedTrackIds) {
                            await onRemoveTrackFromPlaylist(activePlaylist.id, id);
                          }
                          setSelectedIds(new Set());
                        }}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 dark:bg-red-500/15 dark:hover:bg-red-500/25 dark:text-red-300 text-xs font-medium cursor-pointer"
                      >
                        <FolderMinus className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}

                    {zipDownloadsEnabled && (
                      <button
                        type="button"
                        disabled={zipBusy}
                        onClick={() => void handleDownloadZip('selected')}
                        className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        {zipBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Archive className="w-3.5 h-3.5" />
                        )}
                        <span>ZIP ({selectedIds.size})</span>
                      </button>
                    )}

                    {confirmBulkDelete ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={bulkDeleteBusy}
                          onClick={async () => {
                            setBulkDeleteBusy(true);
                            try {
                              await onBatchDeleteTracks(selectedTrackIds);
                              setSelectedIds(new Set());
                              setConfirmBulkDelete(false);
                            } finally {
                              setBulkDeleteBusy(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          {bulkDeleteBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          <span>Confirm Delete ({selectedIds.size})</span>
                        </button>
                        <button
                          type="button"
                          disabled={bulkDeleteBusy}
                          onClick={() => setConfirmBulkDelete(false)}
                          className="h-8 px-2.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmBulkDelete(true)}
                        title="Delete selected MP3 files from library"
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 dark:bg-red-500/15 dark:hover:bg-red-500/25 dark:text-red-300 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete ({selectedIds.size})</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Track List or Grid */}
              {viewMode === 'grid' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {visibleTracks.map((track) => {
                    const isActiveTrack = activePlayerTrack?.id === track.id;
                    const isCurrentPlaying = isActiveTrack && isPlaying;
                    const isLiked = likedSet.has(track.id);
                    const isSelected = selectedIds.has(track.id);

                    return (
                      <div
                        key={track.id}
                        className={`group rounded-xl border p-3.5 space-y-3 transition-colors relative ${
                          isSelected
                            ? 'bg-orange-50/70 border-[#C2410C]/40 dark:bg-[#F97316]/[0.08] dark:border-[#F97316]/35'
                            : 'bg-white dark:bg-[#13171F] hover:bg-slate-50 dark:hover:bg-[#1A1F2C] border-slate-200 dark:border-white/[0.07]'
                        }`}
                      >
                        <div className="relative aspect-square w-full rounded-lg overflow-hidden bg-slate-100 dark:bg-white/[0.05]">
                          <Artwork
                            src={track.thumbnail}
                            alt={track.title}
                            seed={track.id}
                            className="w-full h-full rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() => toggleSelect(track.id)}
                            aria-label={`Select ${track.title}`}
                            className={`absolute top-2 left-2 w-5 h-5 rounded flex items-center justify-center border transition-opacity cursor-pointer ${
                              isSelected
                                ? 'opacity-100 bg-[#C2410C] border-[#C2410C] text-white dark:bg-[#F97316] dark:border-[#F97316] dark:text-[#0C0F14]'
                                : 'opacity-0 group-hover:opacity-100 bg-white/90 border-slate-300 dark:bg-[#0C0F14]/80 dark:border-white/30'
                            }`}
                          >
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => onPlayTrack(track, visibleTrackIds)}
                            aria-label={isCurrentPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                            className={`absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] inline-flex items-center justify-center shadow-lg transition-all cursor-pointer ${
                              isCurrentPlaying
                                ? 'opacity-100 translate-y-0'
                                : 'opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0'
                            }`}
                          >
                            {isCurrentPlaying ? (
                              <Pause className="w-4 h-4 fill-current" />
                            ) : (
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            )}
                          </button>
                        </div>

                        <div className="min-w-0 space-y-0.5">
                          <div
                            dir="auto"
                            className={`text-sm font-semibold truncate ${
                              isActiveTrack
                                ? 'text-[#C2410C] dark:text-[#FB923C]'
                                : 'text-slate-900 dark:text-[#F1F3F6]'
                            }`}
                          >
                            {track.title}
                          </div>
                          <div dir="auto" className="text-xs text-slate-500 dark:text-[#98A2B3] truncate">
                            {track.artist}
                          </div>
                          <div className="text-[11px] font-mono-tabular text-slate-400 dark:text-[#6B7485]">
                            {track.durationSec > 0 ? formatTime(track.durationSec) : '--:--'} · {track.bitrate}k
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-100 dark:border-white/[0.06]">
                          <button
                            type="button"
                            onClick={() => void onToggleLike(track.id)}
                            aria-label={isLiked ? `Unlike ${track.title}` : `Like ${track.title}`}
                            className={`p-1.5 rounded-md cursor-pointer transition-colors ${
                              isLiked
                                ? 'text-[#C2410C] dark:text-[#FB923C]'
                                : 'text-slate-400 hover:text-slate-900 dark:text-[#6B7485] dark:hover:text-white'
                            }`}
                          >
                            <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
                          </button>
                          <div className="flex items-center gap-0.5 relative">
                            <button
                              type="button"
                              onClick={() =>
                                setPlaylistMenuFor((prev) => (prev === track.id ? null : track.id))
                              }
                              title="Add to playlist"
                              className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:text-[#6B7485] dark:hover:text-white cursor-pointer"
                            >
                              <ListMusic className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditTags(track)}
                              title="Edit ID3 tags"
                              className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:text-[#6B7485] dark:hover:text-white cursor-pointer"
                            >
                              <Tag className="w-3.5 h-3.5" />
                            </button>
                            <a
                              href={track.downloadUrl}
                              download
                              title="Download MP3"
                              className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:text-[#6B7485] dark:hover:text-white"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                            {playlistMenuFor === track.id && renderPlaylistMenu([track.id], 'right')}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[820px]">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-white/[0.07] text-[11px] font-medium text-slate-500 dark:text-[#98A2B3]">
                        <th className="py-3 pl-4 pr-2 w-10">
                          <span className="sr-only">Select</span>
                        </th>
                        <th className="py-3 px-2 w-10 text-center font-mono-tabular">#</th>
                        <th className="py-3 px-2 font-medium">Title</th>
                        <th className="py-3 px-3 font-medium">Album</th>
                        <th className="py-3 px-2 w-10 text-center">
                          <span className="sr-only">Like</span>
                        </th>
                        <th className="py-3 px-3 font-medium text-right">Bitrate</th>
                        <th className="py-3 px-3 font-medium text-right">
                          <span className="inline-flex items-center justify-end gap-1" title="Duration">
                            <Clock className="w-3.5 h-3.5" />
                          </span>
                        </th>
                        <th className="py-3 px-3 font-medium text-right">Size</th>
                        <th className="py-3 pl-3 pr-4 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.04]">
                      {visibleTracks.map((track, idx) => {
                        const isActiveTrack = activePlayerTrack?.id === track.id;
                        const isCurrentPlaying = isActiveTrack && isPlaying;
                        const confirming = confirmDeleteId === track.id;
                        const isSelected = selectedIds.has(track.id);
                        const isLiked = likedSet.has(track.id);

                        return (
                          <tr
                            key={track.id}
                            className={`group transition-colors ${
                              isSelected
                                ? 'bg-orange-50/70 dark:bg-[#F97316]/[0.08]'
                                : isActiveTrack
                                  ? 'bg-slate-50/90 dark:bg-white/[0.04]'
                                  : 'hover:bg-slate-50 dark:hover:bg-white/[0.035]'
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

                            <td className="py-2.5 px-2 w-10 text-center">
                              <button
                                type="button"
                                onClick={() => onPlayTrack(track, visibleTrackIds)}
                                aria-label={isCurrentPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                                className="w-7 h-7 rounded inline-flex items-center justify-center cursor-pointer"
                              >
                                <span
                                  className={`font-mono-tabular text-xs group-hover:hidden ${
                                    isActiveTrack
                                      ? 'text-[#C2410C] dark:text-[#FB923C] font-semibold'
                                      : 'text-slate-500 dark:text-[#98A2B3]'
                                  }`}
                                >
                                  {idx + 1}
                                </span>
                                <span className="hidden group-hover:inline-flex items-center justify-center text-slate-900 dark:text-white">
                                  {isCurrentPlaying ? (
                                    <Pause className="w-3.5 h-3.5 fill-current text-[#C2410C] dark:text-[#FB923C]" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                  )}
                                </span>
                              </button>
                            </td>

                            <td className="py-2.5 px-2">
                              <button
                                type="button"
                                onClick={() => onPlayTrack(track, visibleTrackIds)}
                                className="flex items-center gap-3 min-w-0 text-left cursor-pointer w-full"
                              >
                                <Artwork
                                  src={track.thumbnail}
                                  alt={track.title}
                                  seed={track.id}
                                  className="w-10 h-10 rounded-md shrink-0"
                                />
                                <div className="min-w-0">
                                  <div
                                    dir="auto"
                                    className={`text-sm font-medium truncate max-w-[260px] ${
                                      isActiveTrack
                                        ? 'text-[#C2410C] dark:text-[#FB923C]'
                                        : 'text-slate-900 dark:text-[#F1F3F6]'
                                    }`}
                                  >
                                    {track.title}
                                  </div>
                                  <div
                                    dir="auto"
                                    className="text-xs text-slate-500 dark:text-[#98A2B3] truncate max-w-[260px]"
                                  >
                                    {track.artist}
                                  </div>
                                </div>
                              </button>
                            </td>

                            <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-[#98A2B3]">
                              <div dir="auto" className="truncate max-w-[180px]">
                                {track.album || '—'}
                              </div>
                            </td>

                            <td className="py-2.5 px-2 w-10 text-center">
                              <button
                                type="button"
                                onClick={() => void onToggleLike(track.id)}
                                aria-label={
                                  isLiked
                                    ? `Remove ${track.title} from Liked Songs`
                                    : `Add ${track.title} to Liked Songs`
                                }
                                title={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                                className={`h-8 w-8 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                                  isLiked
                                    ? 'text-[#C2410C] dark:text-[#FB923C] hover:bg-orange-50 dark:hover:bg-[#F97316]/10'
                                    : 'text-slate-400 hover:text-slate-900 dark:text-[#6B7485] dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-white/[0.06]'
                                }`}
                              >
                                <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
                              </button>
                            </td>

                            <td className="py-2.5 px-3 text-xs font-mono-tabular text-slate-700 dark:text-[#C4CBD6] text-right whitespace-nowrap">
                              {track.bitrate} kbps
                            </td>

                            <td className="py-2.5 px-3 text-xs font-mono-tabular text-slate-700 dark:text-[#C4CBD6] text-right whitespace-nowrap">
                              {track.durationSec > 0 ? formatTime(track.durationSec) : '--:--'}
                            </td>

                            <td className="py-2.5 px-3 text-xs font-mono-tabular text-slate-500 dark:text-[#98A2B3] text-right whitespace-nowrap">
                              {formatBytes(track.sizeBytes)}
                            </td>

                            <td className="py-2.5 pl-3 pr-4">
                              <div className="flex items-center justify-end gap-1 relative">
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
                                      onClick={() =>
                                        setPlaylistMenuFor((prev) =>
                                          prev === track.id ? null : track.id
                                        )
                                      }
                                      title="Add to playlist"
                                      aria-label={`Add ${track.title} to playlist`}
                                      className="h-8 w-8 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.08] inline-flex items-center justify-center transition-colors cursor-pointer"
                                    >
                                      <ListMusic className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleCopyTrackInfo(track)}
                                      title="Copy title and artist"
                                      aria-label={`Copy info for ${track.title}`}
                                      className="h-8 w-8 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.08] inline-flex items-center justify-center transition-colors cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onEditTags(track)}
                                      title="Edit ID3 tags"
                                      aria-label={`Edit tags for ${track.title}`}
                                      className="h-8 w-8 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.08] inline-flex items-center justify-center transition-colors cursor-pointer"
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
                                    {activePlaylist ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void onRemoveTrackFromPlaylist(activePlaylist.id, track.id)
                                        }
                                        title="Remove from playlist"
                                        aria-label={`Remove ${track.title} from ${activePlaylist.name}`}
                                        className="h-8 w-8 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:text-[#6B7485] dark:hover:text-red-400 dark:hover:bg-red-500/10 inline-flex items-center justify-center transition-colors cursor-pointer"
                                      >
                                        <FolderMinus className="w-3.5 h-3.5" />
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(track.id)}
                                        title="Delete MP3"
                                        aria-label={`Delete ${track.title}`}
                                        className="h-8 w-8 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:text-[#6B7485] dark:hover:text-red-400 dark:hover:bg-red-500/10 inline-flex items-center justify-center transition-colors cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    {playlistMenuFor === track.id &&
                                      renderPlaylistMenu([track.id], 'right')}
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
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function EmptyNotice({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] px-6 py-14 text-center space-y-2">
      <Disc3 className="w-9 h-9 text-slate-400 dark:text-[#6B7485] mx-auto" />
      <div className="font-display text-base font-medium text-slate-900 dark:text-[#F1F3F6]">
        {title}
      </div>
      <p className="text-xs text-slate-600 dark:text-[#98A2B3] max-w-sm mx-auto">{body}</p>
    </div>
  );
}
