import { useState, useEffect, type FormEvent } from 'react';
import { X, Loader2 } from 'lucide-react';
import type { BitrateOption, SampleRateOption, SearchResult } from '../types';
import { formatTime, parseTimeInput, sourceLabel } from '../lib/format';

export interface FetchOptionsPayload {
  title: string;
  artist: string;
  album: string;
  genre: string;
  bitrate: BitrateOption;
  sampleRate: SampleRateOption;
  startSec?: number;
  endSec?: number;
}

interface FetchOptionsModalProps {
  result: SearchResult | null;
  defaultBitrate: BitrateOption;
  onClose: () => void;
  onConfirm: (result: SearchResult, options: FetchOptionsPayload) => Promise<void>;
}

const BITRATES: BitrateOption[] = ['auto', 128, 192, 256, 320];

export function FetchOptionsModal({ result, defaultBitrate, onClose, onConfirm }: FetchOptionsModalProps) {
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [genre, setGenre] = useState('');
  const [bitrate, setBitrate] = useState<BitrateOption>(defaultBitrate);
  const [sampleRate, setSampleRate] = useState<SampleRateOption>(44100);
  const [startText, setStartText] = useState('');
  const [endText, setEndText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!result) return;
    setTitle(result.title);
    setArtist(result.artist);
    setAlbum(sourceLabel(result.source));
    setGenre(result.genre || '');
    setBitrate(defaultBitrate);
    setSampleRate(44100);
    setStartText('');
    setEndText('');
    setError(null);
  }, [result, defaultBitrate]);

  useEffect(() => {
    if (!result) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [result, onClose]);

  if (!result) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const startSec = parseTimeInput(startText);
    const endSec = parseTimeInput(endText);
    if (startText.trim() && startSec === undefined) {
      setError('Use mm:ss or seconds for start time.');
      return;
    }
    if (endText.trim() && endSec === undefined) {
      setError('Use mm:ss or seconds for end time.');
      return;
    }
    if (startSec !== undefined && endSec !== undefined && endSec <= startSec) {
      setError('End time must be after start time.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(result, {
        title: title.trim() || result.title,
        artist: artist.trim() || result.artist,
        album: album.trim(),
        genre: genre.trim(),
        bitrate,
        sampleRate,
        startSec,
        endSec,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start fetch job.');
    } finally {
      setSubmitting(false);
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
        aria-labelledby="fetch-options-title"
        className="w-full max-w-lg rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.1] shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/[0.07]">
          <h2 id="fetch-options-title" className="font-display text-lg font-semibold text-slate-900 dark:text-[#F1F3F6]">
            MP3 Fetch &amp; Trim Options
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
          <div className="text-xs text-slate-600 dark:text-[#98A2B3]">
            <span>{sourceLabel(result.source)}</span>
            {result.durationSec > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="font-mono-tabular">Full length {formatTime(result.durationSec)}</span>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="fo-title" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
                Track Title
              </label>
              <input
                id="fo-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-[#F1F3F6] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
              />
            </div>
            <div>
              <label htmlFor="fo-artist" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
                Artist
              </label>
              <input
                id="fo-artist"
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-[#F1F3F6] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="fo-album" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
                Album
              </label>
              <input
                id="fo-album"
                type="text"
                value={album}
                onChange={(e) => setAlbum(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-[#F1F3F6] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
              />
            </div>
            <div>
              <label htmlFor="fo-genre" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
                Genre
              </label>
              <input
                id="fo-genre"
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder="Optional"
                className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">Bitrate</div>
              <div className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-[#F1F3F6] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.08]">
                {BITRATES.map((br) => (
                  <button
                    key={br}
                    type="button"
                    onClick={() => setBitrate(br)}
                    title={br === 'auto' ? 'Auto-pick best MP3 bitrate (128–320 kbps) from the source audio' : `${br} kbps MP3`}
                    className={`h-8 rounded-md font-mono-tabular text-xs font-medium transition-colors cursor-pointer ${
                      bitrate === br
                        ? 'bg-[#C2410C] text-white dark:bg-[#F97316] dark:text-[#0C0F14]'
                        : 'text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white'
                    }`}
                  >
                    {br === 'auto' ? 'Auto' : br}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">Sample Rate</div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F1F3F6] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.08]">
                {([44100, 48000] as SampleRateOption[]).map((sr) => (
                  <button
                    key={sr}
                    type="button"
                    onClick={() => setSampleRate(sr)}
                    className={`h-8 rounded-md font-mono-tabular text-xs font-medium transition-colors cursor-pointer ${
                      sampleRate === sr
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-white/[0.12] dark:text-white dark:shadow-none'
                        : 'text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white'
                    }`}
                  >
                    {sr === 44100 ? '44.1 kHz' : '48 kHz'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="fo-start" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
                Start Time (optional)
              </label>
              <input
                id="fo-start"
                type="text"
                value={startText}
                onChange={(e) => setStartText(e.target.value)}
                placeholder="0:00"
                className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] font-mono-tabular text-sm text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
              />
            </div>
            <div>
              <label htmlFor="fo-end" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
                End Time (optional)
              </label>
              <input
                id="fo-end"
                type="text"
                value={endText}
                onChange={(e) => setEndText(e.target.value)}
                placeholder={result.durationSec > 0 ? formatTime(result.durationSec) : 'End'}
                className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] font-mono-tabular text-sm text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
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
              disabled={submitting}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] disabled:opacity-60 text-sm font-semibold transition-colors cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Fetch MP3</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
