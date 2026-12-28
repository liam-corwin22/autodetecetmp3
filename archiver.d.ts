declare module 'archiver' {
  import type { Transform } from 'node:stream';

  export interface ZipArchiveOptions {
    store?: boolean;
    comment?: string;
    forceLocalTime?: boolean;
    forceZip64?: boolean;
    zlib?: {
      level?: number;
    };
  }

  export interface ArchiverError extends Error {
    code?: string;
    data?: unknown;
  }

  export class ZipArchive extends Transform {
    constructor(options?: ZipArchiveOptions);
    file(filepath: string, data: { name: string }): this;
    abort(): this;
    finalize(): Promise<void>;
    pointer(): number;
  }
}
