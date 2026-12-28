# Deploying SoundFetch to Coolify (via GitHub)

This repository is pre-configured for **Coolify** using Docker, with **`ffmpeg`**, **`python3`**, and **`yt-dlp`** installed automatically during the image build. YouTube audio extraction uses a 3-engine fallback chain (**`yt-dlp`** → **`@distube/ytdl-core`** → **`youtubei.js`**), then converts to MP3 with **`ffmpeg`** and embeds ID3v2 tags with **`node-id3`**.

## Option 1: Dockerfile Build Pack (Recommended)

1. Push this repository to **GitHub**.
2. In Coolify, click **+ New Resource** → **Public/Private Repository (GitHub)**.
3. Select your repository and branch.
4. Set **Build Pack** to **Dockerfile** (Coolify auto-detects `/Dockerfile`).
5. Under **Network**:
   - **Ports Exposes**: `3000`
   - Assign your domain (Coolify handles HTTPS automatically via Traefik).
6. Under **Storages** (so your saved MP3 library survives redeploys):
   - Add a persistent volume mounted at **`/app/data`**.
7. Under **Environment Variables** (optional — defaults already work):
   - `PORT=3000`
   - `DATA_DIR=/app/data`
   - `YT_DLP_PATH=/usr/local/bin/yt-dlp`
   - `YOUTUBE_COOKIE=` *(optional — leave blank unless needed)*
8. Under **Health Check**:
   - Enabled, Path: **`/api/health`**, Port: **`3000`**.
9. Click **Deploy**.

## Option 2: Docker Compose Build Pack

1. Set **Build Pack** to **Docker Compose** (Coolify reads `/docker-compose.yml`).
2. Assign your domain to the `soundfetch` service on port `3000`.
3. Click **Deploy**.

## Verify Deployment

Visit `https://<your-domain>/api/health` — you should see:

```json
{
  "ok": true,
  "ffmpeg": true,
  "ytDlp": true,
  "youtubeEngines": {
    "ytDlp": true,
    "ytdlCore": true,
    "youtubeiJs": true
  },
  "youtubeCookieConfigured": false
}
```
