import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Upload, FileAudio, X, Loader2, Play, Pause } from 'lucide-react';
import type { BitrateOption, ConversionJob, SampleRateOption } from '../types';
import { formatBytes, parseTimeInput } from '../lib/format';
import { parseJsonText } from '../lib/http';

interface ConvertFileViewProps {
  defaultBitrate: BitrateOption;
  onJobCreated: (job: ConversionJob) => void;
  onPlayLocalFile: (file: File) => void;
  activeLocalFileName?: string | null;
  isPlaying?: boolean;
}

const BITRATES: BitrateOption[] = ['auto', 128, 192, 256, 320];
const ACCEPTED_ATTR = '.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,.webm,.mp4,.mov,.mkv,.avi';

export function ConvertFileView({
  defaultBitrate,
  onJobCreated,
  onPlayLocalFile,
  activeLocalFileName,
  isPlaying,
}: ConvertFileViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('SoundFetch Converted');
  const [genre, setGenre] = useState('');
  const [bitrate, setBitrate] = useState<BitrateOption>(defaultBitrate);
  const [sampleRate, setSampleRate] = useState<SampleRateOption>(44100);
  const [startText, setStartText] = useState('');
  const [endText, setEndText] = useState('');

  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const applyFile = (selected: File) => {
    setFile(selected);
    setError(null);
    const cleanedName = selected.name.replace(/\.[^/.]+$/, '').replace(/[_]+/g, ' ').trim();
    if (!title) setTitle(cleanedName || 'Converted Audio');
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) applyFile(dropped);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Select a video or audio file first.');
      return;
    }
    const startSec = parseTimeInput(startText);
    const endSec = parseTimeInput(endText);
    if (startText.trim() && startSec === undefined) {
      setError('Start time must be seconds or mm:ss.');
      return;
    }
    if (endText.trim() && endSec === undefined) {
      setError('End time must be seconds or mm:ss.');
      return;
    }
    if (startSec !== undefined && endSec !== undefined && endSec <= startSec) {
      setError('End time must be after start time.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('title', title.trim() || file.name.replace(/\.[^/.]+$/, ''));
    formData.append('artist', artist.trim() || 'Unknown Artist');
    formData.append('album', album.trim() || 'SoundFetch Converted');
    formData.append('genre', genre.trim());
    formData.append('bitrate', String(bitrate));
    formData.append('sampleRate', String(sampleRate));
    if (startSec !== undefined) formData.append('startSec', String(startSec));
    if (endSec !== undefined) formData.append('endSec', String(endSec));

    setUploading(true);
    setUploadPct(0);
    setError(null);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/jobs/convert');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        setUploadPct(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      setUploading(false);
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const job = parseJsonText<ConversionJob>(xhr.responseText, xhr.status, 'Unexpected response from converter.');
          setFile(null);
          setTitle('');
          setArtist('');
          setGenre('');
          setStartText('');
          setEndText('');
          setUploadPct(0);
          onJobCreated(job);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unexpected response from converter.');
        }
      } else {
        try {
          const parsed = parseJsonText<{ error?: string }>(xhr.responseText, xhr.status, 'Upload failed.');
          setError(parsed.error || 'Upload failed.');
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Upload failed.');
        }
      }
    };
    xhr.onerror = () => {
      setUploading(false);
      setError('Network error while uploading file.');
    };
    xhr.send(formData);
  };

  return (
    <div className="max-w-[920px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="border-b border-slate-200 dark:border-white/[0.07] pb-4">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-[#F1F3F6]">
          Convert Local File to MP3
        </h1>
        <p className="text-sm text-slate-600 dark:text-[#98A2B3] mt-1">
          Extract and encode MP3 audio from MP4, WebM, MOV, MKV, WAV, M4A, FLAC, OGG, or existing MP3 files (up to 150 MB).
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed p-8 sm:p-10 text-center transition-colors ${
            dragActive
              ? 'border-[#C2410C] bg-orange-50 dark:border-[#F97316] dark:bg-[#F97316]/8'
              : 'border-slate-300 bg-white hover:border-slate-400 dark:border-white/[0.16] dark:bg-[#13171F] dark:hover:border-white/[0.28]'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_ATTR}
            className="hidden"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) applyFile(selected);
            }}
          />

          {file ? (
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <div className="w-12 h-12 rounded-lg bg-orange-100 text-[#C2410C] dark:bg-[#F97316]/15 dark:text-[#F97316] flex items-center justify-center shrink-0">
                <FileAudio className="w-6 h-6" />
              </div>
              <div className="text-center sm:text-left min-w-0">
                <div className="text-sm font-medium text-slate-900 dark:text-[#F1F3F6] truncate max-w-md">{file.name}</div>
                <div className="text-xs font-mono-tabular text-slate-500 dark:text-[#98A2B3] mt-0.5">
                  {formatBytes(file.size)}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onPlayLocalFile(file)}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {activeLocalFileName === file.name && isPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5 fill-current" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Play as Audio</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    if (inputRef.current) inputRef.current.value = '';
                  }}
                  aria-label="Clear selected file"
                  className="p-2 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.08] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="w-11 h-11 rounded-lg bg-slate-100 text-slate-700 dark:bg-white/[0.06] dark:text-[#F1F3F6] flex items-center justify-center mx-auto">
                <Upload className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-medium text-slate-900 dark:text-[#F1F3F6]">
                  Drag and drop a media file here
                </div>
                <div className="text-xs text-slate-500 dark:text-[#98A2B3]">
                  MP4 · WebM · MOV · MKV · WAV · M4A · FLAC · OGG · AAC · MP3
                </div>
              </div>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center h-9 px-4 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-sm font-medium dark:text-[#F1F3F6] transition-colors cursor-pointer"
              >
                Choose File
              </button>
            </div>
          )}
        </div>

        <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.07] p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cv-title" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
                Track Title
              </label>
              <input
                id="cv-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Auto-filled from filename"
                className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
              />
            </div>
            <div>
              <label htmlFor="cv-artist" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
                Artist
              </label>
              <input
                id="cv-artist"
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="Unknown Artist"
                className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
              />
            </div>
            <div>
              <label htmlFor="cv-album" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
                Album
              </label>
              <input
                id="cv-album"
                type="text"
                value={album}
                onChange={(e) => setAlbum(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-[#F1F3F6] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
              />
            </div>
            <div>
              <label htmlFor="cv-genre" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
                Genre
              </label>
              <input
                id="cv-genre"
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder="Optional"
                className="w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <div className="text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">MP3 Bitrate</div>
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
                    {br === 'auto' ? 'Auto' : `${br}k`}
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
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-white/[0.14] dark:text-white dark:shadow-none'
                        : 'text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white'
                    }`}
                  >
                    {sr === 44100 ? '44.1k' : '48k'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="cv-start" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
                  Start
                </label>
                <input
                  id="cv-start"
                  type="text"
                  value={startText}
                  onChange={(e) => setStartText(e.target.value)}
                  placeholder="0:00"
                  className="w-full h-10 px-2.5 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] font-mono-tabular text-sm text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
                />
              </div>
              <div>
                <label htmlFor="cv-end" className="block text-xs font-medium text-slate-600 dark:text-[#98A2B3] mb-1.5">
                  End
                </label>
                <input
                  id="cv-end"
                  type="text"
                  value={endText}
                  onChange={(e) => setEndText(e.target.value)}
                  placeholder="End"
                  className="w-full h-10 px-2.5 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] font-mono-tabular text-sm text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316]"
                />
              </div>
            </div>
          </div>

          {uploading && (
            <div className="space-y-1.5">
              <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-[#C2410C] dark:bg-[#F97316] transition-all duration-150"
                  style={{ width: `${uploadPct}%` }}
                />
              </div>
              <div className="text-xs text-slate-600 dark:text-[#98A2B3] font-mono-tabular">Uploading {uploadPct}%...</div>
            </div>
          )}

          {error && <div className="text-xs text-red-600 dark:text-red-400">{error}</div>}

          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={!file || uploading}
              className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] disabled:opacity-50 text-sm font-semibold transition-colors cursor-pointer"
            >
              {uploading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Convert to MP3</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
