import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import multer from 'multer';
import NodeID3 from 'node-id3';
import yts from 'yt-search';
import { Ytdl } from '@distube/ytdl-core';
import { Innertube } from 'youtubei.js';
import { ZipArchive, type ArchiverError } from 'archiver';
import { registerCmsRoutes } from './server-cms.ts';
import { registerCollectionRoutes } from './server-collections.ts';

const PORT = Number(process.env.PORT || 3000);
const APP_ROOT = process.cwd();
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(APP_ROOT, 'data');
const LIBRARY_DIR = path.resolve(DATA_DIR, 'library');
const TMP_DIR = path.resolve(DATA_DIR, 'tmp');
const LIBRARY_DB_PATH = path.resolve(DATA_DIR, 'library.json');
const MAX_LIBRARY_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB max MP3 Library storage
const DIST_DIR = path.resolve(APP_ROOT, 'dist');
const AUDIUS_APP_NAME = 'soundfetch';
const AUDIUS_API_BASE = 'https://discoveryprovider.audius.co/v1';

type AudioSource = 'audius' | 'archive' | 'nozika' | 'hearthis' | 'ccmixter' | 'podcast' | 'librivox' | 'youtube' | 'upload';
type NumericBitrate = 128 | 192 | 256 | 320;
type BitrateOption = 'auto' | NumericBitrate;
type SampleRateOption = 44100 | 48000;
type JobStatus = 'queued' | 'fetching' | 'converting' | 'tagging' | 'completed' | 'failed';

interface SearchResult {
  id: string;
  source: Exclude<AudioSource, 'upload'>;
  sourceId: string;
  title: string;
  artist: string;
  durationSec: number;
  durationText: string;
  thumbnail: string;
  url: string;
  plays?: number;
  genre?: string;
  year?: string;
  description?: string;
  ago?: string;
  fileCount?: number;
  archiveFile?: string;
  nozikaPlaylistId?: string;
  nozikaIndex?: number;
  previewUrl?: string;
  directMp3Available: boolean;
  isLive?: boolean;
  viewsText?: string;
}

interface NozikaTrackItem {
  index: number;
  title: string;
  artist: string;
  album: string;
  genre: string;
  filename: string;
  previewUrl: string;
  downloadUrl: string;
}

interface NozikaAlbumDetail {
  id: string;
  playlistId: string;
  title: string;
  artist: string;
  genre: string;
  description: string;
  thumbnail: string;
  url: string;
  tracks: NozikaTrackItem[];
}

interface ArchiveTrackItem {
  filename: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  durationText: string;
  sizeBytes: number;
  trackNumber: number;
  previewUrl: string;
  downloadUrl: string;
}

interface ArchiveItemDetail {
  identifier: string;
  title: string;
  artist: string;
  year: string;
  genre: string;
  description: string;
  downloads: number;
  thumbnail: string;
  url: string;
  totalDurationSec: number;
  totalSizeBytes: number;
  tracks: ArchiveTrackItem[];
}

interface LibraryTrack {
  id: string;
  filename: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  year: string;
  source: AudioSource;
  sourceId: string;
  sourceUrl: string;
  durationSec: number;
  bitrate: NumericBitrate;
  sampleRate: SampleRateOption;
  sizeBytes: number;
  thumbnail: string;
  createdAt: string;
  streamUrl: string;
  downloadUrl: string;
}

interface ConversionJob {
  id: string;
  title: string;
  artist: string;
  source: AudioSource;
  sourceId: string;
  sourceUrl: string;
  thumbnail: string;
  bitrate: BitrateOption;
  sampleRate: SampleRateOption;
  startSec?: number;
  endSec?: number;
  status: JobStatus;
  progress: number;
  message: string;
  error?: string;
  suggestedQuery?: string;
  trackId?: string;
  track?: LibraryTrack;
  createdAt: string;
  updatedAt: string;
}

interface RawLibraryEntry {
  id: string;
  filename: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  year: string;
  source: AudioSource;
  sourceId: string;
  sourceUrl: string;
  durationSec: number;
  bitrate: NumericBitrate;
  sampleRate: SampleRateOption;
  sizeBytes: number;
  thumbnail: string;
  createdAt: string;
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

const ALLOWED_IMAGE_SUFFIXES = [
  '.ytimg.com',
  '.youtube.com',
  '.audius.co',
  '.audiususercontent.com',
  '.archive.org',
  '.nozika.co',
  '.hearthis.at',
  '.hearthis.app',
  '.ccmixter.org',
  '.mzstatic.com',
  '.librivox.org',
  '.sndcdn.com',
];

const NOZIKA_BASE = 'https://www.nozika.co';
const NOZIKA_HOSTS = new Set(['nozika.co', 'www.nozika.co']);
const NOZIKA_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Referer: 'https://www.nozika.co/',
};

const HEARTHIS_API_BASE = 'https://api-v2.hearthis.at';
const HEARTHIS_HOSTS = new Set(['hearthis.at', 'www.hearthis.at', 'hearthis.app', 'www.hearthis.app']);
const HEARTHIS_HEADERS: Record<string, string> = {
  'User-Agent': 'SoundFetch/1.0',
};
const CCMIXTER_API_BASE = 'https://ccmixter.org/api/query';
const CCMIXTER_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  Referer: 'https://ccmixter.org/',
};
const ITUNES_API_BASE = 'https://itunes.apple.com';
const PODCAST_HEADERS: Record<string, string> = {
  'User-Agent': 'SoundFetch/1.0',
};
const LIBRIVOX_API_BASE = 'https://librivox.org/api/feed/audiobooks';
const LIBRIVOX_HEADERS: Record<string, string> = {
  'User-Agent': 'SoundFetch/1.0',
};

const ALLOWED_UPLOAD_EXTS = new Set([
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.flac',
  '.ogg',
  '.opus',
  '.webm',
  '.mp4',
  '.mov',
  '.mkv',
  '.avi',
]);

const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const AUDIUS_ID_RE = /^[A-Za-z0-9_-]{2,40}$/;
const ARCHIVE_ID_RE = /^[A-Za-z0-9._-]{2,140}$/;
const NOZIKA_PLAYLIST_ID_RE = /^\d{1,12}$/;
const NOZIKA_SLUG_RE = /^[A-Za-z0-9._()'-]{2,180}$/;
const HEARTHIS_PATH_RE = /^[A-Za-z0-9._-]{1,80}\/[A-Za-z0-9._-]{1,160}$/;
const CCMIXTER_ID_RE = /^\d{1,12}$/;
const PODCAST_ID_RE = /^\d{1,16}:\d{1,16}$/;
const LIBRIVOX_ID_RE = /^\d{1,10}$/;

const jobs = new Map<string, ConversionJob>();
interface QueuedTask {
  jobId: string;
  run: () => Promise<void>;
  onCancel?: () => Promise<void>;
}
const jobQueue: QueuedTask[] = [];
let isProcessingQueue = false;

function refreshQueuedMessages(): void {
  jobQueue.forEach((task, idx) => {
    const job = jobs.get(task.jobId);
    if (!job || job.status !== 'queued') return;
    const pos = idx + 1;
    updateJob(task.jobId, {
      progress: 0,
      message: pos === 1 ? 'Next in queue (starts right after current track)...' : `Waiting in queue (#${pos})...`,
    });
  });
}

async function drainSequentialQueue(): Promise<void> {
  if (isProcessingQueue) return;
  isProcessingQueue = true;
  try {
    while (jobQueue.length > 0) {
      const task = jobQueue.shift()!;
      refreshQueuedMessages();
      const job = jobs.get(task.jobId);
      if (!job) {
        if (task.onCancel) await task.onCancel();
        continue;
      }
      try {
        await task.run();
      } catch (err) {
        updateJob(task.jobId, {
          status: 'failed',
          progress: 0,
          message: 'Failed',
          error: err instanceof Error ? err.message : 'Unexpected conversion error.',
        });
      }
    }
  } finally {
    isProcessingQueue = false;
  }
}

function enqueueSequentialJob(
  jobId: string,
  run: () => Promise<void>,
  onCancel?: () => Promise<void>
): void {
  jobQueue.push({ jobId, run, onCancel });
  refreshQueuedMessages();
  void drainSequentialQueue();
}

let ffmpegAvailable = false;
let ffmpegBin = 'ffmpeg';
let ffprobeBin = 'ffprobe';
let ffmpegSource: 'env' | 'system' | 'bundled' | 'missing' = 'missing';
let ytDlpAvailable = false;
const YT_DLP_BIN = process.env.YT_DLP_PATH?.trim() || 'yt-dlp';

async function ensureDirs(): Promise<void> {
  await fsp.mkdir(LIBRARY_DIR, { recursive: true });
  await fsp.mkdir(TMP_DIR, { recursive: true });
  // Remove orphaned temp files left behind by previous interrupted runs
  try {
    const entries = await fsp.readdir(TMP_DIR);
    await Promise.all(
      entries.map(async (name) => {
        const full = safeResolveIn(TMP_DIR, name);
        if (full) await safeUnlink(full);
      })
    );
  } catch {
    // Ignore cleanup errors on startup
  }
}

function safeResolveIn(baseDir: string, fileName: string): string | null {
  const cleanName = path.basename(fileName);
  if (!cleanName || cleanName !== fileName || cleanName.includes('\0')) {
    return null;
  }
  const resolved = path.resolve(baseDir, cleanName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h) || /^0\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const oct = Number(m172[1]);
    if (oct >= 16 && oct <= 31) return true;
  }
  if (/^(fc|fd|fe80)/i.test(h)) {
    return true;
  }
  return false;
}

function assertSafeHttpsUrl(raw: string, allowedSuffixes?: string[]): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (isPrivateOrLoopbackHost(u.hostname)) return null;
    if (allowedSuffixes && allowedSuffixes.length > 0) {
      const host = u.hostname.toLowerCase();
      const matched = allowedSuffixes.some((s) => host === s.replace(/^\./, '') || host.endsWith(s));
      if (!matched) return null;
    }
    return u;
  } catch {
    return null;
  }
}

async function safeFetchWithRedirects(
  rawUrl: string,
  init: RequestInit,
  allowedSuffixes?: string[],
  maxRedirects = 5
): Promise<globalThis.Response> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const safe = assertSafeHttpsUrl(currentUrl, allowedSuffixes);
    if (!safe) {
      throw new Error('Blocked unsafe or unsupported redirect target.');
    }
    const res = await fetch(safe.toString(), { ...init, redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return res;
      if (hop === maxRedirects) {
        throw new Error('Too many redirects from upstream host.');
      }
      currentUrl = new URL(location, safe.toString()).toString();
      continue;
    }
    return res;
  }
  throw new Error('Too many redirects from upstream host.');
}

function parseYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  let candidate = '';
  if (host === 'youtu.be') {
    candidate = parsed.pathname.split('/').filter(Boolean)[0] || '';
  } else if (parsed.pathname.startsWith('/watch')) {
    candidate = parsed.searchParams.get('v') || '';
  } else if (
    parsed.pathname.startsWith('/shorts/') ||
    parsed.pathname.startsWith('/embed/') ||
    parsed.pathname.startsWith('/live/')
  ) {
    candidate = parsed.pathname.split('/').filter(Boolean)[1] || '';
  }

  return YT_ID_RE.test(candidate) ? candidate : null;
}

