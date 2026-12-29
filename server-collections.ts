import type { Express } from 'express';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export interface LibraryPlaylist {
  id: string;
  name: string;
  description: string;
  trackIds: string[];
  createdAt: string;
  updatedAt: string;
}

interface CollectionsStore {
  version: number;
  likedIds: string[];
  playlists: LibraryPlaylist[];
}

const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const MAX_PLAYLISTS = 100;
const MAX_TRACKS_PER_PLAYLIST = 500;
const MAX_LIKED = 5000;

function cleanStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.replace(/[\x00-\x1f\x7f]/g, ' ').trim();
  if (!trimmed) return fallback;
  return Array.from(trimmed).slice(0, maxLen).join('');
}

function defaultCollections(): CollectionsStore {
  return { version: 1, likedIds: [], playlists: [] };
}

function normalizeCollections(raw: unknown): CollectionsStore {
  if (!raw || typeof raw !== 'object') return defaultCollections();
  const obj = raw as Partial<CollectionsStore>;
  const likedIds = Array.isArray(obj.likedIds)
    ? Array.from(new Set(obj.likedIds.filter((id): id is string => typeof id === 'string' && UUID_RE.test(id)))).slice(
        0,
        MAX_LIKED
      )
    : [];
  const playlists: LibraryPlaylist[] = [];
  if (Array.isArray(obj.playlists)) {
    for (const p of obj.playlists) {
      if (!p || typeof p !== 'object') continue;
      if (typeof p.id !== 'string' || !UUID_RE.test(p.id)) continue;
      const name = cleanStr(p.name, 80);
      if (!name) continue;
      const trackIds = Array.isArray(p.trackIds)
        ? Array.from(new Set(p.trackIds.filter((id): id is string => typeof id === 'string' && UUID_RE.test(id)))).slice(
            0,
            MAX_TRACKS_PER_PLAYLIST
          )
        : [];
      playlists.push({
        id: p.id,
        name,
        description: cleanStr(p.description, 240, ''),
        trackIds,
        createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
        updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString(),
      });
      if (playlists.length >= MAX_PLAYLISTS) break;
    }
  }
  return { version: 1, likedIds, playlists };
}

