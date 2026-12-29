import type { AudioSource } from '../types';

export function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatCount(value?: number): string {
  if (!value || value <= 0) return '';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

export function sourceLabel(source: AudioSource): string {
  switch (source) {
    case 'audius':
      return 'Audius';
    case 'archive':
      return 'Archive.org';
    case 'nozika':
      return 'Nozika';
    case 'hearthis':
      return 'Hearthis';
    case 'ccmixter':
      return 'ccMixter';
    case 'podcast':
      return 'Podcasts';
    case 'librivox':
      return 'LibriVox';
    case 'youtube':
      return 'YouTube';
    case 'upload':
      return 'Converted';
  }
}

export function isYouTubeLikeUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  return /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(trimmed);
}

export function isNozikaLikeUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  return /^(https?:\/\/)?(www\.)?nozika\.co(\/|$)/i.test(trimmed);
}

export function isHearthisLikeUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  return /^(https?:\/\/)?(www\.)?hearthis\.(at|app)\/[^/\s]+\/[^/\s]+/i.test(trimmed);
}

export function parseTimeInput(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^\d+$/.test(trimmed)) {
    const val = Number(trimmed);
    return Number.isFinite(val) && val >= 0 ? val : undefined;
  }
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return undefined;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}
