import type { Express, Request, Response, NextFunction } from 'express';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

interface CmsPage {
  id: string;
  label: string;
  title: string;
  summary: string;
  updated: string;
  body: string;
  showInFooter: boolean;
  isBuiltIn?: boolean;
}

interface CmsFeatureFlags {
  batchSearch: boolean;
  localConverter: boolean;
  zipDownloads: boolean;
  localPlayer: boolean;
  articlesSection: boolean;
  adsEnabled: boolean;
  showAnnouncement: boolean;
}

interface CmsSiteMeta {
  siteName: string;
  heroTitle: string;
  heroSubtitle: string;
  contactEmail: string;
  announcementText: string;
}

type CmsAdPlacement = 'home_top' | 'home_mid' | 'articles_top' | 'footer_banner';
type CmsAdStyle = 'subtle' | 'card' | 'accent';

interface CmsAd {
  id: string;
  title: string;
  description: string;
  ctaText: string;
  targetUrl: string;
  imageUrl: string;
  label: string;
  placement: CmsAdPlacement;
  style: CmsAdStyle;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

interface CmsArticle {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  body: string;
  coverImageUrl: string;
  author: string;
  readTime: string;
  published: boolean;
  featured: boolean;
  createdAt: string;
  updatedAt: string;
}

interface CmsStore {
  version: number;
  adminPasswordHash: string;
  siteMeta: CmsSiteMeta;
  features: CmsFeatureFlags;
  pages: CmsPage[];
  ads: CmsAd[];
  articles: CmsArticle[];
}

const VALID_PLACEMENTS = new Set<CmsAdPlacement>(['home_top', 'home_mid', 'articles_top', 'footer_banner']);
const VALID_AD_STYLES = new Set<CmsAdStyle>(['subtle', 'card', 'accent']);
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 8;

const DEFAULT_DATE = 'December 28, 2026';

const DEFAULT_SITE_META: CmsSiteMeta = {
  siteName: 'SoundFetch',
  heroTitle: 'Fetch, search, and play MP3 audio.',
  heroSubtitle: 'Search songs, artists, or albums, paste audio links or multiple titles line-by-line, or play local audio files.',
  contactEmail: '',
  announcementText: '',
};

const DEFAULT_FEATURES: CmsFeatureFlags = {
  batchSearch: true,
  localConverter: true,
  zipDownloads: true,
  localPlayer: true,
  articlesSection: true,
  adsEnabled: true,
  showAnnouncement: false,
};

const DEFAULT_PAGES: CmsPage[] = [
  {
    id: 'about',
    label: 'About',
    title: 'About SoundFetch',
    summary: 'A clean, straightforward tool for searching audio, converting local files to MP3, editing tags, and organizing your library.',
    updated: DEFAULT_DATE,
    showInFooter: true,
    isBuiltIn: true,
    body: [
      '## What This App Does',
      'SoundFetch helps you search for audio, preview tracks, convert your own audio or video files into standard MP3 files, and download individual tracks or a ZIP archive of your library.',
      'Every file is processed sequentially (one at a time) so conversions remain reliable, properly formatted, and ready to play on desktop and mobile devices.',
      '',
      '## Key Features',
      'SoundFetch focuses on practical everyday audio tasks without accounts or unnecessary clutter:',
      '- Unified audio search and single or multi-track queue processing.',
      '- Local audio and video to MP3 conversion with Auto or custom bitrate, sample rate, and trimming.',
      '- Built-in ID3 tag editing for title, artist, album, genre, and year.',
      '- Single-file MP3 downloads and instant ZIP downloads for all or selected tracks.',
      '- Optional light and dark mode saved directly in your browser.',
      '',
      '## Responsible Use',
      'SoundFetch does not host or own third-party audio found through public search results. You are responsible for making sure you have the right or permission to download, convert, or store any audio you choose to process.',
    ].join('\n'),
  },
  {
    id: 'terms',
    label: 'Terms of Use',
    title: 'Terms of Use',
    summary: 'Plain-language rules for using SoundFetch responsibly and safely.',
    updated: DEFAULT_DATE,
    showInFooter: true,
    isBuiltIn: true,
    body: [
      '## 1. Accepting These Terms',
      'By opening or using SoundFetch, you agree to follow these terms. If you do not agree with them, please do not use the service.',
      '',
      '## 2. Acceptable Use',
      'You may use SoundFetch for lawful personal or authorized purposes only. When using the app, you agree not to:',
      '- Download, convert, or share copyrighted material unless you own the rights or have clear permission from the copyright holder.',
      '- Upload harmful, illegal, or malicious files to the converter.',
      '- Attempt to overload, disrupt, bypass security checks, or abuse the server or external audio services.',
      '- Use automated bots or scripts to scrape or spam requests against this app.',
      '',
      '## 3. Your Content and Responsibility',
      'Any file you upload or track you choose to convert is your responsibility. You confirm that you hold the necessary rights or permissions for that audio.',
      '',
      '## 4. Service Availability',
      'SoundFetch relies on server resources and third-party audio sources that may change, slow down, or become unavailable at any time. We do not guarantee uninterrupted access or that every link will convert successfully.',
      '',
      '## 5. Limitation of Liability',
      'SoundFetch is provided "as is" without warranties of any kind. To the fullest extent allowed by law, the operators of this app are not liable for data loss, failed conversions, third-party outages, or damages resulting from your use of the service.',
      '',
      '## 6. Changes to These Terms',
      'We may update these terms when features change. The latest version and update date are always shown at the top of this page.',
    ].join('\n'),
  },
  {
    id: 'privacy',
    label: 'Privacy Policy',
    title: 'Privacy Policy',
    summary: 'We keep things simple: no user accounts, no invasive tracking, and clear control over your files.',
    updated: DEFAULT_DATE,
    showInFooter: true,
    isBuiltIn: true,
    body: [
      '## Information We Do Not Collect',
      'SoundFetch does not require registration, login credentials, payment details, or personal profiles for visitors. We do not sell, rent, or share personal information with data brokers.',
      '',
      '## Data Saved While You Use the App',
      'Only the minimum information needed to run the app is stored:',
      '- Your saved MP3 files, artwork thumbnails, and ID3 tag metadata are stored in the app’s local library folder on the server so you can play, edit, and download them.',
      '- Temporary upload and conversion files are removed automatically once processing finishes or when the server restarts.',
      '- Your theme choice (light or dark mode) is stored locally in your own browser.',
      '',
      '## External Requests',
      'When you search for audio or open a preview link, your server sends a search or media request to external public audio services to return results and streams. Those third-party services operate under their own privacy policies.',
      '',
      '## Deleting Your Files',
      'You can delete any saved MP3 track from the MP3 Library and remove finished or waiting items from the Conversion Queue at any time. Deleting a track removes its file and library entry from the server disk.',
      '',
      '## Security',
      'We restrict file paths, validate uploaded media types, and sanitize file names to help protect your server and downloads. Still, no online service can promise absolute security, so avoid uploading confidential or sensitive personal recordings.',
    ].join('\n'),
  },
  {
    id: 'dmca',
    label: 'Copyright & DMCA',
    title: 'Copyright & DMCA',
    summary: 'We respect the work of artists, podcasters, and creators. Here is how copyright and removal requests are handled.',
    updated: DEFAULT_DATE,
    showInFooter: true,
    isBuiltIn: true,
    body: [
      '## Respect for Creators',
      'Audio recordings, music, podcasts, and videos found through public search belong to their respective creators, labels, or publishers. SoundFetch does not grant any license to copy, redistribute, or publicly perform third-party works.',
      '',
      '## Before You Fetch or Convert',
      'Please make sure you have the legal right to save or convert a track. Common valid uses include:',
      '- Your own original recordings, voice notes, or video projects.',
      '- Audio released in the public domain or under an open license (such as Creative Commons) that permits downloading and reuse.',
      '- Content where the creator or rights holder gave you explicit permission.',
      '',
      '## How to Submit a Takedown Request',
      'If you are a copyright owner (or authorized to act on one’s behalf) and believe content hosted or stored through this instance infringes your copyright, please contact the site administrator with:',
      '- Your name and contact information (email address or mailing address).',
      '- A clear description of the copyrighted work you believe was infringed.',
      '- The exact URL or file reference identifying the material in question.',
      '- A good-faith statement that the use is not authorized by the copyright owner, its agent, or the law.',
      '- A statement that the information in your notice is accurate and that you are authorized to act for the owner.',
      '',
      '## How Requests Are Handled',
      'Upon receiving a valid notice, the administrator of this SoundFetch deployment will promptly review and remove any infringing file stored locally on the server.',
    ].join('\n'),
  },
  {
    id: 'cookies',
    label: 'Cookie Policy',
    title: 'Cookie Policy',
    summary: 'SoundFetch keeps browser storage minimal and transparent.',
    updated: DEFAULT_DATE,
    showInFooter: true,
    isBuiltIn: true,
    body: [
      '## What Browser Storage We Use',
      'SoundFetch uses only essential browser storage to remember basic preferences so the app feels consistent each time you visit:',
      '- Theme preference (soundfetch-theme): remembers whether you selected Light Mode or Dark Mode.',
      '',
      '## What We Do Not Use',
      'SoundFetch does not set:',
      '- Cross-site advertising or retargeting cookies.',
      '- Third-party behavioral tracking pixels.',
      '- Social media profiling cookies.',
      '',
      '## Third-Party Embedded Content',
      'If you choose to open an embedded video preview or click an external link, the third-party website may use its own cookies or storage according to its privacy policy. Embedded previews use privacy-enhanced mode where supported.',
      '',
      '## Managing Your Preferences',
      'You can clear your browser’s site data or local storage at any time in your browser settings. Clearing it will simply reset the theme preference back to the default.',
    ].join('\n'),
  },
  {
    id: 'disclaimer',
    label: 'Disclaimer',
    title: 'Disclaimer',
    summary: 'Important plain-language notes about third-party audio sources, accuracy, and reliability.',
    updated: DEFAULT_DATE,
    showInFooter: true,
    isBuiltIn: true,
    body: [
      '## Third-Party Content',
      'SoundFetch displays search results, metadata, artwork, and links retrieved from independent third-party services. We do not create, verify, endorse, or control that external content.',
      '',
      '## Audio Quality and Availability',
      'Track availability, playback speed, duration accuracy, and conversion success depend on external networks and source formats. Some tracks or live streams may be restricted, unavailable, or fail to convert.',
      '',
      '## No Legal or Professional Advice',
      'The information provided on these legal pages is written in plain language for general clarity and does not constitute formal legal advice. If you deploy SoundFetch publicly for your organization or users, review your policies with a qualified legal professional to match your local laws.',
      '',
      '## No Warranty',
      'This software and service are provided "as is" without any guarantee of uptime, error-free operation, or fitness for a particular purpose. Always keep backups of important audio files you convert.',
    ].join('\n'),
  },
];

const DEFAULT_ARTICLES: CmsArticle[] = [
  {
    id: 'guide-choosing-mp3-bitrate',
    slug: 'choosing-the-right-mp3-bitrate',
    title: 'Choosing the Right MP3 Bitrate (Auto vs 128k–320k)',
    category: 'Audio Guides',
    excerpt: 'Understand when to pick Auto bitrate, 128 kbps for speech, 192 kbps for everyday music, or 320 kbps for lossless sources.',
    coverImageUrl: '',
    author: 'Editorial Team',
    readTime: '3 min read',
    published: true,
    featured: true,
    createdAt: '2026-12-28T08:00:00.000Z',
    updatedAt: '2026-12-28T08:00:00.000Z',
    body: [
      '## Why Bitrate Matters',
      'Bitrate controls how much audio data is stored for every second of music or speech. Higher bitrates preserve more detail, while lower bitrates create smaller files that download faster and use less storage.',
      '',
      '## When to Use Auto',
      'Auto inspects the original audio codec and bitrate before encoding. Lossless files like WAV or FLAC automatically convert to 320 kbps MP3, while lighter streams keep a balanced size without inflating the file unnecessarily.',
      '',
      '## Quick Bitrate Guide',
      '- 128 kbps: Great for podcasts, audiobooks, lectures, and voice notes.',
      '- 192 kbps: Solid everyday quality for streaming-grade music.',
      '- 256 kbps: Crisp detail for headphones and larger collections.',
      '- 320 kbps: Maximum standard MP3 quality for archiving lossless recordings.',
    ].join('\n'),
  },
  {
    id: 'guide-organizing-id3-tags',
    slug: 'organizing-mp3-files-with-id3-tags',
    title: 'Organizing Your MP3 Library with Clean ID3 Tags',
    category: 'Tips',
    excerpt: 'Keep your music player tidy by setting accurate track titles, artists, albums, and genres before downloading a ZIP archive.',
    coverImageUrl: '',
    author: 'Editorial Team',
    readTime: '2 min read',
    published: true,
    featured: false,
    createdAt: '2026-12-27T12:00:00.000Z',
    updatedAt: '2026-12-27T12:00:00.000Z',
    body: [
      '## Why Clean Tags Help',
      'Desktop and mobile music players read ID3v2.3 metadata embedded inside every MP3 file. Clean tags ensure your tracks appear under the right artist and album instead of generic filenames.',
      '',
      '## Best Practices Before Exporting',
      '- Keep track titles free of extra tags like "[Official Audio]" or duplicate channel names.',
      '- Set a consistent Album name for tracks that belong together.',
      '- Add Genre and Year if you sort playlists by style or decade.',
      '- Use Download Selected ZIP in the MP3 Library to grab a whole set at once.',
    ].join('\n'),
  },
];

function cleanStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.replace(/\x00/g, '').trim();
  if (!trimmed) return fallback;
  return Array.from(trimmed).slice(0, maxLen).join('');
}