export function registerCollectionRoutes(
  app: Express,
  options: {
    dataDir: string;
    getValidTrackIds: () => Promise<Set<string>>;
  }
): void {
  const dbPath = path.resolve(options.dataDir, 'library-collections.json');
  let lockChain: Promise<void> = Promise.resolve();

  const withLock = async <T>(fn: () => Promise<T>): Promise<T> => {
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

  const readStore = async (): Promise<CollectionsStore> => {
    try {
      const content = await fsp.readFile(dbPath, 'utf8');
      return normalizeCollections(JSON.parse(content));
    } catch {
      return defaultCollections();
    }
  };

  const writeStore = async (store: CollectionsStore): Promise<void> => {
    await fsp.mkdir(path.dirname(dbPath), { recursive: true });
    const tmpPath = `${dbPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fsp.writeFile(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    await fsp.rename(tmpPath, dbPath);
  };

  const pruneAgainstLibrary = async (store: CollectionsStore): Promise<{ store: CollectionsStore; changed: boolean }> => {
    const validIds = await options.getValidTrackIds();
    const nextLiked = store.likedIds.filter((id) => validIds.has(id));
    let changed = nextLiked.length !== store.likedIds.length;
    const nextPlaylists = store.playlists.map((p) => {
      const filtered = p.trackIds.filter((id) => validIds.has(id));
      if (filtered.length !== p.trackIds.length) {
        changed = true;
        return { ...p, trackIds: filtered };
      }
      return p;
    });
    return { store: { ...store, likedIds: nextLiked, playlists: nextPlaylists }, changed };
  };

  const respondCollections = async (store: CollectionsStore) => {
    const pruned = await pruneAgainstLibrary(store);
    if (pruned.changed) {
      await writeStore(pruned.store);
    }
    return {
      likedIds: pruned.store.likedIds,
      playlists: pruned.store.playlists,
    };
  };

  app.get('/api/library/collections', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = await withLock(async () => {
      const store = await readStore();
      return respondCollections(store);
    });
    res.json(result);
  });

  app.put('/api/library/likes/:trackId', async (req, res) => {
    const trackId = req.params.trackId;
    if (!UUID_RE.test(trackId)) {
      res.status(400).json({ error: 'Invalid track ID.' });
      return;
    }
    const body = (req.body || {}) as { liked?: unknown };
    const result = await withLock(async () => {
      const validIds = await options.getValidTrackIds();
      if (!validIds.has(trackId)) {
        return { status: 404 as const, payload: { error: 'Track not found in library.' } };
      }
      const store = await readStore();
      const exists = store.likedIds.includes(trackId);
      const wantLiked = typeof body.liked === 'boolean' ? body.liked : !exists;
      if (wantLiked && !exists) {
        if (store.likedIds.length >= MAX_LIKED) {
          return { status: 400 as const, payload: { error: 'Maximum liked tracks reached.' } };
        }
        store.likedIds.unshift(trackId);
      } else if (!wantLiked && exists) {
        store.likedIds = store.likedIds.filter((id) => id !== trackId);
      }
      await writeStore(store);
      return { status: 200 as const, payload: await respondCollections(store) };
    });
    res.status(result.status).json(result.payload);
  });

  app.post('/api/library/likes/batch', async (req, res) => {
    const body = (req.body || {}) as { trackIds?: unknown; liked?: unknown };
    const liked = body.liked !== false;
    const rawIds = Array.isArray(body.trackIds)
      ? body.trackIds.filter((id): id is string => typeof id === 'string' && UUID_RE.test(id)).slice(0, 500)
      : [];
    if (rawIds.length === 0) {
      res.status(400).json({ error: 'Select at least one track.' });
      return;
    }

    const payload = await withLock(async () => {
      const validIds = await options.getValidTrackIds();
      const filtered = rawIds.filter((id) => validIds.has(id));
      const store = await readStore();
      if (liked) {
        const set = new Set(store.likedIds);
        for (const id of filtered) {
          if (!set.has(id)) {
            set.add(id);
            store.likedIds.unshift(id);
          }
        }
        store.likedIds = store.likedIds.slice(0, MAX_LIKED);
      } else {
        const removeSet = new Set(filtered);
        store.likedIds = store.likedIds.filter((id) => !removeSet.has(id));
      }
      await writeStore(store);
      return respondCollections(store);
    });
    res.json(payload);
  });

  app.post('/api/library/playlists', async (req, res) => {
    const body = (req.body || {}) as { name?: unknown; description?: unknown; trackIds?: unknown };
    const name = cleanStr(body.name, 80);
    if (!name) {
      res.status(400).json({ error: 'Playlist name is required.' });
      return;
    }
    const description = cleanStr(body.description, 240, '');
    const initialTrackIds = Array.isArray(body.trackIds)
      ? Array.from(new Set(body.trackIds.filter((id): id is string => typeof id === 'string' && UUID_RE.test(id)))).slice(
          0,
          MAX_TRACKS_PER_PLAYLIST
        )
      : [];

    const result = await withLock(async () => {
      const store = await readStore();
      if (store.playlists.length >= MAX_PLAYLISTS) {
        return { status: 400 as const, payload: { error: 'Maximum number of playlists reached.' } };
      }
      const validIds = await options.getValidTrackIds();
      const now = new Date().toISOString();
      const playlist: LibraryPlaylist = {
        id: crypto.randomUUID(),
        name,
        description,
        trackIds: initialTrackIds.filter((id) => validIds.has(id)),
        createdAt: now,
        updatedAt: now,
      };
      store.playlists.unshift(playlist);
      await writeStore(store);
      const collections = await respondCollections(store);
      return { status: 201 as const, payload: { ...collections, createdPlaylistId: playlist.id } };
    });
    res.status(result.status).json(result.payload);
  });

  app.patch('/api/library/playlists/:id', async (req, res) => {
    const id = req.params.id;
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid playlist ID.' });
      return;
    }
    const body = (req.body || {}) as { name?: unknown; description?: unknown };
    const result = await withLock(async () => {
      const store = await readStore();
      const idx = store.playlists.findIndex((p) => p.id === id);
      if (idx === -1) {
        return { status: 404 as const, payload: { error: 'Playlist not found.' } };
      }
      const existing = store.playlists[idx];
      const nextName = typeof body.name === 'string' ? cleanStr(body.name, 80) : existing.name;
      if (!nextName) {
        return { status: 400 as const, payload: { error: 'Playlist name cannot be empty.' } };
      }
      store.playlists[idx] = {
        ...existing,
        name: nextName,
        description: typeof body.description === 'string' ? cleanStr(body.description, 240, '') : existing.description,
        updatedAt: new Date().toISOString(),
      };
      await writeStore(store);
      return { status: 200 as const, payload: await respondCollections(store) };
    });
    res.status(result.status).json(result.payload);
  });

  app.delete('/api/library/playlists/:id', async (req, res) => {
    const id = req.params.id;
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid playlist ID.' });
      return;
    }
    const payload = await withLock(async () => {
      const store = await readStore();
      store.playlists = store.playlists.filter((p) => p.id !== id);
      await writeStore(store);
      return respondCollections(store);
    });
    res.json(payload);
  });

  app.post('/api/library/playlists/:id/tracks', async (req, res) => {
    const id = req.params.id;
    if (!UUID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid playlist ID.' });
      return;
    }
    const body = (req.body || {}) as { trackIds?: unknown };
    const rawIds = Array.isArray(body.trackIds)
      ? body.trackIds.filter((tid): tid is string => typeof tid === 'string' && UUID_RE.test(tid)).slice(0, 500)
      : [];
    if (rawIds.length === 0) {
      res.status(400).json({ error: 'Select at least one track to add.' });
      return;
    }

    const result = await withLock(async () => {
      const store = await readStore();
      const idx = store.playlists.findIndex((p) => p.id === id);
      if (idx === -1) {
        return { status: 404 as const, payload: { error: 'Playlist not found.' } };
      }
      const validIds = await options.getValidTrackIds();
      const existing = store.playlists[idx];
      const merged = new Set(existing.trackIds);
      for (const tid of rawIds) {
        if (validIds.has(tid)) merged.add(tid);
      }
      store.playlists[idx] = {
        ...existing,
        trackIds: Array.from(merged).slice(0, MAX_TRACKS_PER_PLAYLIST),
        updatedAt: new Date().toISOString(),
      };
      await writeStore(store);
      return { status: 200 as const, payload: await respondCollections(store) };
    });
    res.status(result.status).json(result.payload);
  });

  app.delete('/api/library/playlists/:id/tracks/:trackId', async (req, res) => {
    const { id, trackId } = req.params;
    if (!UUID_RE.test(id) || !UUID_RE.test(trackId)) {
      res.status(400).json({ error: 'Invalid playlist or track ID.' });
      return;
    }
    const result = await withLock(async () => {
      const store = await readStore();
      const idx = store.playlists.findIndex((p) => p.id === id);
      if (idx === -1) {
        return { status: 404 as const, payload: { error: 'Playlist not found.' } };
      }
      const existing = store.playlists[idx];
      store.playlists[idx] = {
        ...existing,
        trackIds: existing.trackIds.filter((tid) => tid !== trackId),
        updatedAt: new Date().toISOString(),
      };
      await writeStore(store);
      return { status: 200 as const, payload: await respondCollections(store) };
    });
    res.status(result.status).json(result.payload);
  });
}
