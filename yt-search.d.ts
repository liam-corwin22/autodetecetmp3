declare module 'yt-search' {
  export interface YtSearchVideo {
    videoId: string;
    title: string;
    author?: { name?: string };
    seconds?: number;
    timestamp?: string;
    thumbnail?: string;
    views?: number;
    ago?: string;
  }

  export interface YtSearchResult {
    videos: YtSearchVideo[];
  }

  function yts(query: string): Promise<YtSearchResult>;
  function yts(opts: { videoId: string }): Promise<YtSearchVideo>;
  export default yts;
}
