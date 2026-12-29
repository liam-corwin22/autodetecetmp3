import { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Download,
  Loader2,
  X,
  Heart,
  Shuffle,
  Repeat,
  Repeat1,
} from 'lucide-react';
import type { PlayerTrack, RepeatMode } from '../types';
import { formatTime, sourceLabel } from '../lib/format';
import { Artwork } from './Artwork';

interface AudioPlayerDockProps {
  track: PlayerTrack | null;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
  onFetchPreview?: (track: PlayerTrack) => void;
  canPrev?: boolean;
  canNext?: boolean;
  shuffleEnabled?: boolean;
  onToggleShuffle?: () => void;
  repeatMode?: RepeatMode;
  onCycleRepeat?: () => void;
  isLiked?: boolean;
  onToggleLike?: (track: PlayerTrack) => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

export function AudioPlayerDock({
  track,
  isPlaying,
  onTogglePlay,
  onPrev,
  onNext,
  onClose,
  onFetchPreview,
  canPrev = false,
  canNext = false,
  shuffleEnabled = false,
  onToggleShuffle,
  repeatMode = 'off',
  onCycleRepeat,
  isLiked = false,
  onToggleLike,
}: AudioPlayerDockProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [buffering, setBuffering] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Setup Web Audio visualizer once audio element is playing
  const ensureVisualizer = () => {
    const audio = audioRef.current;
    if (!audio || audioCtxRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.78;
      const srcNode = ctx.createMediaElementSource(audio);
      srcNode.connect(analyser);
      analyser.connect(ctx.destination);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      sourceNodeRef.current = srcNode;
    } catch {
      // Fallback safely if AudioContext fails
    }
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !track) return;
    setCurrentTime(0);
    setDuration(track.durationSec || 0);
    setLoadError(null);
    setBuffering(true);
    audio.src = track.streamUrl;
    audio.playbackRate = SPEED_OPTIONS[speedIdx];
    audio.load();
    if (isPlaying) {
      ensureVisualizer();
      if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => undefined);
      }
      void audio.play().catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setLoadError('Playback paused — press Play to start audio.');
        setBuffering(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track?.id, track?.streamUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !track) return;
    if (isPlaying) {
      ensureVisualizer();
      if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => undefined);
      }
      void audio.play().catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setLoadError('Press Play again to resume audio.');
      });
    } else {
      audio.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : volume;
  }, [volume, muted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = SPEED_OPTIONS[speedIdx];
  }, [speedIdx]);

  // Draw crisp minimal frequency bars on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;

    const bars = 18;
    const buf = new Uint8Array(32);

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx2d.clearRect(0, 0, w, h);

      const analyser = analyserRef.current;
      if (analyser && isPlaying) {
        analyser.getByteFrequencyData(buf);
      }

      const gap = 2;
      const barW = Math.max(2, (w - gap * (bars - 1)) / bars);

      for (let i = 0; i < bars; i += 1) {
        const raw = analyser && isPlaying ? buf[i + 1] / 255 : 0.12;
        const barH = Math.max(3, raw * h);
        const x = i * (barW + gap);
        const y = (h - barH) / 2;
        const isDark = document.documentElement.classList.contains('dark');
        ctx2d.fillStyle = isPlaying
          ? isDark
            ? '#F97316'
            : '#C2410C'
          : isDark
            ? 'rgba(152,162,179,0.35)'
            : 'rgba(100,116,139,0.35)';
        ctx2d.fillRect(x, y, barW, barH);
      }
      rafRef.current = requestAnimationFrame(draw);
    };
    rafRef.current = requestAnimationFrame(draw);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, track?.id]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => undefined);
      }
    };
  }, []);

  if (!track) return null;

  const totalDur = duration || track.durationSec || 0;
  const speed = SPEED_OPTIONS[speedIdx];

  return (
    <div className="border-t border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#10131A]/95 backdrop-blur-md px-4 sm:px-6 py-3 shrink-0 z-30 transition-colors">
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
          setBuffering(false);
        }}
        onCanPlay={() => setBuffering(false)}
        onPlaying={() => {
          setBuffering(false);
          setLoadError(null);
        }}
        onWaiting={() => setBuffering(true)}
        onEnded={() => {
          const audio = audioRef.current;
          if (repeatMode === 'one' && audio) {
            audio.currentTime = 0;
            setCurrentTime(0);
            void audio.play().catch(() => undefined);
            return;
          }
          if (onNext && canNext) onNext();
          else onTogglePlay();
        }}
        onError={() => {
          setBuffering(false);
          setLoadError('Stream unavailable for this item.');
        }}
      />

      <div className="max-w-[1440px] mx-auto flex items-center gap-4">
        {/* Track info */}
        <div className="flex items-center gap-3 min-w-0 w-[180px] sm:w-[260px] shrink-0">
          <Artwork src={track.thumbnail} alt={track.title} seed={track.id} className="w-11 h-11 rounded-md" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-slate-900 dark:text-[#F1F3F6] truncate">{track.title}</div>
            <div className="text-xs text-slate-500 dark:text-[#98A2B3] truncate flex items-center gap-1.5">
              <span className="truncate">{track.artist}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">{track.sourceDisplay || sourceLabel(track.source)}</span>
              {track.bitrate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular shrink-0">{track.bitrate}k</span>
                </>
              )}
            </div>
          </div>
          {track.isLibraryTrack && onToggleLike && (
            <button
              type="button"
              onClick={() => onToggleLike(track)}
              aria-label={isLiked ? `Remove ${track.title} from Liked Songs` : `Add ${track.title} to Liked Songs`}
              title={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
              className={`p-1.5 rounded-full transition-colors shrink-0 cursor-pointer ${
                isLiked
                  ? 'text-[#C2410C] dark:text-[#FB923C] hover:bg-orange-50 dark:hover:bg-[#F97316]/10'
                  : 'text-slate-400 hover:text-slate-900 dark:text-[#6B7485] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06]'
              }`}
            >
              <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
            </button>
          )}
        </div>

        {/* Center transport & scrub */}
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="flex items-center justify-center gap-1.5 sm:gap-2.5">
            {onToggleShuffle && (
              <button
                type="button"
                onClick={onToggleShuffle}
                aria-label={shuffleEnabled ? 'Disable shuffle' : 'Enable shuffle'}
                aria-pressed={shuffleEnabled}
                title={shuffleEnabled ? 'Shuffle on' : 'Shuffle off'}
                className={`hidden sm:inline-flex p-1.5 rounded-full transition-colors cursor-pointer ${
                  shuffleEnabled
                    ? 'text-[#C2410C] dark:text-[#FB923C] bg-orange-50 dark:bg-[#F97316]/12'
                    : 'text-slate-400 hover:text-slate-900 dark:text-[#6B7485] dark:hover:text-white'
                }`}
              >
                <Shuffle className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onPrev}
              disabled={!canPrev}
              aria-label="Previous track"
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-default"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="w-9 h-9 rounded-full bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              {buffering ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onNext}
              disabled={!canNext}
              aria-label="Next track"
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-default"
            >
              <SkipForward className="w-4 h-4" />
            </button>
            {onCycleRepeat && (
              <button
                type="button"
                onClick={onCycleRepeat}
                aria-label={
                  repeatMode === 'off'
                    ? 'Enable repeat all'
                    : repeatMode === 'all'
                      ? 'Enable repeat one'
                      : 'Disable repeat'
                }
                title={
                  repeatMode === 'off'
                    ? 'Repeat off'
                    : repeatMode === 'all'
                      ? 'Repeat all'
                      : 'Repeat one'
                }
                className={`hidden sm:inline-flex p-1.5 rounded-full transition-colors cursor-pointer ${
                  repeatMode !== 'off'
                    ? 'text-[#C2410C] dark:text-[#FB923C] bg-orange-50 dark:bg-[#F97316]/12'
                    : 'text-slate-400 hover:text-slate-900 dark:text-[#6B7485] dark:hover:text-white'
                }`}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-3.5 h-3.5" />
                ) : (
                  <Repeat className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-[#98A2B3] w-10 text-right shrink-0">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              aria-label="Seek track position"
              min={0}
              max={totalDur || 1}
              step={0.1}
              value={Math.min(currentTime, totalDur || 1)}
              onChange={(e) => {
                const next = Number(e.target.value);
                setCurrentTime(next);
                if (audioRef.current) audioRef.current.currentTime = next;
              }}
              className="studio-slider flex-1 min-w-0"
            />
            <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-[#98A2B3] w-10 shrink-0">
              {totalDur > 0 ? formatTime(totalDur) : '--:--'}
            </span>
          </div>

          {loadError && (
            <div className="text-[11px] text-amber-700 dark:text-amber-400 text-center truncate">{loadError}</div>
          )}
        </div>

        {/* Mobile close control */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close audio player"
          className="sm:hidden p-1.5 -mr-1 text-slate-400 hover:text-slate-900 dark:text-[#6B7485] dark:hover:text-white transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Right controls */}
        <div className="hidden sm:flex items-center gap-3 shrink-0">
          <canvas
            ref={canvasRef}
            width={72}
            height={26}
            aria-hidden="true"
            className="hidden xl:block opacity-90"
          />
          <button
            type="button"
            onClick={() => setSpeedIdx((prev) => (prev + 1) % SPEED_OPTIONS.length)}
            title="Playback speed"
            className="font-mono-tabular text-xs px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] dark:text-[#F1F3F6] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {speed}x
          </button>

          <div className="hidden md:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white cursor-pointer"
            >
              {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.02}
              value={muted ? 0 : volume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                if (v > 0 && muted) setMuted(false);
              }}
              className="studio-slider w-20"
            />
          </div>

          {track.isLibraryTrack && track.downloadUrl ? (
            <a
              href={track.downloadUrl}
              download
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-xs font-medium dark:text-[#F1F3F6] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>MP3</span>
            </a>
          ) : !track.isLocalFile && onFetchPreview ? (
            <button
              type="button"
              onClick={() => onFetchPreview(track)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] text-xs font-semibold dark:text-[#0C0F14] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save MP3</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close audio player"
            className="p-1.5 text-slate-400 hover:text-slate-900 dark:text-[#6B7485] dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
