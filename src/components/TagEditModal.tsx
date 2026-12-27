import { useState, useEffect, type FormEvent } from 'react';
import { X, Loader2 } from 'lucide-react';
import type { LibraryTrack } from '../types';

interface TagEditModalProps {
  track: LibraryTrack | null;
  onClose: () => void;
  onSave: (id: string, updates: { title: string; artist: string; album: string; genre: string; year: string }) => Promise<void>;
}

export function TagEditModal({ track, onClose, onSave }: TagEditModalProps) {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [genre, setGenre] = useState('');
  const [year, setYear] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!track) return;
    setTitle(track.title);
    setArtist(track.artist);
    setAlbum(track.album);
    setGenre(track.genre);
    setYear(track.year);
    setError(null);
  }, [track]);

  useEffect(() => {
    if (!track) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [track, onClose]);

  if (!track) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(track.id, {
        title: title.trim(),
        artist: artist.trim() || 'Unknown Artist',
        album: album.trim(),
        genre: genre.trim(),
        year: year.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update ID3 tags.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 dark:bg-black/70 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tag-modal-title"
        className="w-full max-w-md rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.1] shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/[0.07]">
          <h2 id="tag-modal-title" className="font-display text-lg font-semibold text-slate-900 dark:text-[#F1F3F6]">
            Edit MP3 Tags
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-slate-600 dark:text-[#98A2B3]">
            Changes are written directly into the MP3 file&apos;s embedded ID3v2 header.
          </p>

          <div>
            <label htmlFor="tag-title" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
              Title
            </label>
            <input
              id="tag-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-[#F1F3F6] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
            />
          </div>

          <div>
            <label htmlFor="tag-artist" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
              Artist
            </label>
            <input
              id="tag-artist"
              type="text"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-[#F1F3F6] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
            />
          </div>

          <div>
            <label htmlFor="tag-album" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
              Album
            </label>
            <input
              id="tag-album"
              type="text"
              value={album}
              onChange={(e) => setAlbum(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-[#F1F3F6] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tag-genre" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
                Genre
              </label>
              <input
                id="tag-genre"
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder="e.g. Electronic"
                className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
              />
            </div>
            <div>
              <label htmlFor="tag-year" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
                Year
              </label>
              <input
                id="tag-year"
                type="text"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                placeholder="e.g. 2026"
                className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm font-mono-tabular text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
              />
            </div>
          </div>

          {error && <div className="text-xs text-red-600 dark:text-red-400">{error}</div>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] disabled:opacity-60 text-sm font-semibold transition-colors cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Save Tags</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
