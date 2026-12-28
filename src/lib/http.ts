function describeHttpFallback(status: number, fallback: string): string {
  if (status === 413) return 'File is too large for the server upload limit.';
  if (status === 502 || status === 503 || status === 504) {
    return 'The server is temporarily unavailable or timed out. Please try again in a moment.';
  }
  if (status === 404) return 'The requested service endpoint was not found.';
  return fallback;
}

export function parseJsonText<T>(
  text: string,
  status: number,
  fallback = 'Server returned an unexpected response.'
): T {
  const trimmed = text.trim();
  if (!trimmed || trimmed.startsWith('<')) {
    throw new Error(describeHttpFallback(status, fallback));
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new Error(describeHttpFallback(status, fallback));
  }
}

export async function readJsonResponse<T>(
  res: Response,
  fallback = 'Server returned an unexpected response.'
): Promise<T> {
  const text = await res.text();
  return parseJsonText<T>(text, res.status, fallback);
}

export async function downloadTracksZip(opts: { all?: boolean; ids?: string[] }): Promise<void> {
  const uniqueIds = Array.from(new Set((opts.ids || []).filter(Boolean)));
  if (!opts.all && uniqueIds.length === 0) {
    throw new Error('Select at least one MP3 track to download as ZIP.');
  }

  // Use native streaming GET download for all tracks or selections up to 40 IDs
  if (opts.all || uniqueIds.length <= 40) {
    const params = new URLSearchParams();
    if (opts.all) {
      params.set('all', '1');
    } else {
      params.set('ids', uniqueIds.join(','));
    }
    const url = `/api/library/download-zip?${params.toString()}`;
    const link = document.createElement('a');
    link.href = url;
    link.download = '';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return;
  }

  // Fallback to POST for very large selections (> 40 IDs) so URLs stay short
  const res = await fetch('/api/library/download-zip', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: uniqueIds }),
  });
  if (!res.ok) {
    const data = await readJsonResponse<{ error?: string }>(res, 'Could not create ZIP download.');
    throw new Error(data.error || 'Could not create ZIP download.');
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `soundfetch-mp3s-${uniqueIds.length}.zip`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