function formatDuration(sec: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function sliceCodePoints(str: string, maxLen: number): string {
  const chars = Array.from(str);
  return chars.length > maxLen ? chars.slice(0, maxLen).join('') : str;
}

function sanitizeText(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return sliceCodePoints(val.replace(/[\x00-\x1f\x7f]/g, ' ').trim(), maxLen) || fallback;
}

function decodeMulterOriginalName(raw: string): string {
  if (!raw) return '';
  // Multer/busboy decodes non-ASCII multipart filenames as latin1 by default
  const hasHighByte = /[\x80-\xff]/.test(raw);
  const hasWideChar = /[^\x00-\xff]/.test(raw);
  if (hasHighByte && !hasWideChar) {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    if (!decoded.includes('\ufffd')) return decoded;
  }
  return raw;
}

const WINDOWS_RESERVED_NAME_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

function sanitizeDownloadFilename(artist: string, title: string): string {
  const combined = artist && artist !== 'Unknown Artist' ? `${artist} - ${title}` : title;
  let safe = sliceCodePoints(
    combined
      .replace(/[<>:"/\\|?*\x00-\x1f\x7f]+/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
    120
  )
    .replace(/[. ]+$/, '')
    .trim();
  if (!safe || WINDOWS_RESERVED_NAME_RE.test(safe)) {
    safe = safe ? `_${safe}` : 'soundfetch-track';
  }
  return `${safe}.mp3`;
}

function normalizeBitrate(value: unknown): BitrateOption {
  if (typeof value === 'string' && value.trim().toLowerCase() === 'auto') return 'auto';
  const n = Number(value);
  if (n === 128 || n === 192 || n === 256 || n === 320) return n;
  return 192;
}

function chooseAutoBitrate(audioCodec: string, audioBitrateKbps: number): NumericBitrate {
  const codec = audioCodec.toLowerCase();
  if (
    codec === 'flac' ||
    codec === 'alac' ||
    codec === 'wav' ||
    codec === 'aiff' ||
    codec.startsWith('pcm_')
  ) {
    return 320;
  }
  if (!Number.isFinite(audioBitrateKbps) || audioBitrateKbps <= 0) {
    return 192;
  }
  const isHighEfficiencyLossy =
    codec === 'opus' || codec === 'aac' || codec === 'vorbis' || codec === 'eac3' || codec === 'ac3';
  const target = isHighEfficiencyLossy ? audioBitrateKbps * 1.35 : audioBitrateKbps;
  if (target <= 140) return 128;
  if (target <= 210) return 192;
  if (target <= 280) return 256;
  return 320;
}

function normalizeSampleRate(value: unknown): SampleRateOption {
  const n = Number(value);
  if (n === 44100 || n === 48000) return n;
  return 44100;
}

function normalizeTimeSec(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 86400) return undefined;
  return Math.floor(n);
}

function toPublicTrack(raw: RawLibraryEntry): LibraryTrack {
  return {
    ...raw,
    streamUrl: `/api/library/${raw.id}/stream`,
    downloadUrl: `/api/library/${raw.id}/download`,
  };
}

let libraryLockChain: Promise<void> = Promise.resolve();
async function withLibraryLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = libraryLockChain;
  let release!: () => void;
  libraryLockChain = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

async function readLibraryDb(): Promise<RawLibraryEntry[]> {
  try {
    const content = await fsp.readFile(LIBRARY_DB_PATH, 'utf8');
    const parsed = JSON.parse(content);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeLibraryDb(entries: RawLibraryEntry[]): Promise<void> {
  const tmpPath = `${LIBRARY_DB_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fsp.writeFile(tmpPath, JSON.stringify(entries, null, 2), 'utf8');
  await fsp.rename(tmpPath, LIBRARY_DB_PATH);
}

async function getLibraryUsedBytes(): Promise<number> {
  const entries = await readLibraryDb();
  return entries.reduce((sum, e) => sum + (Number(e.sizeBytes) || 0), 0);
}

function updateJob(id: string, patch: Partial<ConversionJob>): void {
  const existing = jobs.get(id);
  if (!existing) return;
  const next: ConversionJob = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  jobs.set(id, next);
  // Keep recent 50 jobs in memory
  if (jobs.size > 50) {
    const sorted = Array.from(jobs.values()).sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    for (let i = 0; i < sorted.length - 50; i += 1) {
      const candidate = sorted[i];
      if (candidate.status === 'completed' || candidate.status === 'failed') {
        jobs.delete(candidate.id);
      }
    }
  }
}

async function testBinary(bin: string, args: string[] = ['-version']): Promise<boolean> {
  if (!bin) return false;
  return new Promise((resolve) => {
    const proc = spawn(bin, args, { shell: false });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
}

async function resolveFfmpeg(): Promise<{
  available: boolean;
  ffmpeg: string;
  ffprobe: string;
  source: 'env' | 'system' | 'bundled' | 'missing';
}> {
  const envFfmpeg = process.env.FFMPEG_PATH?.trim();
  const envFfprobe = process.env.FFPROBE_PATH?.trim();

  let chosenFfmpeg = '';
  let source: 'env' | 'system' | 'bundled' | 'missing' = 'missing';

  if (envFfmpeg && (await testBinary(envFfmpeg))) {
    chosenFfmpeg = envFfmpeg;
    source = 'env';
  } else if (await testBinary('ffmpeg')) {
    chosenFfmpeg = 'ffmpeg';
    source = 'system';
  } else {
    try {
      const mod = (await import('ffmpeg-static')) as { default?: string | null };
      const staticPath = typeof mod.default === 'string' ? mod.default : '';
      if (staticPath && (await testBinary(staticPath))) {
        chosenFfmpeg = staticPath;
        source = 'bundled';
      }
    } catch {
      // Ignore if optional static binary is unavailable
    }
  }

  let chosenFfprobe = 'ffprobe';
  if (envFfprobe && (await testBinary(envFfprobe))) {
    chosenFfprobe = envFfprobe;
  } else if (await testBinary('ffprobe')) {
    chosenFfprobe = 'ffprobe';
  } else {
    try {
      const mod = (await import('ffprobe-static')) as { default?: { path?: string }; path?: string };
      const staticPath = mod.default?.path || mod.path || '';
      if (staticPath && (await testBinary(staticPath))) {
        chosenFfprobe = staticPath;
      }
    } catch {
      // Ignore if optional static binary is unavailable
    }
  }

  return {
    available: Boolean(chosenFfmpeg),
    ffmpeg: chosenFfmpeg || 'ffmpeg',
    ffprobe: chosenFfprobe,
    source,
  };
}

async function detectYtDlp(): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn(YT_DLP_BIN, ['--version'], { shell: false });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
}

async function downloadYouTubeWithYtDlp(
  videoId: string,
  destPath: string,
  onProgress?: (pct: number) => void
): Promise<void> {
  if (!YT_ID_RE.test(videoId)) {
    throw new Error('Invalid YouTube video ID.');
  }
  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const args = [
    '--no-config',
    '--no-cache-dir',
    '--no-playlist',
    '--no-exec',
    '--no-warnings',
    '--js-runtimes',
    'node',
    '--newline',
    '--no-part',
    '--force-overwrites',
    '--max-filesize',
    '150M',
    '-f',
    'bestaudio/best',
    '-o',
    destPath,
    '--',
    canonicalUrl,
  ];
  await new Promise<void>((resolve, reject) => {
    const proc = spawn(YT_DLP_BIN, args, { shell: false });
    let stderr = '';
    let lastPct = -1;
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      proc.kill('SIGTERM');
      reject(new Error('yt-dlp download timed out.'));
    }, 120000);

    proc.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      const m = text.match(/\[download\]\s+(\d{1,3}(?:\.\d+)?)%/);
      if (m && onProgress) {
        const pct = Math.min(100, Math.round(Number(m[1])));
        if (pct !== lastPct) {
          lastPct = pct;
          onProgress(pct);
        }
      }
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 4000) stderr = stderr.slice(-4000);
    });
    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`Failed to launch yt-dlp: ${err.message}`));
    });
    proc.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve();
      } else {
        const tail = stderr.trim().split('\n').slice(-2).join(' ');
        reject(new Error(tail || `yt-dlp exited with code ${code}.`));
      }
    });
  });
  const stat = await fsp.stat(destPath).catch(() => null);
  if (!stat || stat.size === 0) {
    throw new Error('yt-dlp did not write any audio data for this video.');
  }
}

let cachedInnertube: Innertube | null = null;
async function getInnertube(): Promise<Innertube> {
  if (!cachedInnertube) {
    cachedInnertube = await Innertube.create({ generate_session_locally: true });
  }
  return cachedInnertube;
}

async function downloadYouTubeWithYoutubei(
  videoId: string,
  destPath: string,
  onProgress?: (pct: number) => void
): Promise<void> {
  if (!YT_ID_RE.test(videoId)) {
    throw new Error('Invalid YouTube video ID.');
  }
  const yt = await getInnertube();
  const info = await yt.getBasicInfo(videoId, { client: 'IOS' });
  const status = String(info.playability_status?.status || '');
  const reason = String(info.playability_status?.reason || '').trim();
  if (info.basic_info?.is_live) {
    throw new Error('This live stream recording is not available.');
  }
  if (status && status !== 'OK') {
    throw new Error(reason || `YouTube video is unavailable (${status}).`);
  }
  const adaptive = info.streaming_data?.adaptive_formats || [];
  const audioFormats = adaptive
    .filter((f) => f.has_audio && !f.has_video && typeof f.url === 'string' && f.url.length > 0)
    .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0));
  const best = audioFormats[0];
  if (!best?.url) {
    throw new Error('youtubei.js did not return a direct audio stream URL.');
  }
  await downloadToFileWithProgress(
    best.url,
    destPath,
    ['.googlevideo.com'],
    onProgress,
    { 'User-Agent': 'com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)' },
    true
  );
  const stat = await fsp.stat(destPath).catch(() => null);
  if (!stat || stat.size === 0) {
    throw new Error('youtubei.js did not write any audio data for this video.');
  }
}

async function probeDurationSec(filePath: string): Promise<number> {
  return new Promise((resolve) => {
    const proc = spawn(
      ffprobeBin,
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
      { shell: false }
    );
    let out = '';
    proc.stdout.on('data', (chunk) => {
      out += chunk.toString();
    });
    proc.on('error', () => resolve(0));
    proc.on('close', () => {
      const n = Number(out.trim());
      resolve(Number.isFinite(n) && n > 0 ? Math.round(n) : 0);
    });
  });
}

function parseFfmpegTimeSeconds(stderrChunk: string): number | null {
  const m = stderrChunk.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

async function probeAudioStreams(
  filePath: string
): Promise<{
  formatName: string;
  durationSec: number;
  audioCodec: string;
  videoCodec: string;
  audioBitrateKbps: number;
}> {
  const empty = { formatName: '', durationSec: 0, audioCodec: '', videoCodec: '', audioBitrateKbps: 0 };
  return new Promise((resolve) => {
    const proc = spawn(
      ffprobeBin,
      [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_name,codec_type,bit_rate:format=format_name,duration,bit_rate',
        '-of',
        'json',
        filePath,
      ],
      { shell: false }
    );
    let out = '';
    proc.stdout.on('data', (chunk) => {
      out += chunk.toString();
    });
    proc.on('error', () => resolve(empty));
    proc.on('close', (code) => {
      if (code !== 0) {
        resolve(empty);
        return;
      }
      try {
        const parsed = JSON.parse(out) as {
          format?: { format_name?: string; duration?: string; bit_rate?: string };
          streams?: Array<{ codec_name?: string; codec_type?: string; bit_rate?: string }>;
        };
        const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
        const audio = streams.find((s) => s.codec_type === 'audio');
        const video = streams.find((s) => s.codec_type === 'video');
        const dur = Number(parsed.format?.duration || 0);
        const streamBitrate = Number(audio?.bit_rate || 0);
        const formatBitrate = Number(parsed.format?.bit_rate || 0);
        const rawBps =
          Number.isFinite(streamBitrate) && streamBitrate > 0
            ? streamBitrate
            : !video && Number.isFinite(formatBitrate) && formatBitrate > 0
              ? formatBitrate
              : 0;
        resolve({
          formatName: String(parsed.format?.format_name || '').toLowerCase(),
          durationSec: Number.isFinite(dur) && dur > 0 ? dur : 0,
          audioCodec: String(audio?.codec_name || '').toLowerCase(),
          videoCodec: String(video?.codec_name || '').toLowerCase(),
          audioBitrateKbps: rawBps > 0 ? Math.round(rawBps / 1000) : 0,
        });
      } catch {
        resolve(empty);
      }
    });
  });
}

async function isValidMp3File(filePath: string): Promise<boolean> {
  const info = await probeAudioStreams(filePath);
  if (info.audioCodec !== 'mp3' || info.formatName !== 'mp3' || info.durationSec <= 0) {
    return false;
  }
  // Reject unsupported embedded artwork codecs (e.g. WebP) that break Windows Media Player
  if (info.videoCodec && info.videoCodec !== 'mjpeg' && info.videoCodec !== 'png') {
    return false;
  }
  return true;
}

async function hasMp3MagicBytes(filePath: string): Promise<boolean> {
  let fh: fsp.FileHandle | null = null;
  try {
    fh = await fsp.open(filePath, 'r');
    const buf = Buffer.alloc(16);
    const { bytesRead } = await fh.read(buf, 0, 16, 0);
    if (bytesRead < 3) return false;
    if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true; // ID3
    if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return true; // MPEG audio frame sync
    return false;
  } catch {
    return false;
  } finally {
    await fh?.close();
  }
}

async function runFfmpeg(
  args: string[],
  effectiveDuration = 0,
  onProgress?: (pct: number) => void
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const proc = spawn(ffmpegBin, args, { shell: false });
    let stderrTail = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      proc.kill('SIGTERM');
      reject(new Error('Audio conversion timed out.'));
    }, 300000);
    proc.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      stderrTail = (stderrTail + text).slice(-1200);
      if (onProgress && effectiveDuration > 0) {
        const secs = parseFfmpegTimeSeconds(text);
        if (secs !== null) {
          const pct = Math.min(99, Math.max(5, Math.round((secs / effectiveDuration) * 100)));
          onProgress(pct);
        }
      }
    });
    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`FFmpeg failed to start: ${err.message}`));
    });
    proc.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`Audio conversion failed (exit ${code}). ${stderrTail.trim().split('\n').pop() || ''}`));
    });
  });
}

function pushId3MetadataArgs(
  args: string[],
  meta?: { title?: string; artist?: string; album?: string; genre?: string; year?: string }
): void {
  if (!meta) return;
  if (meta.title) args.push('-metadata', `title=${meta.title}`);
  if (meta.artist) args.push('-metadata', `artist=${meta.artist}`);
  if (meta.album) args.push('-metadata', `album=${meta.album}`);
  if (meta.genre) args.push('-metadata', `genre=${meta.genre}`);
  if (meta.year) args.push('-metadata', `date=${meta.year}`);
}

async function normalizeCoverToBaselineJpeg(inputPath: string, outJpgPath: string): Promise<boolean> {
  try {
    await runFfmpeg([
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      inputPath,
      '-map',
      '0:v:0',
      '-frames:v',
      '1',
      '-c:v',
      'mjpeg',
      '-pix_fmt',
      'yuvj420p',
      '-vf',
      'scale=min(640\\,iw):-2',
      '-q:v',
      '3',
      outJpgPath,
    ]);
    const st = await fsp.stat(outJpgPath).catch(() => null);
    return Boolean(st && st.size > 100);
  } catch {
    await safeUnlink(outJpgPath);
    return false;
  }
}

async function transcodeToMp3(options: {
  inputPath: string;
  outputPath: string;
  bitrate: NumericBitrate;
  sampleRate: SampleRateOption;
  startSec?: number;
  endSec?: number;
  expectedDurationSec?: number;
  coverImagePath?: string;
  metadata?: { title: string; artist: string; album: string; genre: string; year: string };
  onProgress?: (pct: number) => void;
}): Promise<void> {
  const effectiveDuration =
    options.endSec !== undefined && options.endSec > (options.startSec ?? 0)
      ? options.endSec - (options.startSec ?? 0)
      : Math.max(0, (options.expectedDurationSec ?? 0) - (options.startSec ?? 0));

  let normalizedCoverPath: string | undefined;
  if (options.coverImagePath) {
    const jpgTmp = safeResolveIn(TMP_DIR, `cover-norm-${crypto.randomUUID()}.jpg`);
    if (jpgTmp && (await normalizeCoverToBaselineJpeg(options.coverImagePath, jpgTmp))) {
      normalizedCoverPath = jpgTmp;
    }
  }

  const buildArgs = (withCover: boolean): string[] => {
    const args: string[] = ['-y', '-hide_banner', '-loglevel', 'info'];
    if (options.startSec !== undefined && options.startSec > 0) {
      args.push('-ss', String(options.startSec));
    }
    args.push('-i', options.inputPath);
    if (withCover && normalizedCoverPath) {
      args.push('-i', normalizedCoverPath);
    }
    if (
      options.endSec !== undefined &&
      options.endSec > 0 &&
      (options.startSec === undefined || options.endSec > options.startSec)
    ) {
      const clipLen = options.endSec - (options.startSec ?? 0);
      args.push('-t', String(clipLen));
    }
    args.push('-map_metadata', '-1', '-map_chapters', '-1');
    args.push('-map', '0:a:0');
    if (withCover && normalizedCoverPath) {
      // Single-frame baseline JPEG already prepared; copy cleanly without -frames:v 1 (which truncates audio in FFmpeg 7)
      args.push(
        '-map',
        '1:v:0',
        '-c:v',
        'copy',
        '-disposition:v:0',
        'attached_pic',
        '-metadata:s:v',
        'title=Album cover',
        '-metadata:s:v',
        'comment=Cover (front)'
      );
    } else {
      args.push('-vn');
    }
    args.push(
      '-c:a',
      'libmp3lame',
      '-b:a',
      `${options.bitrate}k`,
      '-ar',
      String(options.sampleRate),
      '-ac',
      '2',
      '-write_xing',
      '1',
      '-id3v2_version',
      '3'
    );
    pushId3MetadataArgs(args, options.metadata);
    args.push('-f', 'mp3', options.outputPath);
    return args;
  };

  try {
    if (normalizedCoverPath) {
      try {
        await runFfmpeg(buildArgs(true), effectiveDuration, options.onProgress);
        if (await isValidMp3File(options.outputPath)) {
          return;
        }
        await safeUnlink(options.outputPath);
      } catch {
        // Retry cleanly without cover art if an upstream image is malformed or unsupported
        await safeUnlink(options.outputPath);
      }
    }
    await runFfmpeg(buildArgs(false), effectiveDuration, options.onProgress);
  } finally {
    await safeUnlink(normalizedCoverPath);
  }
}

async function fetchImageBufferSafe(thumbnailUrl: string): Promise<{ buf: Buffer; mime: string } | undefined> {
  if (!thumbnailUrl) return undefined;
  const safeUrl = assertSafeHttpsUrl(thumbnailUrl, ALLOWED_IMAGE_SUFFIXES);
  if (!safeUrl) return undefined;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await safeFetchWithRedirects(safeUrl.toString(), { signal: controller.signal }, ALLOWED_IMAGE_SUFFIXES, 3);
    clearTimeout(timer);
    if (!res.ok) return undefined;
    const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!contentType.startsWith('image/')) return undefined;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 2 * 1024 * 1024) return undefined;
    const mime = contentType === 'image/png' || contentType === 'image/webp' ? contentType : 'image/jpeg';
    return { buf, mime };
  } catch {
    return undefined;
  }
}

async function remuxId3TagsWithFfmpeg(
  mp3Path: string,
  meta: { title: string; artist: string; album: string; genre: string; year: string }
): Promise<void> {
  // Keep temp file inside LIBRARY_DIR so atomic rename never hits EXDEV across mounts
  const tempOut = safeResolveIn(LIBRARY_DIR, `.retag-${crypto.randomUUID()}.mp3.tmp`);
  if (!tempOut) throw new Error('Could not resolve safe temp path for tag update.');
  const info = await probeAudioStreams(mp3Path);
  const coverMode: 'copy' | 'transcode' | 'none' =
    info.videoCodec === 'mjpeg' || info.videoCodec === 'png'
      ? 'copy'
      : info.videoCodec
        ? 'transcode'
        : 'none';

  let transcodedCoverJpg: string | undefined;
  if (coverMode === 'transcode') {
    const jpgTmp = safeResolveIn(TMP_DIR, `retag-cover-${crypto.randomUUID()}.jpg`);
    if (jpgTmp && (await normalizeCoverToBaselineJpeg(mp3Path, jpgTmp))) {
      transcodedCoverJpg = jpgTmp;
    }
  }

  const runRemux = async (mode: 'copy' | 'transcode' | 'none'): Promise<void> => {
    const args: string[] = ['-y', '-hide_banner', '-loglevel', 'error', '-i', mp3Path];
    if (mode === 'transcode' && transcodedCoverJpg) {
      args.push('-i', transcodedCoverJpg);
    }
    args.push('-map_metadata', '-1', '-map_chapters', '-1', '-map', '0:a:0', '-c:a', 'copy');
    if (mode === 'copy') {
      args.push('-map', '0:v:0', '-c:v', 'copy', '-disposition:v:0', 'attached_pic');
    } else if (mode === 'transcode' && transcodedCoverJpg) {
      args.push(
        '-map',
        '1:v:0',
        '-c:v',
        'copy',
        '-disposition:v:0',
        'attached_pic',
        '-metadata:s:v',
        'title=Album cover',
        '-metadata:s:v',
        'comment=Cover (front)'
      );
    } else {
      args.push('-vn');
    }
    args.push('-write_xing', '1', '-id3v2_version', '3');
    pushId3MetadataArgs(args, meta);
    args.push('-f', 'mp3', tempOut);
    await runFfmpeg(args);
  };

  try {
    const activeMode = coverMode === 'transcode' && !transcodedCoverJpg ? 'none' : coverMode;
    await runRemux(activeMode);
    if (!(await isValidMp3File(tempOut))) {
      if (activeMode !== 'none') {
        await safeUnlink(tempOut);
        await runRemux('none');
      }
      if (!(await isValidMp3File(tempOut))) {
        throw new Error('Retagged output failed MP3 validation.');
      }
    }
    await fsp.rename(tempOut, mp3Path);
  } catch (err) {
    await safeUnlink(tempOut);
    throw err;
  } finally {
    await safeUnlink(transcodedCoverJpg);
  }
}

async function writeId3Tags(
  mp3Path: string,
  meta: { title: string; artist: string; album: string; genre: string; year: string; thumbnailUrl?: string }
): Promise<void> {
  if (ffmpegAvailable) {
    await remuxId3TagsWithFfmpeg(mp3Path, meta);
    return;
  }
  const tags: Record<string, unknown> = {
    title: meta.title,
    artist: meta.artist,
    album: meta.album || 'SoundFetch Library',
    genre: meta.genre || '',
    year: meta.year || '',
  };
  if (meta.thumbnailUrl) {
    const img = await fetchImageBufferSafe(meta.thumbnailUrl);
    // Avoid image/webp APIC frames which break Windows Media Player (0xC00D36C4)
    if (img && img.mime !== 'image/webp') {
      tags.image = {
        mime: img.mime,
        type: { id: 3, name: 'front cover' },
        description: 'Cover',
        imageBuffer: img.buf,
      };
    }
  }
  try {
    NodeID3.write(tags as NodeID3.Tags, mp3Path);
  } catch {
    // Keep the encoded MP3 even if optional ID3 embedding hits a malformed tag edge case
  }
}

async function safeUnlink(filePath: string | null | undefined): Promise<void> {
  if (!filePath) return;
  try {
    await fsp.unlink(filePath);
  } catch {
    // Ignore missing temp files
  }
}

function normalizeAudiusArtworkUrl(raw: string): string {
  const safe = assertSafeHttpsUrl(raw);
  if (!safe) return '';
  const m = safe.pathname.match(/^\/content\/([A-Za-z0-9]{20,100})\/(150x150|480x480|1000x1000)\.jpg$/);
  if (m) {
    return `${AUDIUS_API_BASE.replace(/\/v1$/, '')}/content/${m[1]}/${m[2]}.jpg`;
  }
  return safe.toString();
}

async function searchAudius(query: string): Promise<SearchResult[]> {
  try {
    const url = `${AUDIUS_API_BASE}/tracks/search?query=${encodeURIComponent(query)}&app_name=${AUDIUS_APP_NAME}&limit=12`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: Array<{
        id?: string;
        title?: string;
        duration?: number;
        genre?: string;
        play_count?: number;
        permalink?: string;
        artwork?: Record<string, string>;
        user?: { name?: string };
      }>;
    };
    return (data.data || [])
      .filter((item) => item.id && AUDIUS_ID_RE.test(item.id) && item.title)
      .slice(0, 12)
      .map((item) => {
        const trackId = String(item.id);
        const dur = Number(item.duration || 0);
        const thumb = item.artwork?.['480x480'] || item.artwork?.['150x150'] || item.artwork?.['1000x1000'] || '';
        const safeThumb = thumb ? normalizeAudiusArtworkUrl(thumb) : '';
        return {
          id: `audius:${trackId}`,
          source: 'audius',
          sourceId: trackId,
          title: sanitizeText(item.title, 180, 'Untitled Track'),
          artist: sanitizeText(item.user?.name, 120, 'Unknown Artist'),
          durationSec: dur,
          durationText: formatDuration(dur),
          thumbnail: safeThumb,
          url: item.permalink ? `https://audius.co${item.permalink}` : `https://audius.co`,
          plays: Number(item.play_count || 0),
          genre: sanitizeText(item.genre, 60),
          previewUrl: `/api/preview/audius/${encodeURIComponent(trackId)}`,
          directMp3Available: true,
        } satisfies SearchResult;
      });
  } catch {
    return [];
  }
}

const archiveMetaCache = new Map<string, { expiresAt: number; detail: ArchiveItemDetail }>();
const ARCHIVE_CACHE_TTL_MS = 5 * 60 * 1000;

function parseArchiveDuration(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, Math.round(raw));
  if (typeof raw !== 'string') return 0;
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').map((p) => Number(p));
    if (parts.some((n) => !Number.isFinite(n))) return 0;
    if (parts.length === 2) return Math.max(0, Math.round(parts[0] * 60 + parts[1]));
    if (parts.length === 3) return Math.max(0, Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]));
    return 0;
  }
  const n = Number(trimmed);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function cleanTrackTitleFromFilename(filename: string): string {
  const base = path.posix.basename(filename).replace(/\.mp3$/i, '');
  return sanitizeText(base.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim(), 180, 'Audio Track');
}

