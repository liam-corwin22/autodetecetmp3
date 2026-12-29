export type AudioSource = 'audius' | 'archive' | 'nozika' | 'hearthis' | 'ccmixter' | 'podcast' | 'librivox' | 'youtube' | 'upload';
export type SearchSourceFilter = 'all' | 'audius' | 'archive' | 'nozika' | 'hearthis' | 'ccmixter' | 'podcast' | 'librivox' | 'youtube';
export type SearchMode = 'single' | 'batch';
export type NumericBitrate = 128 | 192 | 256 | 320;
export type BitrateOption = 'auto' | NumericBitrate;
export type SampleRateOption = 44100 | 48000;
export type ActiveView = 'search' | 'queue' | 'library' | 'convert' | 'articles' | 'admin';
export type BuiltInLegalPageId = 'about' | 'terms' | 'privacy' | 'dmca' | 'cookies' | 'disclaimer';
export type LegalPageId = BuiltInLegalPageId | (string & {});
export type LibrarySort = 'newest' | 'title' | 'duration' | 'size';

export interface SearchResult {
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

export interface NozikaTrackItem {
  index: number;
  title: string;
  artist: string;
  album: string;
  genre: string;
  filename: string;
  previewUrl: string;
  downloadUrl: string;
}

export interface NozikaAlbumDetail {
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

export interface ArchiveTrackItem {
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

export interface ArchiveItemDetail {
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

export interface YouTubeInfo {
  videoId: string;
  title: string;
  author: string;
  durationSec: number;
  durationText: string;
  views: number;
  ago: string;
  thumbnail: string;
  url: string;
  directExtractionNote: string;
  youtubeCookieConfigured: boolean;
  ytDlpAvailable?: boolean;
  isLive?: boolean;
}

export interface BatchSearchItem {
  query: string;
  type: 'youtube_url' | 'text_search';
  youtubeInfo?: YouTubeInfo;
  results: SearchResult[];
  error?: string;
}

export interface LibraryTrack {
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

export type JobStatus = 'queued' | 'fetching' | 'converting' | 'tagging' | 'completed' | 'failed';

export interface ConversionJob {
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

export interface PlayerTrack {
  id: string;
  title: string;
  artist: string;
  thumbnail: string;
  streamUrl: string;
  durationSec: number;
  source: AudioSource;
  sourceDisplay?: string;
  bitrate?: number;
  isLibraryTrack: boolean;
  isLocalFile?: boolean;
  downloadUrl?: string;
  sourceResult?: SearchResult;
}

export interface HealthStatus {
  ok: boolean;
  ffmpeg: boolean;
  ytDlp?: boolean;
  youtubeCookieConfigured: boolean;
}

export interface LibraryResponse {
  tracks: LibraryTrack[];
  totalCount: number;
  totalBytes: number;
  maxBytes?: number;
}

export type RepeatMode = 'off' | 'all' | 'one';

export interface LibraryPlaylist {
  id: string;
  name: string;
  description: string;
  trackIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LibraryCollections {
  likedIds: string[];
  playlists: LibraryPlaylist[];
}

/* ==================== CMS & Admin Types ==================== */

export interface CmsPage {
  id: string;
  label: string;
  title: string;
  summary: string;
  updated: string;
  body: string;
  showInFooter: boolean;
  isBuiltIn?: boolean;
}

export interface CmsFeatureFlags {
  batchSearch: boolean;
  localConverter: boolean;
  zipDownloads: boolean;
  localPlayer: boolean;
  articlesSection: boolean;
  adsEnabled: boolean;
  showAnnouncement: boolean;
}

export interface CmsSiteMeta {
  siteName: string;
  heroTitle: string;
  heroSubtitle: string;
  contactEmail: string;
  announcementText: string;
}

export type CmsAdPlacement = 'home_top' | 'home_mid' | 'articles_top' | 'footer_banner';
export type CmsAdStyle = 'subtle' | 'card' | 'accent';

export interface CmsAd {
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

export interface CmsArticle {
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

export interface PublicSiteConfig {
  siteMeta: CmsSiteMeta;
  features: CmsFeatureFlags;
  pages: CmsPage[];
  ads: CmsAd[];
  articles: CmsArticle[];
}

export interface AdminCmsData {
  siteMeta: CmsSiteMeta;
  features: CmsFeatureFlags;
  pages: CmsPage[];
  ads: CmsAd[];
  articles: CmsArticle[];
  stats: {
    pagesCount: number;
    publishedArticlesCount: number;
    draftArticlesCount: number;
    activeAdsCount: number;
    totalAdsCount: number;
    enabledFeaturesCount: number;
    totalFeaturesCount: number;
    libraryTracksCount: number;
    libraryBytes: number;
  };
  authMode: 'env' | 'local';
}

export interface AdminAuthStatus {
  configured: boolean;
  mode: 'env' | 'local' | 'setup';
  authenticated: boolean;
}