function cleanBody(val: unknown, maxLen = 40000): string {
  if (typeof val !== 'string') return '';
  return Array.from(val.replace(/\r\n/g, '\n').replace(/\x00/g, '')).slice(0, maxLen).join('').trim();
}

function cleanHttpUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString().slice(0, 1000);
  } catch {
    return '';
  }
}

function slugify(val: string): string {
  return val
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function formatReadableDate(): string {
  return new Date().toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPasswordScrypt(password: string, stored: string): boolean {
  if (!stored || !stored.startsWith('scrypt:')) return false;
  const parts = stored.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function verifyPlainPasswordConstantTime(input: string, expected: string): boolean {
  const a = Buffer.from(input, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB) && a.length === b.length;
}

function defaultStore(): CmsStore {
  return {
    version: 1,
    adminPasswordHash: '',
    siteMeta: { ...DEFAULT_SITE_META },
    features: { ...DEFAULT_FEATURES },
    pages: DEFAULT_PAGES.map((p) => ({ ...p })),
    ads: [],
    articles: DEFAULT_ARTICLES.map((a) => ({ ...a })),
  };
}

function normalizeStore(raw: unknown): CmsStore {
  const base = defaultStore();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<CmsStore>;
  const siteMeta: CmsSiteMeta = {
    siteName: cleanStr(obj.siteMeta?.siteName, 40, DEFAULT_SITE_META.siteName),
    heroTitle: cleanStr(obj.siteMeta?.heroTitle, 120, DEFAULT_SITE_META.heroTitle),
    heroSubtitle: cleanStr(obj.siteMeta?.heroSubtitle, 260, DEFAULT_SITE_META.heroSubtitle),
    contactEmail: cleanStr(obj.siteMeta?.contactEmail, 120, ''),
    announcementText: cleanStr(obj.siteMeta?.announcementText, 240, ''),
  };
  const features: CmsFeatureFlags = {
    batchSearch: typeof obj.features?.batchSearch === 'boolean' ? obj.features.batchSearch : DEFAULT_FEATURES.batchSearch,
    localConverter:
      typeof obj.features?.localConverter === 'boolean' ? obj.features.localConverter : DEFAULT_FEATURES.localConverter,
    zipDownloads:
      typeof obj.features?.zipDownloads === 'boolean' ? obj.features.zipDownloads : DEFAULT_FEATURES.zipDownloads,
    localPlayer: typeof obj.features?.localPlayer === 'boolean' ? obj.features.localPlayer : DEFAULT_FEATURES.localPlayer,
    articlesSection:
      typeof obj.features?.articlesSection === 'boolean' ? obj.features.articlesSection : DEFAULT_FEATURES.articlesSection,
    adsEnabled: typeof obj.features?.adsEnabled === 'boolean' ? obj.features.adsEnabled : DEFAULT_FEATURES.adsEnabled,
    showAnnouncement:
      typeof obj.features?.showAnnouncement === 'boolean'
        ? obj.features.showAnnouncement
        : DEFAULT_FEATURES.showAnnouncement,
  };
  const pages = Array.isArray(obj.pages) && obj.pages.length > 0 ? obj.pages : base.pages;
  const ads = Array.isArray(obj.ads) ? obj.ads : [];
  const articles = Array.isArray(obj.articles) ? obj.articles : base.articles;
  const adminPasswordHash = typeof obj.adminPasswordHash === 'string' ? obj.adminPasswordHash : '';

  return {
    version: 1,
    adminPasswordHash,
    siteMeta,
    features,
    pages,
    ads,
    articles,
  };
}

export function registerCmsRoutes(
  app: Express,
  options: {
    dataDir: string;
    getLibraryStats: () => Promise<{ count: number; totalBytes: number }>;
  }
): void {
  const cmsDbPath = path.resolve(options.dataDir, 'cms.json');
  let lockChain: Promise<void> = Promise.resolve();

  const withCmsLock = async <T>(fn: () => Promise<T>): Promise<T> => {
    const prev = lockChain;
    let release!: () => void;
    lockChain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  };

  const readStore = async (): Promise<CmsStore> => {
    try {
      const content = await fsp.readFile(cmsDbPath, 'utf8');
      return normalizeStore(JSON.parse(content));
    } catch {
      return defaultStore();
    }
  };

  const writeStore = async (store: CmsStore): Promise<void> => {
    await fsp.mkdir(path.dirname(cmsDbPath), { recursive: true });
    const tmpPath = `${cmsDbPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fsp.writeFile(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    await fsp.rename(tmpPath, cmsDbPath);
  };

  // In-memory admin sessions (token -> expiresAtMs)
  const sessions = new Map<string, number>();
  const loginAttempts = new Map<string, { count: number; resetAt: number }>();

  const pruneSessions = () => {
    const now = Date.now();
    for (const [tok, exp] of sessions.entries()) {
      if (exp <= now) sessions.delete(tok);
    }
  };

  const getBearerToken = (req: Request): string => {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) return '';
    return auth.slice(7).trim();
  };

  const isSessionValid = (token: string): boolean => {
    if (!token) return false;
    pruneSessions();
    const exp = sessions.get(token);
    if (!exp || exp <= Date.now()) return false;
    // Slide session expiry forward on activity
    sessions.set(token, Date.now() + SESSION_TTL_MS);
    return true;
  };

  const createSession = (): string => {
    pruneSessions();
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, Date.now() + SESSION_TTL_MS);
    return token;
  };

  const getEnvAdminPassword = (): string => (process.env.ADMIN_PASSWORD || '').trim();

  const getAuthMode = (store: CmsStore): 'env' | 'local' | 'setup' => {
    if (getEnvAdminPassword().length > 0) return 'env';
    if (store.adminPasswordHash.startsWith('scrypt:')) return 'local';
    return 'setup';
  };

  const checkRateLimit = (req: Request): boolean => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const entry = loginAttempts.get(ip);
    if (!entry || entry.resetAt <= now) {
      loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
      return true;
    }
    if (entry.count >= LOGIN_MAX_ATTEMPTS) return false;
    entry.count += 1;
    return true;
  };

  const resetRateLimit = (req: Request): void => {
    loginAttempts.delete(req.ip || 'unknown');
  };

  const requireAdminAuth = (req: Request, res: Response, next: NextFunction): void => {
    const token = getBearerToken(req);
    if (!isSessionValid(token)) {
      res.status(401).json({ error: 'Admin sign-in required.' });
      return;
    }
    next();
  };

  const buildAdminPayload = async (store: CmsStore) => {
    const libStats = await options.getLibraryStats();
    const featureValues = Object.values(store.features);
    const mode = getAuthMode(store);
    return {
      siteMeta: store.siteMeta,
      features: store.features,
      pages: store.pages,
      ads: store.ads,
      articles: store.articles,
      stats: {
        pagesCount: store.pages.length,
        publishedArticlesCount: store.articles.filter((a) => a.published).length,
        draftArticlesCount: store.articles.filter((a) => !a.published).length,
        activeAdsCount: store.ads.filter((a) => a.enabled).length,
        totalAdsCount: store.ads.length,
        enabledFeaturesCount: featureValues.filter(Boolean).length,
        totalFeaturesCount: featureValues.length,
        libraryTracksCount: libStats.count,
        libraryBytes: libStats.totalBytes,
      },
      authMode: mode === 'env' ? 'env' : 'local',
    };
  };

  /* ==================== Public Site Config ==================== */

  app.get('/api/site', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const store = await readStore();
    res.json({
      siteMeta: store.siteMeta,
      features: store.features,
      pages: store.pages,
      ads: store.features.adsEnabled ? store.ads.filter((a) => a.enabled) : [],
      articles: store.features.articlesSection
        ? store.articles
            .filter((a) => a.published)
            .sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || b.updatedAt.localeCompare(a.updatedAt))
        : [],
    });
  });

  /* ==================== Admin Auth ==================== */

  app.get('/api/admin/auth/status', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const store = await readStore();
    const mode = getAuthMode(store);
    const token = getBearerToken(req);
    res.json({
      configured: mode !== 'setup',
      mode,
      authenticated: isSessionValid(token),
    });
  });

  app.post('/api/admin/auth/setup', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = (req.body || {}) as { password?: unknown };
    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Choose a password between 8 and 128 characters.' });
      return;
    }

    const result = await withCmsLock(async () => {
      const store = await readStore();
      if (getAuthMode(store) !== 'setup') {
        return { ok: false as const, status: 409, error: 'Admin password is already configured. Please sign in.' };
      }
      store.adminPasswordHash = hashPasswordScrypt(password);
      await writeStore(store);
      const token = createSession();
      return { ok: true as const, token };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ token: result.token, mode: 'local' });
  });

  app.post('/api/admin/auth/login', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!checkRateLimit(req)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please wait a few minutes and try again.' });
      return;
    }

    const body = (req.body || {}) as { password?: unknown };
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password || password.length > 128) {
      res.status(400).json({ error: 'Enter your admin password.' });
      return;
    }

    const store = await readStore();
    const mode = getAuthMode(store);
    if (mode === 'setup') {
      res.status(409).json({ error: 'Admin password has not been set up yet.' });
      return;
    }

    const envPw = getEnvAdminPassword();
    const valid =
      mode === 'env'
        ? verifyPlainPasswordConstantTime(password, envPw)
        : verifyPasswordScrypt(password, store.adminPasswordHash);

    if (!valid) {
      res.status(401).json({ error: 'Incorrect password.' });
      return;
    }

    resetRateLimit(req);
    const token = createSession();
    res.json({ token, mode });
  });

  app.post('/api/admin/auth/logout', (req, res) => {
    const token = getBearerToken(req);
    if (token) sessions.delete(token);
    res.json({ ok: true });
  });

  app.post('/api/admin/auth/password', requireAdminAuth, async (req, res) => {
    const body = (req.body || {}) as { currentPassword?: unknown; newPassword?: unknown };
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }

    const result = await withCmsLock(async () => {
      const store = await readStore();
      if (getAuthMode(store) === 'env') {
        return {
          ok: false as const,
          status: 400,
          error: 'Password is managed by the ADMIN_PASSWORD environment variable on this server.',
        };
      }
      if (!verifyPasswordScrypt(currentPassword, store.adminPasswordHash)) {
        return { ok: false as const, status: 401, error: 'Current password is incorrect.' };
      }
      store.adminPasswordHash = hashPasswordScrypt(newPassword);
      await writeStore(store);
      return { ok: true as const };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  /* ==================== Protected Admin CMS Routes ==================== */

  app.get('/api/admin/cms', requireAdminAuth, async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const store = await readStore();
    res.json(await buildAdminPayload(store));
  });

  app.put('/api/admin/site-meta', requireAdminAuth, async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const updated = await withCmsLock(async () => {
      const store = await readStore();
      store.siteMeta = {
        siteName: cleanStr(body.siteName, 40, store.siteMeta.siteName),
        heroTitle: cleanStr(body.heroTitle, 120, store.siteMeta.heroTitle),
        heroSubtitle: cleanStr(body.heroSubtitle, 260, store.siteMeta.heroSubtitle),
        contactEmail: cleanStr(body.contactEmail, 120, ''),
        announcementText: cleanStr(body.announcementText, 240, ''),
      };
      await writeStore(store);
      return store;
    });
    res.json(await buildAdminPayload(updated));
  });

  app.put('/api/admin/features', requireAdminAuth, async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const updated = await withCmsLock(async () => {
      const store = await readStore();
      store.features = {
        batchSearch: typeof body.batchSearch === 'boolean' ? body.batchSearch : store.features.batchSearch,
        localConverter: typeof body.localConverter === 'boolean' ? body.localConverter : store.features.localConverter,
        zipDownloads: typeof body.zipDownloads === 'boolean' ? body.zipDownloads : store.features.zipDownloads,
        localPlayer: typeof body.localPlayer === 'boolean' ? body.localPlayer : store.features.localPlayer,
        articlesSection:
          typeof body.articlesSection === 'boolean' ? body.articlesSection : store.features.articlesSection,
        adsEnabled: typeof body.adsEnabled === 'boolean' ? body.adsEnabled : store.features.adsEnabled,
        showAnnouncement:
          typeof body.showAnnouncement === 'boolean' ? body.showAnnouncement : store.features.showAnnouncement,
      };
      await writeStore(store);
      return store;
    });
    res.json(await buildAdminPayload(updated));
  });

  /* ---- Pages CRUD ---- */

  app.post('/api/admin/pages', requireAdminAuth, async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const label = cleanStr(body.label, 40);
    const title = cleanStr(body.title, 120, label);
    const rawId = cleanStr(body.id, 64, label);
    const id = slugify(rawId);
    if (!label || !id || !SLUG_RE.test(id)) {
      res.status(400).json({ error: 'Provide a valid page label and slug (letters, numbers, hyphens).' });
      return;
    }

    const result = await withCmsLock(async () => {
      const store = await readStore();
      if (store.pages.length >= 40) {
        return { ok: false as const, status: 400, error: 'Maximum number of pages reached.' };
      }
      if (store.pages.some((p) => p.id === id)) {
        return { ok: false as const, status: 409, error: 'A page with that slug already exists.' };
      }
      const page: CmsPage = {
        id,
        label,
        title: title || label,
        summary: cleanStr(body.summary, 320, ''),
        updated: cleanStr(body.updated, 40, formatReadableDate()),
        body: cleanBody(body.body),
        showInFooter: typeof body.showInFooter === 'boolean' ? body.showInFooter : true,
        isBuiltIn: false,
      };
      store.pages.push(page);
      await writeStore(store);
      return { ok: true as const, store };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(await buildAdminPayload(result.store));
  });

  app.put('/api/admin/pages/:id', requireAdminAuth, async (req, res) => {
    const pageId = req.params.id;
    const body = (req.body || {}) as Record<string, unknown>;
    const result = await withCmsLock(async () => {
      const store = await readStore();
      const idx = store.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) {
        return { ok: false as const, status: 404, error: 'Page not found.' };
      }
      const existing = store.pages[idx];
      store.pages[idx] = {
        ...existing,
        label: cleanStr(body.label, 40, existing.label),
        title: cleanStr(body.title, 120, existing.title),
        summary: typeof body.summary === 'string' ? cleanStr(body.summary, 320, '') : existing.summary,
        updated: formatReadableDate(),
        body: typeof body.body === 'string' ? cleanBody(body.body) : existing.body,
        showInFooter: typeof body.showInFooter === 'boolean' ? body.showInFooter : existing.showInFooter,
      };
      await writeStore(store);
      return { ok: true as const, store };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(await buildAdminPayload(result.store));
  });

  app.delete('/api/admin/pages/:id', requireAdminAuth, async (req, res) => {
    const pageId = req.params.id;
    const result = await withCmsLock(async () => {
      const store = await readStore();
      const target = store.pages.find((p) => p.id === pageId);
      if (!target) {
        return { ok: false as const, status: 404, error: 'Page not found.' };
      }
      if (target.isBuiltIn) {
        return {
          ok: false as const,
          status: 400,
          error: 'Built-in legal pages cannot be deleted. You can edit them or hide them from the footer.',
        };
      }
      store.pages = store.pages.filter((p) => p.id !== pageId);
      await writeStore(store);
      return { ok: true as const, store };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(await buildAdminPayload(result.store));
  });

  /* ---- Ads CRUD ---- */

  app.post('/api/admin/ads', requireAdminAuth, async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const title = cleanStr(body.title, 100);
    if (!title) {
      res.status(400).json({ error: 'Ad title is required.' });
      return;
    }
    const placement = typeof body.placement === 'string' && VALID_PLACEMENTS.has(body.placement as CmsAdPlacement)
      ? (body.placement as CmsAdPlacement)
      : 'home_top';
    const style = typeof body.style === 'string' && VALID_AD_STYLES.has(body.style as CmsAdStyle)
      ? (body.style as CmsAdStyle)
      : 'card';
    const rawTarget = typeof body.targetUrl === 'string' ? body.targetUrl.trim() : '';
    const targetUrl = rawTarget ? cleanHttpUrl(rawTarget) : '';
    if (rawTarget && !targetUrl) {
      res.status(400).json({ error: 'Target URL must start with https:// or http://.' });
      return;
    }
    const rawImage = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    const imageUrl = rawImage ? cleanHttpUrl(rawImage) : '';
    if (rawImage && !imageUrl) {
      res.status(400).json({ error: 'Image URL must start with https:// or http://.' });
      return;
    }

    const result = await withCmsLock(async () => {
      const store = await readStore();
      if (store.ads.length >= 50) {
        return { ok: false as const, status: 400, error: 'Maximum number of ads reached.' };
      }
      const now = new Date().toISOString();
      const ad: CmsAd = {
        id: crypto.randomUUID(),
        title,
        description: cleanStr(body.description, 220, ''),
        ctaText: cleanStr(body.ctaText, 32, 'Learn more'),
        targetUrl,
        imageUrl,
        label: cleanStr(body.label, 24, 'Sponsored'),
        placement,
        style,
        enabled: typeof body.enabled === 'boolean' ? body.enabled : true,
        createdAt: now,
        updatedAt: now,
      };
      store.ads.unshift(ad);
      await writeStore(store);
      return { ok: true as const, store };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(await buildAdminPayload(result.store));
  });

  app.put('/api/admin/ads/:id', requireAdminAuth, async (req, res) => {
    const adId = req.params.id;
    const body = (req.body || {}) as Record<string, unknown>;

    if (typeof body.targetUrl === 'string' && body.targetUrl.trim() && !cleanHttpUrl(body.targetUrl)) {
      res.status(400).json({ error: 'Target URL must start with https:// or http://.' });
      return;
    }
    if (typeof body.imageUrl === 'string' && body.imageUrl.trim() && !cleanHttpUrl(body.imageUrl)) {
      res.status(400).json({ error: 'Image URL must start with https:// or http://.' });
      return;
    }

    const result = await withCmsLock(async () => {
      const store = await readStore();
      const idx = store.ads.findIndex((a) => a.id === adId);
      if (idx === -1) {
        return { ok: false as const, status: 404, error: 'Ad not found.' };
      }
      const existing = store.ads[idx];
      store.ads[idx] = {
        ...existing,
        title: cleanStr(body.title, 100, existing.title),
        description: typeof body.description === 'string' ? cleanStr(body.description, 220, '') : existing.description,
        ctaText: typeof body.ctaText === 'string' ? cleanStr(body.ctaText, 32, 'Learn more') : existing.ctaText,
        targetUrl: typeof body.targetUrl === 'string' ? cleanHttpUrl(body.targetUrl) : existing.targetUrl,
        imageUrl: typeof body.imageUrl === 'string' ? cleanHttpUrl(body.imageUrl) : existing.imageUrl,
        label: typeof body.label === 'string' ? cleanStr(body.label, 24, 'Sponsored') : existing.label,
        placement:
          typeof body.placement === 'string' && VALID_PLACEMENTS.has(body.placement as CmsAdPlacement)
            ? (body.placement as CmsAdPlacement)
            : existing.placement,
        style:
          typeof body.style === 'string' && VALID_AD_STYLES.has(body.style as CmsAdStyle)
            ? (body.style as CmsAdStyle)
            : existing.style,
        enabled: typeof body.enabled === 'boolean' ? body.enabled : existing.enabled,
        updatedAt: new Date().toISOString(),
      };
      await writeStore(store);
      return { ok: true as const, store };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(await buildAdminPayload(result.store));
  });

  app.delete('/api/admin/ads/:id', requireAdminAuth, async (req, res) => {
    const adId = req.params.id;
    const updated = await withCmsLock(async () => {
      const store = await readStore();
      store.ads = store.ads.filter((a) => a.id !== adId);
      await writeStore(store);
      return store;
    });
    res.json(await buildAdminPayload(updated));
  });

  /* ---- Articles CRUD ---- */

  app.post('/api/admin/articles', requireAdminAuth, async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const title = cleanStr(body.title, 160);
    if (!title) {
      res.status(400).json({ error: 'Article title is required.' });
      return;
    }
    const rawCover = typeof body.coverImageUrl === 'string' ? body.coverImageUrl.trim() : '';
    const coverImageUrl = rawCover ? cleanHttpUrl(rawCover) : '';
    if (rawCover && !coverImageUrl) {
      res.status(400).json({ error: 'Cover image URL must start with https:// or http://.' });
      return;
    }

    const result = await withCmsLock(async () => {
      const store = await readStore();
      if (store.articles.length >= 200) {
        return { ok: false as const, status: 400, error: 'Maximum number of articles reached.' };
      }
      const baseSlug = slugify(typeof body.slug === 'string' && body.slug.trim() ? body.slug : title) || 'article';
      let slug = baseSlug;
      let suffix = 2;
      while (store.articles.some((a) => a.slug === slug)) {
        slug = `${baseSlug.slice(0, 58)}-${suffix}`;
        suffix += 1;
      }
      const now = new Date().toISOString();
      const article: CmsArticle = {
        id: crypto.randomUUID(),
        slug,
        title,
        category: cleanStr(body.category, 40, 'General'),
        excerpt: cleanStr(body.excerpt, 320, ''),
        body: cleanBody(body.body),
        coverImageUrl,
        author: cleanStr(body.author, 60, 'Editorial Team'),
        readTime: cleanStr(body.readTime, 24, '3 min read'),
        published: typeof body.published === 'boolean' ? body.published : true,
        featured: typeof body.featured === 'boolean' ? body.featured : false,
        createdAt: now,
        updatedAt: now,
      };
      store.articles.unshift(article);
      await writeStore(store);
      return { ok: true as const, store };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(await buildAdminPayload(result.store));
  });

  app.put('/api/admin/articles/:id', requireAdminAuth, async (req, res) => {
    const articleId = req.params.id;
    const body = (req.body || {}) as Record<string, unknown>;
    if (typeof body.coverImageUrl === 'string' && body.coverImageUrl.trim() && !cleanHttpUrl(body.coverImageUrl)) {
      res.status(400).json({ error: 'Cover image URL must start with https:// or http://.' });
      return;
    }

    const result = await withCmsLock(async () => {
      const store = await readStore();
      const idx = store.articles.findIndex((a) => a.id === articleId);
      if (idx === -1) {
        return { ok: false as const, status: 404, error: 'Article not found.' };
      }
      const existing = store.articles[idx];
      let nextSlug = existing.slug;
      if (typeof body.slug === 'string' && body.slug.trim()) {
        const candidate = slugify(body.slug);
        if (candidate && candidate !== existing.slug) {
          if (store.articles.some((a, i) => i !== idx && a.slug === candidate)) {
            return { ok: false as const, status: 409, error: 'Another article already uses that slug.' };
          }
          nextSlug = candidate;
        }
      }
      store.articles[idx] = {
        ...existing,
        slug: nextSlug,
        title: cleanStr(body.title, 160, existing.title),
        category: typeof body.category === 'string' ? cleanStr(body.category, 40, 'General') : existing.category,
        excerpt: typeof body.excerpt === 'string' ? cleanStr(body.excerpt, 320, '') : existing.excerpt,
        body: typeof body.body === 'string' ? cleanBody(body.body) : existing.body,
        coverImageUrl:
          typeof body.coverImageUrl === 'string' ? cleanHttpUrl(body.coverImageUrl) : existing.coverImageUrl,
        author: typeof body.author === 'string' ? cleanStr(body.author, 60, 'Editorial Team') : existing.author,
        readTime: typeof body.readTime === 'string' ? cleanStr(body.readTime, 24, '3 min read') : existing.readTime,
        published: typeof body.published === 'boolean' ? body.published : existing.published,
        featured: typeof body.featured === 'boolean' ? body.featured : existing.featured,
        updatedAt: new Date().toISOString(),
      };
      await writeStore(store);
      return { ok: true as const, store };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(await buildAdminPayload(result.store));
  });

  app.delete('/api/admin/articles/:id', requireAdminAuth, async (req, res) => {
    const articleId = req.params.id;
    const updated = await withCmsLock(async () => {
      const store = await readStore();
      store.articles = store.articles.filter((a) => a.id !== articleId);
      await writeStore(store);
      return store;
    });
    res.json(await buildAdminPayload(updated));
  });
}