function escapeArchiveQueryTerms(raw: string): string {
  const stripped = raw
    .replace(/[()":\\~^[\]{}!+\-*?&|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped.slice(0, 140);
}

async function fetchArchiveItemDetail(identifier: string, fallbackDownloads = 0): Promise<ArchiveItemDetail | null> {
  if (!ARCHIVE_ID_RE.test(identifier)) return null;
  const cached = archiveMetaCache.get(identifier);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.detail;
  }

  try {
    const metaUrl = `https://archive.org/metadata/${encodeURIComponent(identifier)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(metaUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;

    const data = (await res.json()) as {
      metadata?: {
        title?: string | string[];
        creator?: string | string[];
        year?: string | number | Array<string | number>;
        date?: string | string[];
        subject?: string | string[];
        description?: string | string[];
      };
      files?: Array<{
        name?: string;
        title?: string;
        artist?: string;
        creator?: string;
        album?: string;
        track?: string | number;
        length?: string | number;
        size?: string | number;
        format?: string;
      }>;
    };

    const m = data.metadata || {};
    const titleRaw = Array.isArray(m.title) ? m.title[0] : m.title;
    const creatorRaw = Array.isArray(m.creator) ? m.creator[0] : m.creator;
    const yearRaw = Array.isArray(m.year) ? m.year[0] : m.year;
    const dateRaw = Array.isArray(m.date) ? m.date[0] : m.date;
    const subjectRaw = Array.isArray(m.subject) ? m.subject[0] : m.subject;
    const descRaw = Array.isArray(m.description) ? m.description.join(' ') : m.description;

    const itemTitle = sanitizeText(titleRaw, 180, identifier);
    const itemArtist = sanitizeText(creatorRaw, 120, 'Internet Archive');
    const itemYear = sanitizeText(
      yearRaw !== undefined ? String(yearRaw) : typeof dateRaw === 'string' ? dateRaw.slice(0, 4) : '',
      10
    );
    const itemGenre = sanitizeText(
      typeof subjectRaw === 'string' ? subjectRaw.split(';')[0].split(',')[0].trim() : '',
      60
    );
    const itemDesc = sanitizeText(typeof descRaw === 'string' ? stripHtmlTags(descRaw) : '', 320);

    const allMp3 = (data.files || []).filter(
      (f): f is typeof f & { name: string } =>
        typeof f.name === 'string' &&
        f.name.toLowerCase().endsWith('.mp3') &&
        !f.name.startsWith('__')
    );

    const lowerNames = new Set(allMp3.map((f) => f.name.toLowerCase()));
    const dedupedMp3 = allMp3.filter((f) => {
      const lower = f.name.toLowerCase();
      if (lower.endsWith('_64kb.mp3')) {
        const main = lower.replace(/_64kb\.mp3$/, '.mp3');
        if (lowerNames.has(main)) return false;
      }
      if (lower.endsWith('_vbr.mp3')) {
        const main = lower.replace(/_vbr\.mp3$/, '.mp3');
        if (lowerNames.has(main)) return false;
      }
      return true;
    });

    const tracks: ArchiveTrackItem[] = dedupedMp3
      .map((f, idx) => {
        const fileName = f.name;
        const encodedParts = fileName.split('/').map((seg) => encodeURIComponent(seg)).join('/');
        const dur = parseArchiveDuration(f.length);
        const sizeBytes = Math.max(0, Number(f.size) || 0);
        const rawTrackNum = typeof f.track === 'number' ? f.track : parseInt(String(f.track || ''), 10);
        const trackNumber = Number.isFinite(rawTrackNum) && rawTrackNum > 0 ? rawTrackNum : idx + 1;
        return {
          filename: fileName,
          title: sanitizeText(f.title, 180, cleanTrackTitleFromFilename(fileName)),
          artist: sanitizeText(f.artist || f.creator, 120, itemArtist),
          album: sanitizeText(f.album, 120, itemTitle),
          durationSec: dur,
          durationText: dur > 0 ? formatDuration(dur) : 'MP3',
          sizeBytes,
          trackNumber,
          previewUrl: `/api/preview/archive/${encodeURIComponent(identifier)}?file=${encodeURIComponent(fileName)}`,
          downloadUrl: `https://archive.org/download/${encodeURIComponent(identifier)}/${encodedParts}`,
        };
      })
      .sort((a, b) => a.trackNumber - b.trackNumber || a.filename.localeCompare(b.filename));

    const totalDurationSec = tracks.reduce((sum, t) => sum + t.durationSec, 0);
    const totalSizeBytes = tracks.reduce((sum, t) => sum + t.sizeBytes, 0);

    const detail: ArchiveItemDetail = {
      identifier,
      title: itemTitle,
      artist: itemArtist,
      year: itemYear,
      genre: itemGenre,
      description: itemDesc,
      downloads: fallbackDownloads,
      thumbnail: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
      url: `https://archive.org/details/${encodeURIComponent(identifier)}`,
      totalDurationSec,
      totalSizeBytes,
      tracks,
    };

    if (archiveMetaCache.size > 150) {
      const oldestKey = archiveMetaCache.keys().next().value;
      if (oldestKey) archiveMetaCache.delete(oldestKey);
    }
    archiveMetaCache.set(identifier, { expiresAt: Date.now() + ARCHIVE_CACHE_TTL_MS, detail });
    return detail;
  } catch {
    return null;
  }
}

async function searchArchive(
  query: string,
  options: { page?: number; rows?: number; enrich?: boolean } = {}
): Promise<{ results: SearchResult[]; totalFound: number; page: number; rows: number }> {
  const page = Math.max(1, Math.min(20, Math.floor(options.page || 1)));
  const rows = Math.max(1, Math.min(50, Math.floor(options.rows || 20)));
  try {
    const cleanQ = escapeArchiveQueryTerms(query);
    if (!cleanQ) return { results: [], totalFound: 0, page, rows };
    const archiveQuery = `mediatype:audio AND format:(MP3 OR "VBR MP3" OR "128Kbps MP3" OR "64Kbps MP3") AND (${cleanQ})`;
    const url =
      `https://archive.org/advancedsearch.php?q=${encodeURIComponent(archiveQuery)}` +
      `&fl[]=identifier,title,creator,downloads,year,date,subject,description,item_size` +
      `&sort[]=downloads+desc&rows=${rows}&page=${page}&output=json`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { results: [], totalFound: 0, page, rows };
    const data = (await res.json()) as {
      response?: {
        numFound?: number;
        docs?: Array<{
          identifier?: string;
          title?: string | string[];
          creator?: string | string[];
          downloads?: number;
          year?: string | number;
          date?: string | string[];
          subject?: string | string[];
          description?: string | string[];
        }>;
      };
    };

    const totalFound = Number(data.response?.numFound || 0);
    const docs = (data.response?.docs || []).filter(
      (d) => d.identifier && ARCHIVE_ID_RE.test(d.identifier)
    );

    const baseResults: SearchResult[] = docs.map((d) => {
      const identifier = String(d.identifier);
      const titleRaw = Array.isArray(d.title) ? d.title[0] : d.title;
      const creatorRaw = Array.isArray(d.creator) ? d.creator[0] : d.creator;
      const dateRaw = Array.isArray(d.date) ? d.date[0] : d.date;
      const subjectRaw = Array.isArray(d.subject) ? d.subject[0] : d.subject;
      const descRaw = Array.isArray(d.description) ? d.description.join(' ') : d.description;
      const yearStr = sanitizeText(
        d.year !== undefined ? String(d.year) : typeof dateRaw === 'string' ? dateRaw.slice(0, 4) : '',
        10
      );
      const genreStr = sanitizeText(
        typeof subjectRaw === 'string' ? subjectRaw.split(';')[0].split(',')[0].trim() : '',
        60
      );

      return {
        id: `archive:${identifier}`,
        source: 'archive',
        sourceId: identifier,
        title: sanitizeText(titleRaw, 180, identifier),
        artist: sanitizeText(creatorRaw, 120, 'Internet Archive'),
        durationSec: 0,
        durationText: yearStr || 'MP3',
        thumbnail: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
        url: `https://archive.org/details/${encodeURIComponent(identifier)}`,
        plays: Number(d.downloads || 0),
        genre: genreStr,
        year: yearStr,
        description: sanitizeText(typeof descRaw === 'string' ? stripHtmlTags(descRaw) : '', 240),
        previewUrl: `/api/preview/archive/${encodeURIComponent(identifier)}`,
        directMp3Available: true,
      };
    });

    if (options.enrich !== false && baseResults.length > 0) {
      let cursor = 0;
      const enrichCount = Math.min(baseResults.length, 20);
      const workers = Array.from({ length: Math.min(5, enrichCount) }, async () => {
        while (cursor < enrichCount) {
          const idx = cursor;
          cursor += 1;
          const item = baseResults[idx];
          const detail = await fetchArchiveItemDetail(item.sourceId, item.plays || 0);
          if (!detail || detail.tracks.length === 0) continue;
          const firstTrack = detail.tracks[0];
          item.fileCount = detail.tracks.length;
          item.archiveFile = firstTrack.filename;
          item.previewUrl = firstTrack.previewUrl;
          item.artist = item.artist === 'Internet Archive' && detail.artist ? detail.artist : item.artist;
          item.genre = item.genre || detail.genre;
          item.year = item.year || detail.year;
          item.description = item.description || detail.description;
          item.durationSec = detail.tracks.length === 1 ? firstTrack.durationSec : detail.totalDurationSec || firstTrack.durationSec;
          item.durationText =
            detail.totalDurationSec > 0
              ? formatDuration(detail.totalDurationSec)
              : firstTrack.durationSec > 0
                ? formatDuration(firstTrack.durationSec)
                : detail.year || 'MP3';
        }
      });
      await Promise.all(workers);
    }

    return { results: baseResults, totalFound, page, rows };
  } catch {
    return { results: [], totalFound: 0, page, rows };
  }
}

async function resolveArchiveMp3(
  identifier: string,
  requestedFile?: string
): Promise<{ url: string; filename: string; durationSec: number; title?: string; artist?: string; album?: string } | null> {
  const detail = await fetchArchiveItemDetail(identifier);
  if (!detail || detail.tracks.length === 0) return null;
  let chosen = detail.tracks[0];
  if (requestedFile) {
    const matched = detail.tracks.find((t) => t.filename === requestedFile);
    if (matched) chosen = matched;
    else return null;
  }
  return {
    url: chosen.downloadUrl,
    filename: chosen.filename,
    durationSec: chosen.durationSec,
    title: chosen.title,
    artist: chosen.artist,
    album: chosen.album,
  };
}

const nozikaDetailCache = new Map<string, { expiresAt: number; detail: NozikaAlbumDetail }>();
const NOZIKA_CACHE_TTL_MS = 5 * 60 * 1000;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function splitNozikaArtistTitle(rawTitle: string): { artist: string; title: string } {
  const cleaned = sanitizeText(decodeHtmlEntities(rawTitle).replace(/\s+/g, ' '), 180, 'Untitled Track');
  const sepIdx = cleaned.indexOf(' - ');
  if (sepIdx > 1 && sepIdx < cleaned.length - 3) {
    const artist = cleaned.slice(0, sepIdx).trim();
    const title = cleaned.slice(sepIdx + 3).trim();
    if (artist && title) return { artist, title };
  }
  return { artist: 'Nozika', title: cleaned };
}

function extractGenreFromNozikaPath(mp3Path: string): string {
  const parts = mp3Path.split('/').filter(Boolean);
  if (parts.length >= 3 && parts[0].toLowerCase() === 'music') {
    return sanitizeText(parts[1], 60);
  }
  return '';
}

