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