function parseNozikaUrl(
  input: string
):
  | { kind: 'album'; slug: string }
  | { kind: 'playlist'; playlistId: string }
  | { kind: 'song_search'; query: string }
  | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (!NOZIKA_HOSTS.has(parsed.hostname.toLowerCase())) return null;

  const p = parsed.pathname;
  const albumMatch = p.match(/^\/music-([A-Za-z0-9._()'-]+)-mp3\.html$/i);
  if (albumMatch && NOZIKA_SLUG_RE.test(albumMatch[1])) {
    return { kind: 'album', slug: albumMatch[1] };
  }
  const playMatch = p.match(/^\/play_(\d{1,12})_\d+_/i);
  if (playMatch && NOZIKA_PLAYLIST_ID_RE.test(playMatch[1])) {
    return { kind: 'playlist', playlistId: playMatch[1] };
  }
  if (p.toLowerCase() === '/playlist.php') {
    const pid = parsed.searchParams.get('id') || '';
    if (NOZIKA_PLAYLIST_ID_RE.test(pid)) {
      return { kind: 'playlist', playlistId: pid };
    }
  }
  if (p.toLowerCase() === '/song.php') {
    const name = (parsed.searchParams.get('art_name') || '').trim();
    if (name) return { kind: 'song_search', query: name.slice(0, 120) };
  }
  if (p.toLowerCase() === '/search_result.php') {
    const cle = (parsed.searchParams.get('cle') || '').trim();
    if (cle) return { kind: 'song_search', query: cle.slice(0, 120) };
  }
  return null;
}

function isValidNozikaSourceId(sourceId: string): boolean {
  return NOZIKA_PLAYLIST_ID_RE.test(sourceId) || NOZIKA_SLUG_RE.test(sourceId);
}

function cacheNozikaDetail(key: string, detail: NozikaAlbumDetail): void {
  if (nozikaDetailCache.size > 150) {
    const oldest = nozikaDetailCache.keys().next().value;
    if (oldest) nozikaDetailCache.delete(oldest);
  }
  nozikaDetailCache.set(key, { expiresAt: Date.now() + NOZIKA_CACHE_TTL_MS, detail });
}

async function fetchNozikaPlaylistById(
  playlistId: string,
  meta?: { id?: string; title?: string; artist?: string; description?: string; thumbnail?: string; url?: string }
): Promise<NozikaAlbumDetail | null> {
  if (!NOZIKA_PLAYLIST_ID_RE.test(playlistId)) return null;
  const cacheKey = `pl:${playlistId}`;
  const cached = nozikaDetailCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.detail;
  }

  try {
    const url = `${NOZIKA_BASE}/playlist.php?id=${encodeURIComponent(playlistId)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(url, { headers: NOZIKA_HEADERS, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;

    const html = await res.text();
    const liMatches = html.matchAll(/<li[^>]*class="[^"]*playlist-item[^"]*"[^>]*>/gi);
    const tracks: NozikaTrackItem[] = [];
    const seenUrls = new Set<string>();
    let detectedGenre = '';

    for (const m of liMatches) {
      const tag = m[0];
      const mp3Match = tag.match(/data-mp3="([^"]+)"/i);
      if (!mp3Match) continue;
      const rawMp3 = decodeHtmlEntities(mp3Match[1]).trim();
      if (!rawMp3 || !rawMp3.toLowerCase().includes('.mp3')) continue;

      let resolvedMp3: string;
      try {
        const absUrl = new URL(rawMp3, `${NOZIKA_BASE}/`).toString();
        const safe = assertSafeHttpsUrl(absUrl, ['.nozika.co']);
        if (!safe) continue;
        resolvedMp3 = safe.toString();
      } catch {
        continue;
      }
      if (seenUrls.has(resolvedMp3)) continue;
      seenUrls.add(resolvedMp3);

      const titleMatch = tag.match(/data-title="([^"]*)"/i);
      const rawTitleAttr = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : '';
      const baseFilename = path.posix.basename(rawMp3);
      const fallbackTitle = baseFilename.replace(/\.mp3$/i, '').replace(/[_]+/g, ' ').trim();
      const rawDisplay = rawTitleAttr || fallbackTitle || `Track ${tracks.length + 1}`;
      const genre = extractGenreFromNozikaPath(rawMp3);
      if (!detectedGenre && genre) detectedGenre = genre;

      const split = splitNozikaArtistTitle(rawDisplay);
      const folderName = (() => {
        const segs = rawMp3.split('/').filter(Boolean);
        return segs.length >= 4 && segs[0].toLowerCase() === 'music' ? sanitizeText(segs[2], 120) : '';
      })();
      const folderSplit = folderName ? splitNozikaArtistTitle(folderName) : { artist: 'Nozika', title: '' };

      const trackIndex = tracks.length;
      const resolvedTitle =
        split.artist === 'Nozika' && folderSplit.artist !== 'Nozika' && folderSplit.title
          ? folderSplit.title
          : split.title;
      const trackArtist =
        split.artist !== 'Nozika'
          ? split.artist
          : folderSplit.artist !== 'Nozika'
            ? folderSplit.artist
            : meta?.artist && meta.artist !== 'Nozika'
              ? meta.artist
              : folderName || 'Nozika';

      tracks.push({
        index: trackIndex,
        title: resolvedTitle,
        artist: trackArtist,
        album: meta?.title || folderName || 'Nozika',
        genre: genre || detectedGenre,
        filename: baseFilename,
        previewUrl: `/api/preview/nozika/${encodeURIComponent(playlistId)}?index=${trackIndex}`,
        downloadUrl: resolvedMp3,
      });
    }

    if (tracks.length === 0) return null;

    const first = tracks[0];
    const detail: NozikaAlbumDetail = {
      id: meta?.id || playlistId,
      playlistId,
      title: meta?.title || first.album || first.title,
      artist: meta?.artist || first.artist,
      genre: detectedGenre,
      description: meta?.description || '',
      thumbnail: meta?.thumbnail || '',
      url: meta?.url || `${NOZIKA_BASE}/playlist.php?id=${encodeURIComponent(playlistId)}`,
      tracks,
    };

    cacheNozikaDetail(cacheKey, detail);
    return detail;
  } catch {
    return null;
  }
}

async function fetchNozikaAlbumDetail(slug: string): Promise<NozikaAlbumDetail | null> {
  if (!NOZIKA_SLUG_RE.test(slug)) return null;
  const cacheKey = `slug:${slug}`;
  const cached = nozikaDetailCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.detail;
  }

  try {
    const pageUrl = `${NOZIKA_BASE}/music-${encodeURIComponent(slug)}-mp3.html`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(pageUrl, { headers: NOZIKA_HEADERS, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;

    const html = await res.text();
    const plMatch = html.match(/playlist\.php\?id=(\d{1,12})/i);
    if (!plMatch || !NOZIKA_PLAYLIST_ID_RE.test(plMatch[1])) return null;
    const playlistId = plMatch[1];

    const ogImgMatch = html.match(/property="og:image"\s+content="([^"]+)"/i);
    const ogTitleMatch = html.match(/property="og:title"\s+content="([^"]+)"/i);
    const ogDescMatch = html.match(/property="og:description"\s+content="([^"]+)"/i);

    const slugTitle = slug.replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
    const rawOgTitle = ogTitleMatch
      ? decodeHtmlEntities(ogTitleMatch[1]).replace(/\s*MP3\s+Songs?\s+Download\s*$/i, '').trim()
      : '';
    const ogSplit = rawOgTitle ? splitNozikaArtistTitle(rawOgTitle) : { artist: 'Nozika', title: '' };
    const slugSplit = splitNozikaArtistTitle(slugTitle);
    const split = ogSplit.artist !== 'Nozika' ? ogSplit : slugSplit.artist !== 'Nozika' ? slugSplit : ogSplit.title ? ogSplit : slugSplit;
    const rawThumb = ogImgMatch ? decodeHtmlEntities(ogImgMatch[1]).trim() : '';
    const safeThumb = rawThumb ? assertSafeHttpsUrl(new URL(rawThumb, `${NOZIKA_BASE}/`).toString(), ['.nozika.co'])?.toString() || '' : '';
    const desc = ogDescMatch ? sanitizeText(stripHtmlTags(decodeHtmlEntities(ogDescMatch[1])), 260) : '';

    const detail = await fetchNozikaPlaylistById(playlistId, {
      id: slug,
      title: split.artist !== 'Nozika' ? `${split.artist} - ${split.title}` : split.title,
      artist: split.artist,
      description: desc,
      thumbnail: safeThumb,
      url: pageUrl,
    });
    if (!detail) return null;
    cacheNozikaDetail(cacheKey, detail);
    return detail;
  } catch {
    return null;
  }
}

async function resolveNozikaDetail(idOrSlug: string): Promise<NozikaAlbumDetail | null> {
  if (NOZIKA_PLAYLIST_ID_RE.test(idOrSlug)) {
    return fetchNozikaPlaylistById(idOrSlug);
  }
  if (NOZIKA_SLUG_RE.test(idOrSlug)) {
    return fetchNozikaAlbumDetail(idOrSlug);
  }
  return null;
}

async function searchNozika(query: string, options: { enrich?: boolean; limit?: number } = {}): Promise<SearchResult[]> {
  const limit = Math.max(1, Math.min(30, options.limit || 20));
  try {
    const url = `${NOZIKA_BASE}/search_result.php?cle=${encodeURIComponent(query)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(url, { headers: NOZIKA_HEADERS, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];

    const html = await res.text();
    const sections = html.split('<div class="filmborder">');
    let searchSection = '';
    for (let i = sections.length - 1; i >= 1; i -= 1) {
      const sec = sections[i];
      const heading = sec.match(/current-menu-item[^>]*><a[^>]*>([^<]*)<\/a>/i)?.[1]?.trim() || '';
      if (heading && !/nouveaux albums/i.test(heading)) {
        searchSection = sec;
        break;
      }
    }
    if (!searchSection) return [];

    const cardRe =
      /<div class="moviefilm">\s*<a href="(music-([^"]+?)-mp3\.html)">\s*<img src="([^"]*)"[^>]*>\s*<\/a>\s*<div class="movief">\s*<a[^>]*>([^<]+)<\/a>/gi;
    const results: SearchResult[] = [];
    const seenSlugs = new Set<string>();

    for (const m of searchSection.matchAll(cardRe)) {
      const relHref = m[1];
      const slug = m[2];
      const rawImg = decodeHtmlEntities(m[3] || '').trim();
      const rawTitle = decodeHtmlEntities(m[4] || '').trim();
      if (!NOZIKA_SLUG_RE.test(slug) || seenSlugs.has(slug)) continue;
      seenSlugs.add(slug);

      const safeThumb = rawImg
        ? assertSafeHttpsUrl(new URL(rawImg, `${NOZIKA_BASE}/`).toString(), ['.nozika.co'])?.toString() || ''
        : '';
      const split = splitNozikaArtistTitle(rawTitle);

      results.push({
        id: `nozika:${slug}`,
        source: 'nozika',
        sourceId: slug,
        title: split.artist !== 'Nozika' ? `${split.artist} - ${split.title}` : split.title,
        artist: split.artist,
        durationSec: 0,
        durationText: 'MP3',
        thumbnail: safeThumb,
        url: `${NOZIKA_BASE}/${relHref}`,
        previewUrl: `/api/preview/nozika/${encodeURIComponent(slug)}?index=0`,
        nozikaIndex: 0,
        directMp3Available: true,
      });

      if (results.length >= limit) break;
    }

    if (options.enrich !== false && results.length > 0) {
      let cursor = 0;
      const enrichCount = Math.min(results.length, 8);
      const workers = Array.from({ length: Math.min(4, enrichCount) }, async () => {
        while (cursor < enrichCount) {
          const idx = cursor;
          cursor += 1;
          const item = results[idx];
          const detail = await fetchNozikaAlbumDetail(item.sourceId);
          if (!detail || detail.tracks.length === 0) continue;
          item.fileCount = detail.tracks.length;
          item.nozikaPlaylistId = detail.playlistId;
          item.genre = item.genre || detail.genre;
          item.description = detail.description || undefined;
          item.previewUrl = detail.tracks[0].previewUrl;
          item.durationText = detail.tracks.length > 1 ? `${detail.tracks.length} tracks` : 'MP3';
          if (detail.thumbnail && !item.thumbnail) item.thumbnail = detail.thumbnail;
        }
      });
      await Promise.all(workers);
    }

    return results;
  } catch {
    return [];
  }
}

function parseHearthisUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (!HEARTHIS_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const trackPath = `${parts[0]}/${parts[1]}`;
  return HEARTHIS_PATH_RE.test(trackPath) ? trackPath : null;
}

interface HearthisApiTrack {
  id?: string | number;
  title?: string;
  duration?: string | number;
  genre?: string;
  playback_count?: string | number;
  permalink?: string;
  permalink_url?: string;
  thumb?: string;
  artwork_url?: string;
  stream_url?: string;
  download_url?: string;
  downloadable?: string | number;
  user?: { username?: string; permalink?: string };
}

function mapHearthisTrack(t: HearthisApiTrack): (SearchResult & { streamUrl?: string }) | null {
  const userSlug = t.user?.permalink || '';
  const trackSlug = t.permalink || '';
  const trackPath = userSlug && trackSlug ? `${userSlug}/${trackSlug}` : '';
  if (!trackPath || !HEARTHIS_PATH_RE.test(trackPath) || !t.title) return null;
  const dur = Math.max(0, Math.round(Number(t.duration || 0)));
  const rawThumb = t.artwork_url || t.thumb || '';
  const safeThumb = rawThumb ? assertSafeHttpsUrl(rawThumb, ['.hearthis.at', '.hearthis.app'])?.toString() || '' : '';
  const safePageUrl = t.permalink_url
    ? assertSafeHttpsUrl(t.permalink_url, ['.hearthis.at', '.hearthis.app'])?.toString() || `https://hearthis.at/${trackPath}/`
    : `https://hearthis.at/${trackPath}/`;
  const [uPart, sPart] = trackPath.split('/');
  return {
    id: `hearthis:${trackPath}`,
    source: 'hearthis',
    sourceId: trackPath,
    title: sanitizeText(t.title, 180, 'Untitled Track'),
    artist: sanitizeText(t.user?.username || userSlug, 120, 'Hearthis Artist'),
    durationSec: dur,
    durationText: formatDuration(dur),
    thumbnail: safeThumb,
    url: safePageUrl,
    plays: Number(t.playback_count || 0),
    genre: sanitizeText(t.genre, 60),
    previewUrl: `/api/preview/hearthis/${encodeURIComponent(uPart)}/${encodeURIComponent(sPart)}`,
    directMp3Available: true,
    streamUrl: t.stream_url || undefined,
  };
}

async function fetchHearthisTrackByPath(trackPath: string): Promise<(SearchResult & { streamUrl?: string }) | null> {
  if (!HEARTHIS_PATH_RE.test(trackPath)) return null;
  try {
    const [uPart, sPart] = trackPath.split('/');
    const url = `${HEARTHIS_API_BASE}/${encodeURIComponent(uPart)}/${encodeURIComponent(sPart)}/`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { headers: HEARTHIS_HEADERS, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const text = await res.text();
    if (!text.trim()) return null;
    const data = JSON.parse(text) as HearthisApiTrack;
    return mapHearthisTrack(data);
  } catch {
    return null;
  }
}

async function searchHearthis(query: string, limit = 12): Promise<SearchResult[]> {
  try {
    const count = Math.max(1, Math.min(20, limit));
    const url = `${HEARTHIS_API_BASE}/search/?t=${encodeURIComponent(query)}&page=1&count=${count}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { headers: HEARTHIS_HEADERS, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as HearthisApiTrack[];
    if (!Array.isArray(data)) return [];
    const out: SearchResult[] = [];
    for (const row of data) {
      const mapped = mapHearthisTrack(row);
      if (!mapped) continue;
      const { streamUrl: _ignored, ...pub } = mapped;
      out.push(pub);
    }
    return out;
  } catch {
    return [];
  }
}

function parseCcmixterDuration(raw?: string): number {
  if (!raw || typeof raw !== 'string') return 0;
  const parts = raw.trim().split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

interface CcmixterApiItem {
  upload_id?: string | number;
  upload_name?: string;
  user_real_name?: string;
  user_name?: string;
  file_page_url?: string;
  upload_extra?: { usertags?: string; bpm?: number | string };
  files?: Array<{
    file_name?: string;
    download_url?: string;
    file_rawsize?: number;
    file_format_info?: { ps?: string; mime_type?: string };
  }>;
}

function mapCcmixterItem(item: CcmixterApiItem): (SearchResult & { mp3Url?: string }) | null {
  const idStr = String(item.upload_id || '').trim();
  if (!CCMIXTER_ID_RE.test(idStr) || !item.upload_name) return null;
  const mp3File = (item.files || []).find(
    (f) =>
      typeof f.download_url === 'string' &&
      (f.file_name?.toLowerCase().endsWith('.mp3') || f.file_format_info?.mime_type === 'audio/mpeg')
  );
  if (!mp3File?.download_url) return null;
  const safeMp3 = assertSafeHttpsUrl(mp3File.download_url, ['.ccmixter.org']);
  if (!safeMp3) return null;
  const dur = parseCcmixterDuration(mp3File.file_format_info?.ps);
  const firstTag = (item.upload_extra?.usertags || '').split(',')[0]?.trim() || '';
  return {
    id: `ccmixter:${idStr}`,
    source: 'ccmixter',
    sourceId: idStr,
    title: sanitizeText(decodeHtmlEntities(item.upload_name), 180, 'Untitled Track'),
    artist: sanitizeText(decodeHtmlEntities(item.user_real_name || item.user_name || 'ccMixter Artist'), 120, 'ccMixter Artist'),
    durationSec: dur,
    durationText: dur > 0 ? formatDuration(dur) : 'MP3',
    thumbnail: '',
    url: item.file_page_url
      ? assertSafeHttpsUrl(item.file_page_url, ['.ccmixter.org'])?.toString() || `https://ccmixter.org/files/${idStr}`
      : `https://ccmixter.org/files/${idStr}`,
    genre: sanitizeText(firstTag, 60),
    previewUrl: `/api/preview/ccmixter/${encodeURIComponent(idStr)}`,
    directMp3Available: true,
    mp3Url: safeMp3.toString(),
  };
}

async function fetchCcmixterTrackById(uploadId: string): Promise<(SearchResult & { mp3Url?: string }) | null> {
  if (!CCMIXTER_ID_RE.test(uploadId)) return null;
  try {
    const url = `${CCMIXTER_API_BASE}?ids=${encodeURIComponent(uploadId)}&format=json`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(url, { headers: CCMIXTER_HEADERS, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as CcmixterApiItem[];
    if (!Array.isArray(data) || data.length === 0) return null;
    return mapCcmixterItem(data[0]);
  } catch {
    return null;
  }
}

async function searchCcmixter(query: string, limit = 8): Promise<SearchResult[]> {
  try {
    const count = Math.max(1, Math.min(12, limit));
    // ccMixter's full dataview can trigger oversized HTTP headers / 502s on larger lists.
    // Query the compact `links` dataview first, then hydrate each upload ID in parallel.
    const url = `${CCMIXTER_API_BASE}?search=${encodeURIComponent(query)}&limit=${count}&format=json&dataview=links`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(url, { headers: CCMIXTER_HEADERS, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const links = (await res.json()) as Array<{ file_page_url?: string }>;
    if (!Array.isArray(links)) return [];

    const seen = new Set<string>();
    const ids: string[] = [];
    for (const row of links) {
      const m = typeof row.file_page_url === 'string' ? row.file_page_url.match(/\/(\d{1,12})\/?$/) : null;
      if (m && !seen.has(m[1])) {
        seen.add(m[1]);
        ids.push(m[1]);
      }
      if (ids.length >= count) break;
    }

    const hydrated = await Promise.all(ids.map((id) => fetchCcmixterTrackById(id)));
    const out: SearchResult[] = [];
    for (const mapped of hydrated) {
      if (!mapped) continue;
      const { mp3Url: _ignored, ...pub } = mapped;
      out.push(pub);
    }
    return out;
  } catch {
    return [];
  }
}

function isAllowedAudioContentType(ct: string | null): boolean {
  if (!ct) return true;
  const lower = ct.toLowerCase();
  if (
    lower.includes('text/html') ||
    lower.includes('text/plain') ||
    lower.includes('application/json') ||
    lower.includes('application/xml') ||
    lower.includes('text/xml')
  ) {
    return false;
  }
  return (
    lower.includes('audio/') ||
    lower.includes('application/octet-stream') ||
    lower.includes('binary/octet-stream') ||
    lower.includes('application/ogg') ||
    lower.includes('video/mp4') ||
    lower.includes('video/webm')
  );
}

interface ItunesEpisodeItem {
  collectionId?: number;
  trackId?: number;
  trackName?: string;
  collectionName?: string;
  trackTimeMillis?: number;
  artworkUrl600?: string;
  artworkUrl160?: string;
  episodeUrl?: string;
  trackViewUrl?: string;
  releaseDate?: string;
  description?: string;
  shortDescription?: string;
  genres?: Array<string | { name?: string }>;
}

function mapItunesEpisode(ep: ItunesEpisodeItem): (SearchResult & { audioUrl?: string }) | null {
  const collectionId = ep.collectionId ? String(ep.collectionId) : '';
  const trackId = ep.trackId ? String(ep.trackId) : '';
  const compositeId = `${collectionId}:${trackId}`;
  if (!PODCAST_ID_RE.test(compositeId) || !ep.episodeUrl || !ep.trackName) return null;
  const safeAudio = assertSafeHttpsUrl(ep.episodeUrl);
  if (!safeAudio) return null;
  const durationSec =
    typeof ep.trackTimeMillis === 'number' && ep.trackTimeMillis > 0
      ? Math.round(ep.trackTimeMillis / 1000)
      : 0;
  const rawThumb = ep.artworkUrl600 || ep.artworkUrl160 || '';
  const safeThumb = rawThumb ? assertSafeHttpsUrl(rawThumb, ['.mzstatic.com'])?.toString() || '' : '';
  const firstGenre = Array.isArray(ep.genres) && ep.genres.length > 0
    ? (typeof ep.genres[0] === 'string' ? ep.genres[0] : ep.genres[0]?.name || '')
    : '';
  const year = typeof ep.releaseDate === 'string' && /^\d{4}/.test(ep.releaseDate) ? ep.releaseDate.slice(0, 4) : '';
  const desc = sanitizeText(decodeHtmlEntities(ep.shortDescription || ep.description || ''), 240);
  return {
    id: `podcast:${compositeId}`,
    source: 'podcast',
    sourceId: compositeId,
    title: sanitizeText(decodeHtmlEntities(ep.trackName), 180, 'Untitled Episode'),
    artist: sanitizeText(decodeHtmlEntities(ep.collectionName || 'Podcast'), 120, 'Podcast'),
    durationSec,
    durationText: durationSec > 0 ? formatDuration(durationSec) : 'Audio',
    thumbnail: safeThumb,
    url: ep.trackViewUrl
      ? assertSafeHttpsUrl(ep.trackViewUrl, ['.apple.com'])?.toString() || 'https://podcasts.apple.com'
      : 'https://podcasts.apple.com',
    genre: sanitizeText(firstGenre, 60),
    year: year || undefined,
    description: desc || undefined,
    previewUrl: `/api/preview/podcast/${encodeURIComponent(compositeId)}`,
    directMp3Available: true,
    audioUrl: safeAudio.toString(),
  };
}

async function fetchPodcastEpisodeById(compositeId: string): Promise<(SearchResult & { audioUrl?: string }) | null> {
  if (!PODCAST_ID_RE.test(compositeId)) return null;
  const [collectionId, trackId] = compositeId.split(':');
  try {
    const url = `${ITUNES_API_BASE}/lookup?id=${encodeURIComponent(collectionId)}&entity=podcastEpisode&limit=200`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(url, { headers: PODCAST_HEADERS, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as { results?: ItunesEpisodeItem[] };
    const match = (data.results || []).find((x) => String(x.trackId || '') === trackId);
    return match ? mapItunesEpisode(match) : null;
  } catch {
    return null;
  }
}

async function searchPodcasts(query: string, limit = 10): Promise<SearchResult[]> {
  try {
    const count = Math.max(1, Math.min(15, limit));
    const url = `${ITUNES_API_BASE}/search?term=${encodeURIComponent(query)}&media=podcast&entity=podcastEpisode&limit=${count}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { headers: PODCAST_HEADERS, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: ItunesEpisodeItem[] };
    const out: SearchResult[] = [];
    for (const row of data.results || []) {
      const mapped = mapItunesEpisode(row);
      if (!mapped) continue;
      const { audioUrl: _ignored, ...pub } = mapped;
      out.push(pub);
    }
    return out;
  } catch {
    return [];
  }
}

interface LibriVoxBookItem {
  id?: string;
  title?: string;
  description?: string;
  totaltime?: string;
  num_sections?: string;
  url_librivox?: string;
  url_rss?: string;
  authors?: Array<{ first_name?: string; last_name?: string }>;
}

function parseHmsDuration(raw?: string): number {
  if (!raw) return 0;
  const parts = raw.trim().split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
  return 0;
}

async function resolveLibriVoxFirstMp3(bookId: string): Promise<{ url: string; durationSec: number } | null> {
  if (!LIBRIVOX_ID_RE.test(bookId)) return null;
  try {
    const rssUrl = `https://librivox.org/rss/${encodeURIComponent(bookId)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await safeFetchWithRedirects(rssUrl, { headers: LIBRIVOX_HEADERS, signal: controller.signal }, ['.librivox.org'], 3);
    clearTimeout(timer);
    if (!res.ok) return null;
    const xml = await res.text();
    const encMatch = xml.match(/<enclosure[^>]+url="([^"]+)"/i);
    if (!encMatch) return null;
    const safeUrl = assertSafeHttpsUrl(decodeHtmlEntities(encMatch[1]), ['.archive.org', '.librivox.org']);
    if (!safeUrl) return null;
    const durMatch = xml.match(/<itunes:duration>([^<]+)<\/itunes:duration>/i);
    return { url: safeUrl.toString(), durationSec: parseHmsDuration(durMatch?.[1]) };
  } catch {
    return null;
  }
}

async function searchLibriVox(query: string, limit = 6): Promise<SearchResult[]> {
  try {
    const count = Math.max(1, Math.min(12, limit));
    const url = `${LIBRIVOX_API_BASE}/?title=${encodeURIComponent(`^${query}`)}&format=json&limit=${count}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { headers: LIBRIVOX_HEADERS, signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as { books?: LibriVoxBookItem[] };
    const out: SearchResult[] = [];
    for (const book of data.books || []) {
      const id = String(book.id || '').trim();
      if (!LIBRIVOX_ID_RE.test(id) || !book.title) continue;
      const author = (book.authors || [])
        .map((a) => `${a.first_name || ''} ${a.last_name || ''}`.trim())
        .filter(Boolean)
        .join(', ');
      const dur = parseHmsDuration(book.totaltime);
      const sectionCount = Number(book.num_sections || 0);
      const desc = sanitizeText(decodeHtmlEntities(String(book.description || '').replace(/<[^>]+>/g, ' ')), 240);
      out.push({
        id: `librivox:${id}`,
        source: 'librivox',
        sourceId: id,
        title: sanitizeText(decodeHtmlEntities(book.title), 180, 'Untitled Audiobook'),
        artist: sanitizeText(decodeHtmlEntities(author || 'LibriVox'), 120, 'LibriVox'),
        durationSec: dur,
        durationText: dur > 0 ? formatDuration(dur) : 'MP3',
        thumbnail: '',
        url: book.url_librivox
          ? assertSafeHttpsUrl(book.url_librivox, ['.librivox.org'])?.toString() || `https://librivox.org/`
          : `https://librivox.org/`,
        genre: 'Audiobook',
        description: desc || undefined,
        fileCount: Number.isFinite(sectionCount) && sectionCount > 0 ? sectionCount : undefined,
        previewUrl: `/api/preview/librivox/${encodeURIComponent(id)}`,
        directMp3Available: true,
      });
    }
    return out;
  } catch {
    return [];
  }
}

function parseHumanViewCount(raw: string): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/,/g, '').trim();
  const compact = cleaned.match(/(\d+(?:\.\d+)?)\s*([KMB])/i);
  if (compact) {
    const num = Number(compact[1]);
    const unit = compact[2].toUpperCase();
    const mult = unit === 'B' ? 1_000_000_000 : unit === 'M' ? 1_000_000 : 1_000;
    return Number.isFinite(num) ? Math.round(num * mult) : 0;
  }
  const plain = cleaned.match(/(\d+)/);
  if (plain) {
    const num = Number(plain[1]);
    return Number.isFinite(num) ? num : 0;
  }
  return 0;
}

function parseDurationTextToSec(text: string): number {
  if (!text) return 0;
  const parts = text.split(':').map((p) => Number(p.trim()));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts.length === 1 ? parts[0] : 0;
}

interface YtContinuationEntry {
  search: Awaited<ReturnType<Innertube['search']>>;
  query: string;
  seenIds: Set<string>;
  createdAt: number;
}

const ytContinuationCache = new Map<string, YtContinuationEntry>();
const YT_CONT_TTL_MS = 10 * 60 * 1000;
const YT_CONT_MAX = 40;

function pruneYtContinuationCache(): void {
  const now = Date.now();
  for (const [k, v] of ytContinuationCache.entries()) {
    if (now - v.createdAt > YT_CONT_TTL_MS) ytContinuationCache.delete(k);
  }
  if (ytContinuationCache.size > YT_CONT_MAX) {
    const oldest = Array.from(ytContinuationCache.entries()).sort((a, b) => a[1].createdAt - b[1].createdAt);
    for (let i = 0; i < oldest.length - YT_CONT_MAX; i += 1) {
      ytContinuationCache.delete(oldest[i][0]);
    }
  }
}

function pickBestYtThumbnail(thumbs: Array<{ url?: string; width?: number }> | undefined, videoId: string): string {
  const fallback = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  if (!Array.isArray(thumbs) || thumbs.length === 0) return fallback;
  const sorted = [...thumbs]
    .filter((t) => typeof t?.url === 'string' && t.url.length > 0)
    .sort((a, b) => Number(b.width || 0) - Number(a.width || 0));
  for (const t of sorted) {
    const safe = assertSafeHttpsUrl(t.url!);
    if (safe) return safe.toString();
  }
  return fallback;
}

function mapInnertubeVideos(videos: unknown[], seenIds: Set<string>): SearchResult[] {
  const out: SearchResult[] = [];
  const directReady = Boolean(ytDlpAvailable || (process.env.YOUTUBE_COOKIE && process.env.YOUTUBE_COOKIE.trim()));
  for (const raw of videos) {
    const v = raw as {
      video_id?: string;
      id?: string;
      title?: { toString(): string };
      author?: { name?: string };
      duration?: { text?: string; seconds?: number };
      length_text?: { toString(): string };
      view_count?: { toString(): string };
      short_view_count?: { toString(): string };
      published?: { toString(): string };
      description_snippet?: { toString(): string };
      snippets?: Array<{ text?: { toString(): string } }>;
      thumbnails?: Array<{ url?: string; width?: number }>;
      is_live?: boolean;
    };
    const videoId = String(v.video_id || v.id || '').trim();
    if (!videoId || !YT_ID_RE.test(videoId) || seenIds.has(videoId)) continue;
    seenIds.add(videoId);

    const isLive = Boolean(v.is_live);
    const durTextRaw = String(v.duration?.text || v.length_text?.toString() || '').trim();
    const durationSec = Number(v.duration?.seconds || 0) || parseDurationTextToSec(durTextRaw);
    const durationText = isLive ? 'LIVE' : sanitizeText(durTextRaw, 16, durationSec > 0 ? formatDuration(durationSec) : '');
    const viewStr = String(v.short_view_count?.toString() || v.view_count?.toString() || '').trim();
    const exactViewStr = String(v.view_count?.toString() || viewStr).trim();
    const plays = parseHumanViewCount(exactViewStr);
    const descRaw =
      v.description_snippet?.toString() ||
      (Array.isArray(v.snippets) && v.snippets[0]?.text ? v.snippets[0].text.toString() : '');

    out.push({
      id: `youtube:${videoId}`,
      source: 'youtube',
      sourceId: videoId,
      title: sanitizeText(v.title?.toString(), 200, 'YouTube Video'),
      artist: sanitizeText(v.author?.name, 120, 'YouTube Channel'),
      durationSec,
      durationText,
      thumbnail: pickBestYtThumbnail(v.thumbnails, videoId),
      url: `https://www.youtube.com/watch?v=${videoId}`,
      plays,
      viewsText: sanitizeText(viewStr, 40),
      ago: sanitizeText(v.published?.toString(), 40),
      description: sanitizeText(descRaw, 220),
      isLive,
      directMp3Available: !isLive && directReady,
    });
  }
  return out;
}

async function searchYouTube(
  query: string,
  opts?: { pages?: number; continuationToken?: string }
): Promise<{ results: SearchResult[]; hasMore: boolean; nextToken?: string }> {
  pruneYtContinuationCache();

  // Continuation page
  if (opts?.continuationToken && UUID_RE.test(opts.continuationToken)) {
    const entry = ytContinuationCache.get(opts.continuationToken);
    if (!entry || entry.query.toLowerCase() !== query.trim().toLowerCase()) {
      return { results: [], hasMore: false };
    }
    try {
      const nextSearch = await entry.search.getContinuation();
      const results = mapInnertubeVideos(nextSearch.videos || [], entry.seenIds);
      const hasMore = Boolean(nextSearch.has_continuation);
      if (hasMore) {
        entry.search = nextSearch;
        entry.createdAt = Date.now();
        return { results, hasMore: true, nextToken: opts.continuationToken };
      }
      ytContinuationCache.delete(opts.continuationToken);
      return { results, hasMore: false };
    } catch {
      ytContinuationCache.delete(opts.continuationToken);
      return { results: [], hasMore: false };
    }
  }

  // Initial search via youtubei.js
  try {
    const yt = await getInnertube();
    const seenIds = new Set<string>();
    let current = await yt.search(query, { type: 'video' });
    const collected = mapInnertubeVideos(current.videos || [], seenIds);

    const targetPages = Math.min(3, Math.max(1, opts?.pages ?? 1));
    for (let p = 1; p < targetPages && current.has_continuation; p += 1) {
      try {
        current = await current.getContinuation();
        collected.push(...mapInnertubeVideos(current.videos || [], seenIds));
      } catch {
        break;
      }
    }

    let nextToken: string | undefined;
    const hasMore = Boolean(current.has_continuation);
    if (hasMore) {
      nextToken = crypto.randomUUID();
      ytContinuationCache.set(nextToken, {
        search: current,
        query: query.trim(),
        seenIds,
        createdAt: Date.now(),
      });
      pruneYtContinuationCache();
    }

    if (collected.length > 0) {
      return { results: collected, hasMore, nextToken };
    }
  } catch {
    // Fallback to yt-search below
  }

  try {
    const res = await yts(query);
    const results = (res.videos || [])
      .filter((v) => v.videoId && YT_ID_RE.test(v.videoId))
      .slice(0, 20)
      .map((v) => ({
        id: `youtube:${v.videoId}`,
        source: 'youtube' as const,
        sourceId: v.videoId,
        title: sanitizeText(v.title, 200, 'YouTube Video'),
        artist: sanitizeText(v.author?.name, 120, 'YouTube Channel'),
        durationSec: Number(v.seconds || 0),
        durationText: sanitizeText(v.timestamp, 16, formatDuration(Number(v.seconds || 0))),
        thumbnail: assertSafeHttpsUrl(v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`)?.toString() || '',
        url: `https://www.youtube.com/watch?v=${v.videoId}`,
        plays: Number(v.views || 0),
        ago: sanitizeText(v.ago, 40),
        description: sanitizeText((v as { description?: string }).description, 220),
        directMp3Available: Boolean(ytDlpAvailable || (process.env.YOUTUBE_COOKIE && process.env.YOUTUBE_COOKIE.trim())),
      }));
    return { results, hasMore: false };
  } catch {
    return { results: [], hasMore: false };
  }
}

async function fetchYouTubeInfo(videoId: string) {
  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  let title = '';
  let author = '';
  let thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  let durationSec = 0;
  let durationText = '0:00';
  let views = 0;
  let ago = '';
  let isLive = false;

  try {
    const yt = await getInnertube();
    const info = await yt.getBasicInfo(videoId);
    const bi = info.basic_info;
    if (bi) {
      title = sanitizeText(bi.title, 200);
      author = sanitizeText(bi.author, 120);
      thumbnail = pickBestYtThumbnail(bi.thumbnail as Array<{ url?: string; width?: number }> | undefined, videoId);
      durationSec = Number(bi.duration || 0);
      isLive = Boolean(bi.is_live);
      durationText = isLive ? 'LIVE' : formatDuration(durationSec);
      views = Number(bi.view_count || 0);
    }
  } catch {
    // Fall back to yt-search / oEmbed below
  }

  if (!title) {
    try {
      const v = await yts({ videoId });
      if (v) {
        title = sanitizeText(v.title, 200);
        author = sanitizeText(v.author?.name, 120);
        thumbnail = assertSafeHttpsUrl(v.thumbnail || thumbnail)?.toString() || thumbnail;
        durationSec = Number(v.seconds || 0);
        durationText = sanitizeText(v.timestamp, 16, formatDuration(durationSec));
        views = Number(v.views || 0);
        ago = sanitizeText(v.ago, 40);
      }
    } catch {
      // Fall back to oEmbed below
    }
  }

  if (!title) {
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`
      );
      if (oembedRes.ok) {
        const oe = (await oembedRes.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
        title = sanitizeText(oe.title, 200, title);
        author = sanitizeText(oe.author_name, 120, author);
        if (oe.thumbnail_url) {
          thumbnail = assertSafeHttpsUrl(oe.thumbnail_url)?.toString() || thumbnail;
        }
      }
    } catch {
      // ignore
    }
  }

  const youtubeCookieConfigured = Boolean(process.env.YOUTUBE_COOKIE && process.env.YOUTUBE_COOKIE.trim());
  const directExtractionNote = isLive
    ? 'This link is an active live stream, so it cannot be saved as a finished MP3 file. Try matching recorded tracks below.'
    : ytDlpAvailable
      ? 'yt-dlp is installed on this server and will be used for direct MP3 extraction.'
      : youtubeCookieConfigured
        ? 'Server session configured. You can attempt direct MP3 extraction.'
        : 'Direct extraction uses ytdl-core and youtubei.js here (some videos may require yt-dlp on your own server). You can also pick a matching MP3 stream below.';
  return {
    videoId,
    title: title || `YouTube Video (${videoId})`,
    author: author || 'YouTube Channel',
    durationSec,
    durationText,
    views,
    ago,
    isLive,
    thumbnail,
    url: canonicalUrl,
    youtubeCookieConfigured,
    ytDlpAvailable,
    directExtractionNote,
  };
}

async function downloadToFileWithProgress(
  targetUrl: string,
  destPath: string,
  allowedSuffixes: string[] | undefined,
  onProgress?: (pct: number) => void,
  extraHeaders?: Record<string, string>,
  requireAudioType = false
): Promise<void> {
  const safe = assertSafeHttpsUrl(targetUrl, allowedSuffixes);
  if (!safe) {
    throw new Error('Blocked unsafe or unsupported download host.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const res = await safeFetchWithRedirects(
      safe.toString(),
      {
        headers: extraHeaders,
        signal: controller.signal,
      },
      allowedSuffixes,
      5
    );
    if (!res.ok || !res.body) {
      throw new Error(`Upstream audio returned HTTP ${res.status}.`);
    }
    if (requireAudioType && !isAllowedAudioContentType(res.headers.get('content-type'))) {
      throw new Error('Remote URL did not return an audio file.');
    }
    const total = Number(res.headers.get('content-length') || 0);
    const outStream = fs.createWriteStream(destPath);
    const nodeReadable = Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream);
    let received = 0;
    const maxBytes = 150 * 1024 * 1024;
    nodeReadable.on('data', (chunk: Buffer) => {
      received += chunk.length;
      if (received > maxBytes) {
        nodeReadable.destroy(new Error('Audio file exceeds 150 MB limit.'));
        return;
      }
      if (onProgress && total > 0) {
        onProgress(Math.min(100, Math.round((received / total) * 100)));
      }
    });
    await pipeline(nodeReadable, outStream);
  } finally {
    clearTimeout(timer);
  }
}

async function finalizeJobToLibrary(params: {
  jobId: string;
  inputPath: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  year: string;
  source: AudioSource;
  sourceId: string;
  sourceUrl: string;
  thumbnail: string;
  bitrate: BitrateOption;
  sampleRate: SampleRateOption;
  startSec?: number;
  endSec?: number;
  expectedDurationSec?: number;
}): Promise<LibraryTrack> {
  const trackId = crypto.randomUUID();
  const filename = `${trackId}.mp3`;
  const outputPath = safeResolveIn(LIBRARY_DIR, filename);
  if (!outputPath) {
    throw new Error('Could not resolve safe library output path.');
  }

  const albumName = params.album || 'SoundFetch Library';
  let coverTempPath: string | undefined;

  let resolvedBitrate: NumericBitrate = params.bitrate === 'auto' ? 192 : params.bitrate;

  try {
    if (params.thumbnail) {
      const img = await fetchImageBufferSafe(params.thumbnail);
      if (img) {
        const ext = img.mime === 'image/png' ? 'png' : img.mime === 'image/webp' ? 'webp' : 'jpg';
        const resolvedCover = safeResolveIn(TMP_DIR, `cover-${params.jobId}.${ext}`);
        if (resolvedCover) {
          await fsp.writeFile(resolvedCover, img.buf);
          coverTempPath = resolvedCover;
        }
      }
    }

    const needsProbe =
      ffmpegAvailable && (params.bitrate === 'auto' || (params.startSec !== undefined && params.startSec > 0));
    const inputInfo = needsProbe ? await probeAudioStreams(params.inputPath) : undefined;

    if (params.startSec !== undefined && params.startSec > 0 && inputInfo) {
      if (inputInfo.durationSec > 0 && params.startSec >= inputInfo.durationSec) {
        throw new Error(
          `Trim start time (${formatDuration(params.startSec)}) is beyond the end of this audio (${formatDuration(inputInfo.durationSec)}).`
        );
      }
    }

    if (params.bitrate === 'auto' && inputInfo) {
      resolvedBitrate = chooseAutoBitrate(inputInfo.audioCodec, inputInfo.audioBitrateKbps);
    }

    updateJob(params.jobId, {
      status: 'converting',
      progress: 48,
      message:
        params.bitrate === 'auto'
          ? `Encoding MP3 at Auto (${resolvedBitrate} kbps) with ID3v2.3 tags...`
          : `Encoding MP3 at ${resolvedBitrate} kbps with ID3v2.3 tags...`,
    });

    if (ffmpegAvailable) {
      await transcodeToMp3({
        inputPath: params.inputPath,
        outputPath,
        bitrate: resolvedBitrate,
        sampleRate: params.sampleRate,
        startSec: params.startSec,
        endSec: params.endSec,
        expectedDurationSec: params.expectedDurationSec,
        coverImagePath: coverTempPath,
        metadata: {
          title: params.title,
          artist: params.artist,
          album: albumName,
          genre: params.genre || '',
          year: params.year || '',
        },
        onProgress: (pct) => {
          updateJob(params.jobId, {
            progress: 48 + Math.round(pct * 0.42),
            message:
              params.bitrate === 'auto'
                ? `Encoding MP3 at Auto (${resolvedBitrate} kbps) — ${pct}%`
                : `Encoding MP3 (${pct}%)...`,
          });
        },
      });
    } else {
      // Never disguise WebM/M4A/HTML as .mp3 when ffmpeg is unavailable
      if (!(await hasMp3MagicBytes(params.inputPath))) {
        throw new Error('FFmpeg is required on the server to convert this audio stream into a valid MP3 file.');
      }
      await fsp.copyFile(params.inputPath, outputPath);
      await writeId3Tags(outputPath, {
        title: params.title,
        artist: params.artist,
        album: albumName,
        genre: params.genre,
        year: params.year,
        thumbnailUrl: params.thumbnail,
      });
    }

    updateJob(params.jobId, {
      status: 'tagging',
      progress: 94,
      message: 'Verifying MP3 file compatibility...',
    });

    const stat = await fsp.stat(outputPath);
    if (stat.size < 1024) {
      await safeUnlink(outputPath);
      throw new Error('Converted MP3 file is empty or corrupted.');
    }
    if (ffmpegAvailable && !(await isValidMp3File(outputPath))) {
      await safeUnlink(outputPath);
      throw new Error('Converted file failed MP3 format validation.');
    }
  } finally {
    await safeUnlink(coverTempPath);
  }

  const stat = await fsp.stat(outputPath);
  const measuredDuration = (await probeDurationSec(outputPath)) || params.expectedDurationSec || 0;

  const entry: RawLibraryEntry = {
    id: trackId,
    filename,
    title: params.title,
    artist: params.artist,
    album: params.album || 'SoundFetch Library',
    genre: params.genre || '',
    year: params.year || '',
    source: params.source,
    sourceId: params.sourceId,
    sourceUrl: params.sourceUrl,
    durationSec: measuredDuration,
    bitrate: resolvedBitrate,
    sampleRate: params.sampleRate,
    sizeBytes: stat.size,
    thumbnail: params.thumbnail,
    createdAt: new Date().toISOString(),
  };

  let quotaExceeded = false;
  await withLibraryLock(async () => {
    const current = await readLibraryDb();
    const usedBytes = current.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0);
    if (usedBytes + stat.size > MAX_LIBRARY_BYTES) {
      quotaExceeded = true;
      return;
    }
    current.unshift(entry);
    await writeLibraryDb(current);
  });

  if (quotaExceeded) {
    await safeUnlink(outputPath);
    throw new Error('MP3 Library storage limit reached (2.00 GB max). Delete tracks in the MP3 Library to free up space.');
  }

  const pub = toPublicTrack(entry);
  updateJob(params.jobId, {
    status: 'completed',
    progress: 100,
    message: 'Saved to MP3 Library',
    trackId: pub.id,
    track: pub,
  });
  return pub;
}

async function runFetchJob(job: ConversionJob, meta: {
  album: string;
  genre: string;
  year: string;
  expectedDurationSec?: number;
  archiveFile?: string;
  nozikaIndex?: number;
}): Promise<void> {
  const tempInput = safeResolveIn(TMP_DIR, `${job.id}.input`);
  if (!tempInput) {
    updateJob(job.id, { status: 'failed', error: 'Invalid temporary file path.' });
    return;
  }

  try {
    const sourceLabelName =
      job.source === 'audius'
        ? 'Audius'
        : job.source === 'archive'
          ? 'Internet Archive'
          : job.source === 'nozika'
            ? 'Nozika'
            : job.source === 'hearthis'
              ? 'Hearthis.at'
              : job.source === 'ccmixter'
                ? 'ccMixter'
                : job.source === 'podcast'
                  ? 'Podcasts'
                  : job.source === 'librivox'
                    ? 'LibriVox'
                    : 'YouTube';
    updateJob(job.id, {
      status: 'fetching',
      progress: 10,
      message: `Connecting to ${sourceLabelName}...`,
    });

    if (job.source === 'audius') {
      if (!AUDIUS_ID_RE.test(job.sourceId)) throw new Error('Invalid Audius track identifier.');
      const streamUrl = `${AUDIUS_API_BASE}/tracks/${encodeURIComponent(job.sourceId)}/stream?app_name=${AUDIUS_APP_NAME}`;
      await downloadToFileWithProgress(
        streamUrl,
        tempInput,
        undefined,
        (pct) => {
          updateJob(job.id, {
            progress: 10 + Math.round(pct * 0.35),
            message: `Downloading audio stream (${pct}%)...`,
          });
        },
        undefined,
        true
      );
    } else if (job.source === 'archive') {
      const resolved = await resolveArchiveMp3(job.sourceId, meta.archiveFile);
      if (!resolved) {
        throw new Error('Requested MP3 file was not found inside this Internet Archive item.');
      }
      meta.expectedDurationSec = meta.expectedDurationSec || resolved.durationSec;
      await downloadToFileWithProgress(
        resolved.url,
        tempInput,
        ['.archive.org'],
        (pct) => {
          updateJob(job.id, {
            progress: 10 + Math.round(pct * 0.35),
            message: `Downloading MP3 from Archive.org (${pct}%)...`,
          });
        },
        undefined,
        true
      );
    } else if (job.source === 'nozika') {
      const detail = await resolveNozikaDetail(job.sourceId);
      if (!detail || detail.tracks.length === 0) {
        throw new Error('Could not resolve MP3 playlist from Nozika.co.');
      }
      const idx =
        typeof meta.nozikaIndex === 'number' && meta.nozikaIndex >= 0 && meta.nozikaIndex < detail.tracks.length
          ? meta.nozikaIndex
          : 0;
      const track = detail.tracks[idx];
      if (!meta.genre && track.genre) meta.genre = track.genre;
      await downloadToFileWithProgress(
        track.downloadUrl,
        tempInput,
        ['.nozika.co'],
        (pct) => {
          updateJob(job.id, {
            progress: 10 + Math.round(pct * 0.35),
            message: `Downloading MP3 from Nozika (${pct}%)...`,
          });
        },
        NOZIKA_HEADERS,
        true
      );
    } else if (job.source === 'hearthis') {
      const track = await fetchHearthisTrackByPath(job.sourceId);
      if (!track?.streamUrl) {
        throw new Error('Could not resolve stream URL from Hearthis.at.');
      }
      meta.expectedDurationSec = meta.expectedDurationSec || track.durationSec;
      await downloadToFileWithProgress(
        track.streamUrl,
        tempInput,
        ['.hearthis.at', '.hearthis.app'],
        (pct) => {
          updateJob(job.id, {
            progress: 10 + Math.round(pct * 0.35),
            message: `Downloading audio from Hearthis.at (${pct}%)...`,
          });
        },
        HEARTHIS_HEADERS,
        true
      );
    } else if (job.source === 'ccmixter') {
      const track = await fetchCcmixterTrackById(job.sourceId);
      if (!track?.mp3Url) {
        throw new Error('Could not resolve MP3 URL from ccMixter.');
      }
      meta.expectedDurationSec = meta.expectedDurationSec || track.durationSec;
      await downloadToFileWithProgress(
        track.mp3Url,
        tempInput,
        ['.ccmixter.org'],
        (pct) => {
          updateJob(job.id, {
            progress: 10 + Math.round(pct * 0.35),
            message: `Downloading MP3 from ccMixter (${pct}%)...`,
          });
        },
        CCMIXTER_HEADERS,
        true
      );
    } else if (job.source === 'podcast') {
      const ep = await fetchPodcastEpisodeById(job.sourceId);
      if (!ep?.audioUrl) {
        throw new Error('Could not resolve episode audio URL.');
      }
      meta.expectedDurationSec = meta.expectedDurationSec || ep.durationSec;
      await downloadToFileWithProgress(
        ep.audioUrl,
        tempInput,
        undefined,
        (pct) => {
          updateJob(job.id, {
            progress: 10 + Math.round(pct * 0.35),
            message: `Downloading podcast episode (${pct}%)...`,
          });
        },
        PODCAST_HEADERS,
        true
      );
    } else if (job.source === 'librivox') {
      const resolved = await resolveLibriVoxFirstMp3(job.sourceId);
      if (!resolved) {
        throw new Error('Could not resolve MP3 from LibriVox feed.');
      }
      meta.expectedDurationSec = meta.expectedDurationSec || resolved.durationSec;
      await downloadToFileWithProgress(
        resolved.url,
        tempInput,
        ['.archive.org', '.librivox.org'],
        (pct) => {
          updateJob(job.id, {
            progress: 10 + Math.round(pct * 0.35),
            message: `Downloading audiobook from LibriVox (${pct}%)...`,
          });
        },
        LIBRIVOX_HEADERS,
        true
      );
    } else if (job.source === 'youtube') {
      if (!YT_ID_RE.test(job.sourceId)) throw new Error('Invalid YouTube video ID.');
      const errors: string[] = [];
      let downloaded = false;

      // Engine 1: yt-dlp (primary when installed, preinstalled in Coolify Docker image)
      if (ytDlpAvailable && !downloaded) {
        try {
          updateJob(job.id, { progress: 14, message: 'Fetching audio stream with yt-dlp...' });
          await downloadYouTubeWithYtDlp(job.sourceId, tempInput, (pct) => {
            updateJob(job.id, {
              progress: 14 + Math.round(pct * 0.3),
              message: `Downloading audio via yt-dlp (${pct}%)...`,
            });
          });
          updateJob(job.id, { progress: 44, message: 'Downloaded audio stream with yt-dlp.' });
          downloaded = true;
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'yt-dlp failed';
          errors.push(`yt-dlp: ${msg}`);
          if (/live stream|live event/i.test(msg)) throw e;
          await safeUnlink(tempInput);
        }
      }

      // Engine 2: @distube/ytdl-core (pure Node.js)
      if (!downloaded) {
        try {
          const ytdl = new Ytdl();
          const cookie = process.env.YOUTUBE_COOKIE?.trim();
          if (cookie) {
            try {
              ytdl.setCookie(cookie);
            } catch {
              // Proceed without cookie if malformed
            }
          }
          updateJob(job.id, { progress: 18, message: 'Resolving YouTube audio (ytdl-core)...' });
          const info = await ytdl.getInfo(job.sourceId);
          const audioFormats = (info.formats || []).filter((f) => f.hasAudio && !f.hasVideo);
          if (audioFormats.length === 0) {
            throw new Error('No audio-only stream was returned for this video.');
          }
          const stream = ytdl.download(info, {
            quality: 'highestaudio',
            filter: { hasAudio: true, hasVideo: false },
          });
          const out = fs.createWriteStream(tempInput);
          const ytdlTimer = setTimeout(() => {
            if (typeof (stream as { destroy?: (e?: Error) => void }).destroy === 'function') {
              (stream as { destroy: (e?: Error) => void }).destroy(new Error('ytdl-core download timed out.'));
            }
            out.destroy();
          }, 90000);
          try {
            await pipeline(stream as unknown as NodeJS.ReadableStream, out);
          } finally {
            clearTimeout(ytdlTimer);
          }
          const stat = await fsp.stat(tempInput).catch(() => null);
          if (!stat || stat.size === 0) {
            throw new Error('ytdl-core wrote an empty audio stream.');
          }
          updateJob(job.id, { progress: 44, message: 'Downloaded YouTube audio stream (ytdl-core).' });
          downloaded = true;
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'ytdl-core failed';
          errors.push(`ytdl-core: ${msg}`);
          if (/live stream|live event/i.test(msg)) throw e;
          await safeUnlink(tempInput);
        }
      }

      // Engine 3: youtubei.js (Innertube IOS client, direct audio/mp4 stream)
      if (!downloaded) {
        try {
          updateJob(job.id, { progress: 22, message: 'Trying backup engine (youtubei.js)...' });
          await downloadYouTubeWithYoutubei(job.sourceId, tempInput, (pct) => {
            updateJob(job.id, {
              progress: 22 + Math.round(pct * 0.22),
              message: `Downloading audio via youtubei.js (${pct}%)...`,
            });
          });
          updateJob(job.id, { progress: 44, message: 'Downloaded YouTube audio stream (youtubei.js).' });
          downloaded = true;
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'youtubei.js failed';
          errors.push(`youtubei.js: ${msg}`);
          await safeUnlink(tempInput);
        }
      }

      if (!downloaded) {
        throw new Error(errors.join(' | ') || 'All YouTube download engines failed for this video.');
      }
    } else {
      throw new Error('Unsupported source.');
    }

    await finalizeJobToLibrary({
      jobId: job.id,
      inputPath: tempInput,
      title: job.title,
      artist: job.artist,
      album: meta.album,
      genre: meta.genre,
      year: meta.year,
      source: job.source,
      sourceId: job.sourceId,
      sourceUrl: job.sourceUrl,
      thumbnail: job.thumbnail,
      bitrate: job.bitrate,
      sampleRate: job.sampleRate,
      startSec: job.startSec,
      endSec: job.endSec,
      expectedDurationSec: meta.expectedDurationSec,
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Unexpected fetch error.';
    const isBotBlocked = /not a bot|sign in to confirm|confirm you.?re not/i.test(rawMsg);
    const isLiveStream = /live stream|live event/i.test(rawMsg);
    const cleanQuery = `${job.title} ${job.artist !== 'YouTube Channel' ? job.artist : ''}`.trim();
    updateJob(job.id, {
      status: 'failed',
      progress: 0,
      message: isLiveStream
        ? 'Live stream cannot be converted to MP3'
        : isBotBlocked
          ? 'YouTube blocked direct server download'
          : 'Fetch failed',
      error: isLiveStream
        ? 'This YouTube link is a live stream, not a finished video, so it cannot be fetched as an MP3 file.'
        : isBotBlocked
          ? 'YouTube requested bot verification ("Sign in to confirm you\'re not a bot") for this server IP. Some videos succeed while others are blocked. Try a matching MP3 from Audius, Hearthis, ccMixter, Archive.org, Nozika, or Podcasts, or convert a local file.'
          : rawMsg,
      suggestedQuery: job.source === 'youtube' ? cleanQuery : undefined,
    });
  } finally {
    await safeUnlink(tempInput);
  }
}

async function proxyAudioStream(
  req: Request,
  res: Response,
  upstreamUrl: string,
  allowedSuffixes?: string[],
  extraHeaders?: Record<string, string>,
  requireAudioType = false
): Promise<void> {
  const safe = assertSafeHttpsUrl(upstreamUrl, allowedSuffixes);
  if (!safe) {
    res.status(400).json({ error: 'Invalid upstream audio URL.' });
    return;
  }
  const headers: Record<string, string> = { ...(extraHeaders || {}) };
  if (typeof req.headers.range === 'string') {
    headers['Range'] = req.headers.range;
  }
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  try {
    const upstream = await safeFetchWithRedirects(
      safe.toString(),
      { headers, signal: controller.signal },
      allowedSuffixes,
      5
    );
    if (!upstream.ok && upstream.status !== 206) {
      res.status(upstream.status).json({ error: 'Audio stream unavailable.' });
      return;
    }
    const contentType = upstream.headers.get('content-type');
    if (requireAudioType && !isAllowedAudioContentType(contentType)) {
      res.status(502).json({ error: 'Upstream URL did not return an audio stream.' });
      return;
    }
    const lowerCt = (contentType || '').toLowerCase();
    const normalizedCt =
      !contentType || lowerCt.includes('octet-stream') ? 'audio/mpeg' : contentType;
    res.status(upstream.status);
    res.setHeader('Content-Type', normalizedCt);
    const acceptRanges = upstream.headers.get('accept-ranges') || 'bytes';
    res.setHeader('Accept-Ranges', acceptRanges);
    const len = upstream.headers.get('content-length');
    if (len) res.setHeader('Content-Length', len);
    const range = upstream.headers.get('content-range');
    if (range) res.setHeader('Content-Range', range);

    if (!upstream.body) {
      res.end();
      return;
    }
    const readable = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
    readable.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.destroy();
    });
    readable.pipe(res);
  } catch {
    if (!res.headersSent) {
      res.status(502).json({ error: 'Failed to proxy audio stream.' });
    }
  }
}

const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, TMP_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_UPLOAD_EXTS.has(ext) ? ext : '.bin';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage: uploadStorage,
  limits: { fileSize: 150 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
      cb(new Error('Unsupported file type. Upload MP3, WAV, M4A, FLAC, OGG, AAC, OPUS, MP4, WebM, MOV, MKV, or AVI.'));
      return;
    }
    cb(null, true);
  },
});

async function startServer(): Promise<void> {
  await ensureDirs();
  const ff = await resolveFfmpeg();
  ffmpegAvailable = ff.available;
  ffmpegBin = ff.ffmpeg;
  ffprobeBin = ff.ffprobe;
  ffmpegSource = ff.source;
  ytDlpAvailable = await detectYtDlp();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers for API responses
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      ffmpeg: ffmpegAvailable,
      ffmpegSource,
      ytDlp: ytDlpAvailable,
      youtubeEngines: {
        ytDlp: ytDlpAvailable,
        ytdlCore: true,
        youtubeiJs: true,
      },
      youtubeCookieConfigured: Boolean(process.env.YOUTUBE_COOKIE && process.env.YOUTUBE_COOKIE.trim()),
    });
  });

  app.get('/api/info', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const videoId = parseYouTubeVideoId(rawUrl);
    if (!videoId) {
      res.status(400).json({ error: 'Please paste a valid YouTube link (youtube.com, youtu.be, or music.youtube.com).' });
      return;
    }
    try {
      const info = await fetchYouTubeInfo(videoId);
      res.json(info);
    } catch {
      res.status(502).json({ error: 'Unable to fetch video metadata right now.' });
    }
  });

  app.get('/api/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const sourceFilter = typeof req.query.source === 'string' ? req.query.source : 'all';
    const archivePage = Number(req.query.archivePage || 1);
    const archiveRows = Number(req.query.archiveRows || 20);
    const ytToken = typeof req.query.ytToken === 'string' ? req.query.ytToken.trim() : '';
    if (!q) {
      res.status(400).json({ error: 'Enter a song name, artist, keyword, or YouTube URL.' });
      return;
    }
    if (q.length > 240) {
      res.status(400).json({ error: 'Search query is too long.' });
      return;
    }

    const ytId = parseYouTubeVideoId(q);
    if (ytId) {
      const info = await fetchYouTubeInfo(ytId);
      const matchQuery = `${info.title}`.replace(/\s*[\[(].*?[\])]\s*/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
      const [audius, archiveData, nozika, hearthis, ccmixter, podcasts, librivox] = await Promise.all([
        matchQuery ? searchAudius(matchQuery) : Promise.resolve([]),
        matchQuery ? searchArchive(matchQuery, { page: 1, rows: 15, enrich: true }) : Promise.resolve({ results: [], totalFound: 0, page: 1, rows: 15 }),
        matchQuery ? searchNozika(matchQuery, { enrich: false, limit: 6 }) : Promise.resolve([]),
        matchQuery ? searchHearthis(matchQuery, 6) : Promise.resolve([]),
        matchQuery ? searchCcmixter(matchQuery, 5) : Promise.resolve([]),
        matchQuery ? searchPodcasts(matchQuery, 5) : Promise.resolve([]),
        matchQuery ? searchLibriVox(matchQuery, 3) : Promise.resolve([]),
      ]);
      res.json({
        type: 'youtube_url',
        query: q,
        youtubeInfo: info,
        results: [...audius, ...archiveData.results, ...nozika, ...hearthis, ...ccmixter, ...podcasts, ...librivox],
        archiveTotalFound: archiveData.totalFound,
        archivePage: archiveData.page,
        archiveRows: archiveData.rows,
      });
      return;
    }

    const hearthisPath = parseHearthisUrl(q);
    if (hearthisPath) {
      const track = await fetchHearthisTrackByPath(hearthisPath);
      const results: SearchResult[] = [];
      if (track) {
        const { streamUrl: _ignored, ...pub } = track;
        results.push(pub);
      }
      res.json({
        type: 'hearthis_url',
        query: q,
        results,
        archiveTotalFound: 0,
        archivePage: 1,
        archiveRows,
      });
      return;
    }

    const nozikaTarget = parseNozikaUrl(q);
    if (nozikaTarget) {
      if (nozikaTarget.kind === 'song_search') {
        const nozikaResults = await searchNozika(nozikaTarget.query, { enrich: true, limit: 20 });
        res.json({
          type: 'text_search',
          query: q,
          results: nozikaResults,
          archiveTotalFound: 0,
          archivePage: 1,
          archiveRows: archiveRows,
        });
        return;
      }
      const detail =
        nozikaTarget.kind === 'playlist'
          ? await fetchNozikaPlaylistById(nozikaTarget.playlistId)
          : await fetchNozikaAlbumDetail(nozikaTarget.slug);
      const results: SearchResult[] = detail
        ? detail.tracks.map((tr) => ({
            id: `nozika:${detail.playlistId}:${tr.index}`,
            source: 'nozika',
            sourceId: detail.playlistId,
            title: tr.title,
            artist: tr.artist,
            durationSec: 0,
            durationText: 'MP3',
            thumbnail: detail.thumbnail,
            url: detail.url,
            genre: tr.genre || detail.genre,
            description: detail.description || undefined,
            nozikaPlaylistId: detail.playlistId,
            nozikaIndex: tr.index,
            fileCount: detail.tracks.length,
            previewUrl: tr.previewUrl,
            directMp3Available: true,
          }))
        : [];
      res.json({
        type: 'nozika_url',
        query: q,
        results,
        archiveTotalFound: 0,
        archivePage: 1,
        archiveRows: archiveRows,
      });
      return;
    }

    const wantAudius = sourceFilter === 'all' || sourceFilter === 'audius';
    const wantArchive = sourceFilter === 'all' || sourceFilter === 'archive';
    const wantNozika = sourceFilter === 'all' || sourceFilter === 'nozika';
    const wantHearthis = sourceFilter === 'all' || sourceFilter === 'hearthis';
    const wantCcmixter = sourceFilter === 'all' || sourceFilter === 'ccmixter';
    const wantPodcasts = sourceFilter === 'all' || sourceFilter === 'podcast';
    const wantLibriVox = sourceFilter === 'all' || sourceFilter === 'librivox';
    const wantYouTube = sourceFilter === 'all' || sourceFilter === 'youtube';

    const [audius, archiveData, nozika, hearthis, ccmixter, podcasts, librivox, youtubeData] = await Promise.all([
      wantAudius ? searchAudius(q) : Promise.resolve([]),
      wantArchive
        ? searchArchive(q, { page: archivePage, rows: archiveRows, enrich: true })
        : Promise.resolve({ results: [], totalFound: 0, page: 1, rows: archiveRows }),
      wantNozika ? searchNozika(q, { enrich: true, limit: 20 }) : Promise.resolve([]),
      wantHearthis ? searchHearthis(q, 12) : Promise.resolve([]),
      wantCcmixter ? searchCcmixter(q, 8) : Promise.resolve([]),
      wantPodcasts ? searchPodcasts(q, 10) : Promise.resolve([]),
      wantLibriVox ? searchLibriVox(q, 6) : Promise.resolve([]),
      wantYouTube
        ? searchYouTube(q, {
            pages: sourceFilter === 'youtube' && !ytToken ? 2 : 1,
            continuationToken: ytToken || undefined,
          })
        : Promise.resolve({ results: [], hasMore: false, nextToken: undefined }),
    ]);

    res.json({
      type: 'text_search',
      query: q,
      results: [
        ...audius,
        ...archiveData.results,
        ...nozika,
        ...hearthis,
        ...ccmixter,
        ...podcasts,
        ...librivox,
        ...youtubeData.results,
      ],
      archiveTotalFound: archiveData.totalFound,
      archivePage: archiveData.page,
      archiveRows: archiveData.rows,
      youtubeHasMore: youtubeData.hasMore,
      youtubeNextToken: youtubeData.nextToken,
    });
  });

  app.get('/api/nozika/:id', async (req, res) => {
    const id = req.params.id;
    if (!isValidNozikaSourceId(id)) {
      res.status(400).json({ error: 'Invalid Nozika album or playlist identifier.' });
      return;
    }
    const detail = await resolveNozikaDetail(id);
    if (!detail) {
      res.status(404).json({ error: 'Could not load playlist from Nozika.co.' });
      return;
    }
    res.json(detail);
  });

  app.get('/api/archive/:identifier', async (req, res) => {
    const identifier = req.params.identifier;
    if (!ARCHIVE_ID_RE.test(identifier)) {
      res.status(400).json({ error: 'Invalid Internet Archive identifier.' });
      return;
    }
    const detail = await fetchArchiveItemDetail(identifier);
    if (!detail) {
      res.status(404).json({ error: 'Could not load metadata for this Archive.org item.' });
      return;
    }
    res.json(detail);
  });

  app.post('/api/search/batch', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawLines = Array.isArray(body.queries) ? body.queries : [];
    const seen = new Set<string>();
    const queries: string[] = [];

    for (const entry of rawLines) {
      if (typeof entry !== 'string') continue;
      const cleaned = entry.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 200);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      queries.push(cleaned);
      if (queries.length >= 25) break;
    }

    if (queries.length === 0) {
      res.status(400).json({ error: 'Add at least one song title or YouTube link (one per line).' });
      return;
    }

    const items: Array<{
      query: string;
      type: 'youtube_url' | 'text_search';
      youtubeInfo?: Awaited<ReturnType<typeof fetchYouTubeInfo>>;
      results: SearchResult[];
      error?: string;
    }> = new Array(queries.length);

    // Process with bounded concurrency of 3 so upstream APIs stay responsive
    let cursor = 0;
    const workerCount = Math.min(3, queries.length);
    const workers = Array.from({ length: workerCount }, async () => {
      while (cursor < queries.length) {
        const idx = cursor;
        cursor += 1;
        const q = queries[idx];
        try {
          const ytId = parseYouTubeVideoId(q);
          if (ytId) {
            const info = await fetchYouTubeInfo(ytId);
            const matchQuery = `${info.title}`.replace(/\s*[\[(].*?[\])]\s*/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
            const [audius, archiveData, nozika] = await Promise.all([
              matchQuery ? searchAudius(matchQuery) : Promise.resolve([]),
              matchQuery ? searchArchive(matchQuery, { page: 1, rows: 5, enrich: true }) : Promise.resolve({ results: [], totalFound: 0, page: 1, rows: 5 }),
              matchQuery ? searchNozika(matchQuery, { enrich: false, limit: 4 }) : Promise.resolve([]),
            ]);
            items[idx] = {
              query: q,
              type: 'youtube_url',
              youtubeInfo: info,
              results: [...audius.slice(0, 4), ...archiveData.results.slice(0, 4), ...nozika.slice(0, 3)],
            };
          } else {
            const hearthisPath = parseHearthisUrl(q);
            const nozikaTarget = parseNozikaUrl(q);
            if (hearthisPath) {
              const ht = await fetchHearthisTrackByPath(hearthisPath);
              const list: SearchResult[] = [];
              if (ht) {
                const { streamUrl: _ignored, ...pub } = ht;
                list.push(pub);
              }
              items[idx] = { query: q, type: 'text_search', results: list };
            } else if (nozikaTarget && nozikaTarget.kind !== 'song_search') {
              const detail =
                nozikaTarget.kind === 'playlist'
                  ? await fetchNozikaPlaylistById(nozikaTarget.playlistId)
                  : await fetchNozikaAlbumDetail(nozikaTarget.slug);
              items[idx] = {
                query: q,
                type: 'text_search',
                results: detail
                  ? detail.tracks.slice(0, 8).map((tr) => ({
                      id: `nozika:${detail.playlistId}:${tr.index}`,
                      source: 'nozika',
                      sourceId: detail.playlistId,
                      title: tr.title,
                      artist: tr.artist,
                      durationSec: 0,
                      durationText: 'MP3',
                      thumbnail: detail.thumbnail,
                      url: detail.url,
                      genre: tr.genre || detail.genre,
                      nozikaPlaylistId: detail.playlistId,
                      nozikaIndex: tr.index,
                      fileCount: detail.tracks.length,
                      previewUrl: tr.previewUrl,
                      directMp3Available: true,
                    }))
                  : [],
              };
            } else {
              const searchTerm = nozikaTarget?.kind === 'song_search' ? nozikaTarget.query : q;
              const [audius, archiveData, nozika, hearthis, ccmixter, podcasts, youtube] = await Promise.all([
                searchAudius(searchTerm),
                searchArchive(searchTerm, { page: 1, rows: 4, enrich: true }),
                searchNozika(searchTerm, { enrich: true, limit: 5 }),
                searchHearthis(searchTerm, 4),
                searchCcmixter(searchTerm, 3),
                searchPodcasts(searchTerm, 3),
                searchYouTube(searchTerm),
              ]);
              items[idx] = {
                query: q,
                type: 'text_search',
                results: [
                  ...audius.slice(0, 4),
                  ...archiveData.results.slice(0, 4),
                  ...nozika.slice(0, 4),
                  ...hearthis.slice(0, 3),
                  ...ccmixter.slice(0, 3),
                  ...podcasts.slice(0, 3),
                  ...youtube.results.slice(0, 3),
                ],
              };
            }
          }
        } catch {
          items[idx] = {
            query: q,
            type: 'text_search',
            results: [],
            error: 'Search failed for this line.',
          };
        }
      }
    });

    await Promise.all(workers);
    res.json({ items });
  });

  app.get('/api/preview/audius/:trackId', async (req, res) => {
    const trackId = req.params.trackId;
    if (!AUDIUS_ID_RE.test(trackId)) {
      res.status(400).json({ error: 'Invalid Audius track ID.' });
      return;
    }
    const streamUrl = `${AUDIUS_API_BASE}/tracks/${encodeURIComponent(trackId)}/stream?app_name=${AUDIUS_APP_NAME}`;
    await proxyAudioStream(req, res, streamUrl);
  });

  app.get('/api/preview/archive/:identifier', async (req, res) => {
    const identifier = req.params.identifier;
    if (!ARCHIVE_ID_RE.test(identifier)) {
      res.status(400).json({ error: 'Invalid Internet Archive identifier.' });
      return;
    }
    const requestedFile = typeof req.query.file === 'string' && req.query.file.trim() ? req.query.file.trim() : undefined;
    const resolved = await resolveArchiveMp3(identifier, requestedFile);
    if (!resolved) {
      res.status(404).json({ error: 'No MP3 preview found for this Archive.org track.' });
      return;
    }
    await proxyAudioStream(req, res, resolved.url, ['.archive.org']);
  });

  app.get('/api/preview/nozika/:id', async (req, res) => {
    const id = req.params.id;
    if (!isValidNozikaSourceId(id)) {
      res.status(400).json({ error: 'Invalid Nozika identifier.' });
      return;
    }
    const detail = await resolveNozikaDetail(id);
    if (!detail || detail.tracks.length === 0) {
      res.status(404).json({ error: 'No MP3 preview found for this Nozika release.' });
      return;
    }
    const rawIdx = Number(req.query.index ?? 0);
    const idx = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < detail.tracks.length ? rawIdx : 0;
    await proxyAudioStream(req, res, detail.tracks[idx].downloadUrl, ['.nozika.co'], NOZIKA_HEADERS);
  });

  app.get('/api/preview/hearthis/:user/:slug', async (req, res) => {
    const trackPath = `${req.params.user}/${req.params.slug}`;
    if (!HEARTHIS_PATH_RE.test(trackPath)) {
      res.status(400).json({ error: 'Invalid Hearthis.at track path.' });
      return;
    }
    const track = await fetchHearthisTrackByPath(trackPath);
    if (!track?.streamUrl) {
      res.status(404).json({ error: 'No audio preview found for this Hearthis.at track.' });
      return;
    }
    await proxyAudioStream(req, res, track.streamUrl, ['.hearthis.at', '.hearthis.app'], HEARTHIS_HEADERS);
  });

  app.get('/api/preview/ccmixter/:uploadId', async (req, res) => {
    const uploadId = req.params.uploadId;
    if (!CCMIXTER_ID_RE.test(uploadId)) {
      res.status(400).json({ error: 'Invalid ccMixter upload ID.' });
      return;
    }
    const track = await fetchCcmixterTrackById(uploadId);
    if (!track?.mp3Url) {
      res.status(404).json({ error: 'No MP3 preview found for this ccMixter track.' });
      return;
    }
    await proxyAudioStream(req, res, track.mp3Url, ['.ccmixter.org'], CCMIXTER_HEADERS);
  });

  app.get('/api/preview/podcast/:id', async (req, res) => {
    const id = req.params.id;
    if (!PODCAST_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid podcast episode ID.' });
      return;
    }
    const ep = await fetchPodcastEpisodeById(id);
    if (!ep?.audioUrl) {
      res.status(404).json({ error: 'No audio preview found for this podcast episode.' });
      return;
    }
    await proxyAudioStream(req, res, ep.audioUrl, undefined, PODCAST_HEADERS, true);
  });

  app.get('/api/preview/librivox/:bookId', async (req, res) => {
    const bookId = req.params.bookId;
    if (!LIBRIVOX_ID_RE.test(bookId)) {
      res.status(400).json({ error: 'Invalid LibriVox audiobook ID.' });
      return;
    }
    const resolved = await resolveLibriVoxFirstMp3(bookId);
    if (!resolved) {
      res.status(404).json({ error: 'No MP3 preview found for this LibriVox book.' });
      return;
    }
    await proxyAudioStream(req, res, resolved.url, ['.archive.org', '.librivox.org'], LIBRIVOX_HEADERS);
  });

  app.post('/api/jobs/fetch', async (req, res) => {
    if ((await getLibraryUsedBytes()) >= MAX_LIBRARY_BYTES) {
      res.status(507).json({
        error: 'MP3 Library storage limit reached (2.00 GB max). Delete some tracks to free up space.',
      });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const source = body.source;
    const sourceId = typeof body.sourceId === 'string' ? body.sourceId.trim() : '';

    if (
      source !== 'audius' &&
      source !== 'archive' &&
      source !== 'nozika' &&
      source !== 'hearthis' &&
      source !== 'ccmixter' &&
      source !== 'podcast' &&
      source !== 'librivox' &&
      source !== 'youtube'
    ) {
      res.status(400).json({ error: 'Unsupported audio source.' });
      return;
    }
    if (source === 'audius' && !AUDIUS_ID_RE.test(sourceId)) {
      res.status(400).json({ error: 'Invalid Audius track ID.' });
      return;
    }
    if (source === 'archive' && !ARCHIVE_ID_RE.test(sourceId)) {
      res.status(400).json({ error: 'Invalid Archive.org identifier.' });
      return;
    }
    if (source === 'nozika' && !isValidNozikaSourceId(sourceId)) {
      res.status(400).json({ error: 'Invalid Nozika identifier.' });
      return;
    }
    if (source === 'hearthis' && !HEARTHIS_PATH_RE.test(sourceId)) {
      res.status(400).json({ error: 'Invalid Hearthis.at track path.' });
      return;
    }
    if (source === 'ccmixter' && !CCMIXTER_ID_RE.test(sourceId)) {
      res.status(400).json({ error: 'Invalid ccMixter upload ID.' });
      return;
    }
    if (source === 'podcast' && !PODCAST_ID_RE.test(sourceId)) {
      res.status(400).json({ error: 'Invalid podcast episode ID.' });
      return;
    }
    if (source === 'librivox' && !LIBRIVOX_ID_RE.test(sourceId)) {
      res.status(400).json({ error: 'Invalid LibriVox audiobook ID.' });
      return;
    }
    if (source === 'youtube' && !YT_ID_RE.test(sourceId)) {
      res.status(400).json({ error: 'Invalid YouTube video ID.' });
      return;
    }

    const bitrate = normalizeBitrate(body.bitrate);
    const sampleRate = normalizeSampleRate(body.sampleRate);
    const startSec = normalizeTimeSec(body.startSec);
    const endSec = normalizeTimeSec(body.endSec);
    if (startSec !== undefined && endSec !== undefined && endSec <= startSec) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }

    const title = sanitizeText(body.title, 180, 'Untitled Track');
    const artist = sanitizeText(body.artist, 120, 'Unknown Artist');
    const album = sanitizeText(body.album, 120, 'SoundFetch Library');
    const genre = sanitizeText(body.genre, 60, '');
    const year = sanitizeText(body.year, 10, '');
    const archiveFile = typeof body.archiveFile === 'string' && body.archiveFile.trim() ? body.archiveFile.trim() : undefined;
    const rawNozikaIdx = body.nozikaIndex !== undefined ? Number(body.nozikaIndex) : undefined;
    const nozikaIndex =
      typeof rawNozikaIdx === 'number' && Number.isInteger(rawNozikaIdx) && rawNozikaIdx >= 0 && rawNozikaIdx < 5000
        ? rawNozikaIdx
        : undefined;
    const thumbnail = assertSafeHttpsUrl(typeof body.thumbnail === 'string' ? body.thumbnail : '')?.toString() || '';
    const sourceUrl = assertSafeHttpsUrl(typeof body.sourceUrl === 'string' ? body.sourceUrl : '')?.toString() || '';
    const expectedDurationSec = Number.isFinite(Number(body.durationSec)) ? Math.max(0, Number(body.durationSec)) : 0;

    const now = new Date().toISOString();
    const job: ConversionJob = {
      id: crypto.randomUUID(),
      title,
      artist,
      source,
      sourceId,
      sourceUrl,
      thumbnail,
      bitrate,
      sampleRate,
      startSec,
      endSec,
      status: 'queued',
      progress: 0,
      message: isProcessingQueue ? 'Waiting in queue...' : 'Starting download...',
      createdAt: now,
      updatedAt: now,
    };
    jobs.set(job.id, job);

    // Run strictly 1 by 1 so the next job starts only after the previous finishes
    enqueueSequentialJob(job.id, () =>
      runFetchJob(job, { album, genre, year, expectedDurationSec, archiveFile, nozikaIndex })
    );
    res.status(202).json(jobs.get(job.id) || job);
  });

  app.post('/api/jobs/fetch/batch', async (req, res) => {
    if ((await getLibraryUsedBytes()) >= MAX_LIBRARY_BYTES) {
      res.status(507).json({
        error: 'MP3 Library storage limit reached (2.00 GB max). Delete some tracks to free up space.',
      });
      return;
    }
    const body = (req.body || {}) as { items?: unknown };
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Select at least one track to fetch.' });
      return;
    }
    const capped = rawItems.slice(0, 30);
    const created: ConversionJob[] = [];
    const baseMs = Date.now();

    capped.forEach((raw, idx) => {
      const item = (raw || {}) as Record<string, unknown>;
      const source = item.source;
      const sourceId = typeof item.sourceId === 'string' ? item.sourceId.trim() : '';
      if (
        source !== 'audius' &&
        source !== 'archive' &&
        source !== 'nozika' &&
        source !== 'hearthis' &&
        source !== 'ccmixter' &&
        source !== 'podcast' &&
        source !== 'librivox' &&
        source !== 'youtube'
      ) {
        return;
      }
      if (source === 'audius' && !AUDIUS_ID_RE.test(sourceId)) return;
      if (source === 'archive' && !ARCHIVE_ID_RE.test(sourceId)) return;
      if (source === 'nozika' && !isValidNozikaSourceId(sourceId)) return;
      if (source === 'hearthis' && !HEARTHIS_PATH_RE.test(sourceId)) return;
      if (source === 'ccmixter' && !CCMIXTER_ID_RE.test(sourceId)) return;
      if (source === 'podcast' && !PODCAST_ID_RE.test(sourceId)) return;
      if (source === 'librivox' && !LIBRIVOX_ID_RE.test(sourceId)) return;
      if (source === 'youtube' && !YT_ID_RE.test(sourceId)) return;

      const bitrate = normalizeBitrate(item.bitrate);
      const sampleRate = normalizeSampleRate(item.sampleRate);
      const title = sanitizeText(item.title, 180, 'Untitled Track');
      const artist = sanitizeText(item.artist, 120, 'Unknown Artist');
      const album = sanitizeText(item.album, 120, 'SoundFetch Library');
      const genre = sanitizeText(item.genre, 60, '');
      const year = sanitizeText(item.year, 10, '');
      const archiveFile =
        typeof item.archiveFile === 'string' && item.archiveFile.trim() ? item.archiveFile.trim() : undefined;
      const rawNozikaIdx = item.nozikaIndex !== undefined ? Number(item.nozikaIndex) : undefined;
      const nozikaIndex =
        typeof rawNozikaIdx === 'number' && Number.isInteger(rawNozikaIdx) && rawNozikaIdx >= 0 && rawNozikaIdx < 5000
          ? rawNozikaIdx
          : undefined;
      const thumbnail = assertSafeHttpsUrl(typeof item.thumbnail === 'string' ? item.thumbnail : '')?.toString() || '';
      const sourceUrl = assertSafeHttpsUrl(typeof item.sourceUrl === 'string' ? item.sourceUrl : '')?.toString() || '';
      const expectedDurationSec = Number.isFinite(Number(item.durationSec)) ? Math.max(0, Number(item.durationSec)) : 0;

      // Preserve exact selection order with monotonic timestamps
      const ts = new Date(baseMs + idx).toISOString();
      const job: ConversionJob = {
        id: crypto.randomUUID(),
        title,
        artist,
        source,
        sourceId,
        sourceUrl,
        thumbnail,
        bitrate,
        sampleRate,
        status: 'queued',
        progress: 0,
        message: 'Waiting in queue...',
        createdAt: ts,
        updatedAt: ts,
      };
      jobs.set(job.id, job);
      created.push(job);
      enqueueSequentialJob(job.id, () =>
        runFetchJob(job, { album, genre, year, expectedDurationSec, archiveFile, nozikaIndex })
      );
    });

    if (created.length === 0) {
      res.status(400).json({ error: 'No valid tracks were found in the selection.' });
      return;
    }
    res.status(202).json({ jobs: created.map((j) => jobs.get(j.id) || j) });
  });

  app.post('/api/jobs/convert', (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Upload failed.' });
        return;
      }
      next();
    });
  }, async (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Select an audio or video file to convert.' });
      return;
    }
    const safeInputPath = safeResolveIn(TMP_DIR, file.filename);
    if (!safeInputPath) {
      await safeUnlink(file.path);
      res.status(400).json({ error: 'Invalid uploaded file path.' });
      return;
    }

    if (file.size === 0) {
      await safeUnlink(safeInputPath);
      res.status(400).json({ error: 'Uploaded file is empty.' });
      return;
    }

    if ((await getLibraryUsedBytes()) >= MAX_LIBRARY_BYTES) {
      await safeUnlink(safeInputPath);
      res.status(507).json({
        error: 'MP3 Library storage limit reached (2.00 GB max). Delete some tracks to free up space.',
      });
      return;
    }

    const decodedOriginalName = decodeMulterOriginalName(file.originalname || 'Converted Audio');
    const body = (req.body || {}) as Record<string, unknown>;
    const baseName = path.parse(decodedOriginalName).name.replace(/[_]+/g, ' ').trim();
    const title = sanitizeText(body.title, 180, baseName || 'Converted Audio');
    const artist = sanitizeText(body.artist, 120, 'Unknown Artist');
    const album = sanitizeText(body.album, 120, 'SoundFetch Converted');
    const genre = sanitizeText(body.genre, 60, '');
    const year = sanitizeText(body.year, 10, '');
    const bitrate = normalizeBitrate(body.bitrate);
    const sampleRate = normalizeSampleRate(body.sampleRate);
    const startSec = normalizeTimeSec(body.startSec);
    const endSec = normalizeTimeSec(body.endSec);

    if (startSec !== undefined && endSec !== undefined && endSec <= startSec) {
      await safeUnlink(safeInputPath);
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }

    const now = new Date().toISOString();
    const job: ConversionJob = {
      id: crypto.randomUUID(),
      title,
      artist,
      source: 'upload',
      sourceId: sanitizeText(decodedOriginalName, 120, 'upload'),
      sourceUrl: '',
      thumbnail: '',
      bitrate,
      sampleRate,
      startSec,
      endSec,
      status: 'queued',
      progress: 0,
      message: isProcessingQueue ? 'Waiting in queue...' : 'Preparing uploaded media for MP3 encoding...',
      createdAt: now,
      updatedAt: now,
    };
    jobs.set(job.id, job);

    enqueueSequentialJob(
      job.id,
      async () => {
        updateJob(job.id, {
          status: 'converting',
          progress: 20,
          message: 'Preparing uploaded media for MP3 encoding...',
        });
        try {
          const expectedDur = await probeDurationSec(safeInputPath);
          await finalizeJobToLibrary({
            jobId: job.id,
            inputPath: safeInputPath,
            title,
            artist,
            album,
            genre,
            year,
            source: 'upload',
            sourceId: job.sourceId,
            sourceUrl: '',
            thumbnail: '',
            bitrate,
            sampleRate,
            startSec,
            endSec,
            expectedDurationSec: expectedDur,
          });
        } catch (err) {
          updateJob(job.id, {
            status: 'failed',
            progress: 0,
            message: 'Conversion failed',
            error: err instanceof Error ? err.message : 'Unable to convert uploaded file.',
          });
        } finally {
          await safeUnlink(safeInputPath);
        }
      },
      () => safeUnlink(safeInputPath)
    );

    res.status(202).json(jobs.get(job.id) || job);
  });

  app.get('/api/jobs', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const list = Array.from(jobs.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    res.json({ jobs: list });
  });

  app.delete('/api/jobs/:id', async (req, res) => {
    const id = req.params.id;
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid job ID.' });
      return;
    }
    const existing = jobs.get(id);
    if (!existing) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    const qIdx = jobQueue.findIndex((t) => t.jobId === id);
    if (qIdx !== -1) {
      const [removed] = jobQueue.splice(qIdx, 1);
      if (removed.onCancel) await removed.onCancel();
      refreshQueuedMessages();
    }
    jobs.delete(id);
    res.json({ ok: true });
  });

  app.get('/api/library', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const source = typeof req.query.source === 'string' ? req.query.source : 'all';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';

    const existing = await withLibraryLock(async () => {
      const all = await readLibraryDb();
      const kept: RawLibraryEntry[] = [];
      for (const entry of all) {
        const p = safeResolveIn(LIBRARY_DIR, entry.filename);
        if (!p) continue;
        try {
          await fsp.access(p);
          kept.push(entry);
        } catch {
          // File removed externally
        }
      }
      if (kept.length !== all.length) {
        await writeLibraryDb(kept);
      }
      return kept;
    });

    const totalBytes = existing.reduce((acc, item) => acc + (item.sizeBytes || 0), 0);

    let filtered = existing;
    if (
      source === 'audius' ||
      source === 'archive' ||
      source === 'nozika' ||
      source === 'hearthis' ||
      source === 'ccmixter' ||
      source === 'podcast' ||
      source === 'librivox' ||
      source === 'youtube' ||
      source === 'upload'
    ) {
      filtered = filtered.filter((t) => t.source === source);
    }
    if (q) {
      filtered = filtered.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q) ||
          t.genre.toLowerCase().includes(q) ||
          t.source.toLowerCase().includes(q)
      );
    }

    filtered = [...filtered].sort((a, b) => {
      if (sort === 'title') return a.title.localeCompare(b.title);
      if (sort === 'duration') return b.durationSec - a.durationSec;
      if (sort === 'size') return b.sizeBytes - a.sizeBytes;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    res.json({
      tracks: filtered.map(toPublicTrack),
      totalCount: existing.length,
      totalBytes,
      maxBytes: MAX_LIBRARY_BYTES,
    });
  });

  async function resolveAndStreamLibraryZip(
    req: Request,
    res: Response,
    opts: { all: boolean; ids: string[] }
  ): Promise<void> {
    if (!opts.all && opts.ids.length === 0) {
      res.status(400).json({ error: 'Select at least one MP3 track to download as ZIP.' });
      return;
    }

    const entries = await readLibraryDb();
    let candidates: RawLibraryEntry[];
    if (opts.all) {
      candidates = entries;
    } else {
      const byId = new Map(entries.map((e) => [e.id, e]));
      const seen = new Set<string>();
      candidates = [];
      for (const id of opts.ids) {
        if (!UUID_RE.test(id) || seen.has(id)) continue;
        const found = byId.get(id);
        if (found) {
          seen.add(id);
          candidates.push(found);
        }
      }
    }

    const filesToZip: Array<{ mp3Path: string; entryName: string }> = [];
    const usedNames = new Set<string>();
    const makeUniqueName = (rawName: string): string => {
      const base = rawName.toLowerCase().endsWith('.mp3') ? rawName.slice(0, -4) : rawName;
      let candidate = `${base}.mp3`;
      let n = 2;
      while (usedNames.has(candidate.toLowerCase())) {
        candidate = `${base} (${n}).mp3`;
        n += 1;
      }
      usedNames.add(candidate.toLowerCase());
      return candidate;
    };

    for (const entry of candidates) {
      const mp3Path = safeResolveIn(LIBRARY_DIR, entry.filename);
      if (!mp3Path) continue;
      try {
        const st = await fsp.stat(mp3Path);
        if (!st.isFile() || st.size <= 0) continue;
      } catch {
        continue;
      }
      const dlName = sanitizeDownloadFilename(entry.artist, entry.title);
      filesToZip.push({ mp3Path, entryName: makeUniqueName(dlName) });
    }

    if (filesToZip.length === 0) {
      res.status(404).json({ error: 'No available MP3 files found to include in ZIP.' });
      return;
    }

    const zipFilename =
      filesToZip.length === 1
        ? 'soundfetch-track.zip'
        : `soundfetch-mp3s-${filesToZip.length}.zip`;

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${zipFilename}"; filename*=UTF-8''${encodeURIComponent(zipFilename)}`
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');

    const archive = new ZipArchive({ store: true });
    req.on('close', () => {
      if (!res.writableEnded) {
        archive.abort();
      }
    });
    archive.on('warning', (err: ArchiverError) => {
      if (err.code !== 'ENOENT') {
        archive.destroy(err);
      }
    });
    archive.on('error', (err: ArchiverError) => {
      if (!res.headersSent) {
        res.status(500).json({ error: err.message || 'Failed to build ZIP archive.' });
      } else {
        res.destroy(err);
      }
    });

    archive.pipe(res);
    for (const item of filesToZip) {
      archive.file(item.mp3Path, { name: item.entryName });
    }
    await archive.finalize();
  }

  app.get('/api/library/download-zip', async (req, res) => {
    const all = req.query.all === '1' || req.query.all === 'true';
    const rawIds = typeof req.query.ids === 'string' ? req.query.ids : '';
    const ids = rawIds
      .split(',')
      .map((s) => s.trim())
      .filter((s) => UUID_RE.test(s))
      .slice(0, 200);
    await resolveAndStreamLibraryZip(req, res, { all, ids });
  });

  app.post('/api/library/download-zip', async (req, res) => {
    const body = (req.body || {}) as { all?: unknown; ids?: unknown };
    const all = body.all === true;
    const ids = Array.isArray(body.ids)
      ? body.ids
          .filter((id): id is string => typeof id === 'string' && UUID_RE.test(id.trim()))
          .map((id) => id.trim())
          .slice(0, 500)
      : [];
    await resolveAndStreamLibraryZip(req, res, { all, ids });
  });

  app.patch('/api/library/:id', async (req, res) => {
    const id = req.params.id;
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid track ID.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const result = await withLibraryLock(async (): Promise<{ status: number; payload: unknown }> => {
      const entries = await readLibraryDb();
      const idx = entries.findIndex((t) => t.id === id);
      if (idx === -1) {
        return { status: 404, payload: { error: 'Track not found.' } };
      }
      const current = entries[idx];
      const updated: RawLibraryEntry = {
        ...current,
        title: body.title !== undefined ? sanitizeText(body.title, 180, current.title) : current.title,
        artist: body.artist !== undefined ? sanitizeText(body.artist, 120, 'Unknown Artist') : current.artist,
        album: body.album !== undefined ? sanitizeText(body.album, 120, '') : current.album,
        genre: body.genre !== undefined ? sanitizeText(body.genre, 60, '') : current.genre,
        year: body.year !== undefined ? sanitizeText(body.year, 10, '') : current.year,
      };

      const mp3Path = safeResolveIn(LIBRARY_DIR, current.filename);
      if (!mp3Path) {
        return { status: 400, payload: { error: 'Invalid library file path.' } };
      }
      try {
        await fsp.access(mp3Path);
      } catch {
        return { status: 404, payload: { error: 'MP3 file not found on disk.' } };
      }
      try {
        if (ffmpegAvailable) {
          await remuxId3TagsWithFfmpeg(mp3Path, {
            title: updated.title,
            artist: updated.artist,
            album: updated.album,
            genre: updated.genre,
            year: updated.year,
          });
        } else {
          if (!(await hasMp3MagicBytes(mp3Path))) {
            return { status: 500, payload: { error: 'File is not a valid MP3 stream.' } };
          }
          NodeID3.update(
            {
              title: updated.title,
              artist: updated.artist,
              album: updated.album,
              genre: updated.genre,
              year: updated.year,
            },
            mp3Path
          );
        }
        const stat = await fsp.stat(mp3Path);
        updated.sizeBytes = stat.size;
      } catch {
        return { status: 500, payload: { error: 'Failed to update ID3 tags inside the MP3 file.' } };
      }

      entries[idx] = updated;
      await writeLibraryDb(entries);
      return { status: 200, payload: toPublicTrack(updated) };
    });
    res.status(result.status).json(result.payload);
  });

  app.delete('/api/library/:id', async (req, res) => {
    const id = req.params.id;
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid track ID.' });
      return;
    }
    const found = await withLibraryLock(async () => {
      const entries = await readLibraryDb();
      const idx = entries.findIndex((t) => t.id === id);
      if (idx === -1) return false;
      const [removed] = entries.splice(idx, 1);
      const mp3Path = safeResolveIn(LIBRARY_DIR, removed.filename);
      if (mp3Path) await safeUnlink(mp3Path);
      await writeLibraryDb(entries);
      return true;
    });
    if (!found) {
      res.status(404).json({ error: 'Track not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/library/delete/batch', async (req, res) => {
    const body = (req.body || {}) as { ids?: unknown };
    const rawIds = Array.isArray(body.ids)
      ? Array.from(
          new Set(body.ids.filter((id): id is string => typeof id === 'string' && UUID_RE.test(id)))
        ).slice(0, 500)
      : [];
    if (rawIds.length === 0) {
      res.status(400).json({ error: 'Select at least one valid track to delete.' });
      return;
    }
    const targetSet = new Set(rawIds);
    const deletedIds = await withLibraryLock(async () => {
      const entries = await readLibraryDb();
      const kept: typeof entries = [];
      const removed: typeof entries = [];
      for (const entry of entries) {
        if (targetSet.has(entry.id)) removed.push(entry);
        else kept.push(entry);
      }
      if (removed.length === 0) return [] as string[];
      for (const entry of removed) {
        const mp3Path = safeResolveIn(LIBRARY_DIR, entry.filename);
        if (mp3Path) await safeUnlink(mp3Path);
      }
      await writeLibraryDb(kept);
      return removed.map((r) => r.id);
    });
    res.json({ ok: true, deletedIds, deletedCount: deletedIds.length });
  });

  app.get('/api/library/:id/stream', async (req, res) => {
    const id = req.params.id;
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid track ID.' });
      return;
    }
    const entries = await readLibraryDb();
    const entry = entries.find((t) => t.id === id);
    if (!entry) {
      res.status(404).json({ error: 'Track not found.' });
      return;
    }
    const mp3Path = safeResolveIn(LIBRARY_DIR, entry.filename);
    if (!mp3Path) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }
    try {
      const stat = await fsp.stat(mp3Path);
      const total = stat.size;
      if (total <= 0) {
        res.status(404).json({ error: 'MP3 file is empty.' });
        return;
      }
      const rangeHeader = req.headers.range;
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const pipeFile = (readStream: fs.ReadStream) => {
        res.on('close', () => {
          readStream.destroy();
        });
        readStream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.destroy();
        });
        readStream.pipe(res);
      };

      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
        if (!match || (!match[1] && !match[2])) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        let start = 0;
        let end = total - 1;
        if (!match[1] && match[2]) {
          // Suffix-byte-range-spec: bytes=-N
          const suffixLen = Number(match[2]);
          if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
            res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
            return;
          }
          start = Math.max(0, total - suffixLen);
        } else {
          start = match[1] ? Number(match[1]) : 0;
          end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        }
        if (start >= total || end >= total || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        pipeFile(fs.createReadStream(mp3Path, { start, end }));
      } else {
        res.status(200);
        res.setHeader('Content-Length', String(total));
        pipeFile(fs.createReadStream(mp3Path));
      }
    } catch {
      res.status(404).json({ error: 'MP3 file not found on disk.' });
    }
  });

  app.get('/api/library/:id/download', async (req, res) => {
    const id = req.params.id;
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid track ID.' });
      return;
    }
    const entries = await readLibraryDb();
    const entry = entries.find((t) => t.id === id);
    if (!entry) {
      res.status(404).json({ error: 'Track not found.' });
      return;
    }
    const mp3Path = safeResolveIn(LIBRARY_DIR, entry.filename);
    if (!mp3Path) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }
    try {
      await fsp.access(mp3Path);
    } catch {
      res.status(404).json({ error: 'MP3 file not found on disk.' });
      return;
    }
    const dlName = sanitizeDownloadFilename(entry.artist, entry.title);
    res.download(
      mp3Path,
      dlName,
      {
        headers: {
          'Content-Type': 'audio/mpeg',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-cache',
        },
      },
      (err) => {
        if (err && !res.headersSent) {
          res.status(404).json({ error: 'MP3 file unavailable for download.' });
        }
      }
    );
  });

  registerCollectionRoutes(app, {
    dataDir: DATA_DIR,
    getValidTrackIds: async () => {
      const entries = await readLibraryDb();
      return new Set(entries.map((e) => e.id));
    },
  });

  registerCmsRoutes(app, {
    dataDir: DATA_DIR,
    getLibraryStats: async () => {
      const entries = await readLibraryDb();
      const totalBytes = entries.reduce((sum, e) => sum + (Number(e.sizeBytes) || 0), 0);
      return { count: entries.length, totalBytes };
    },
  });

  // Catch unmatched /api routes in both dev and production so they never return HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // Error handler for API routes
  app.use('/api', (err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const status = typeof err.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
    res.status(status).json({ error: err.message || 'Server error.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.resolve(DIST_DIR, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `SoundFetch server listening on http://localhost:${PORT} (ffmpeg: ${ffmpegAvailable ? ffmpegSource : 'missing'}, yt-dlp: ${ytDlpAvailable ? 'available' : 'missing'})`
    );
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

void startServer();
