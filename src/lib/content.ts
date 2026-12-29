export type ContentBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[] };

/**
 * Converts simple plain text into safe structured blocks rendered with React JSX
 * (no raw HTML injection). Supported syntax:
 *   ## Section Heading
 *   - Bullet item
 *   Blank line separates paragraphs.
 */
export function parseContentBlocks(raw: string): ContentBlock[] {
  const lines = (raw || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: ContentBlock[] = [];
  let paragraphLines: string[] = [];
  let listItems: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      const text = paragraphLines.join(' ').trim();
      if (text) blocks.push({ type: 'paragraph', text });
      paragraphLines = [];
    }
  };

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ type: 'list', items: listItems });
      listItems = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }

    if (trimmed.startsWith('## ')) {
      flushParagraph();
      flushList();
      const text = trimmed.slice(3).trim();
      if (text) blocks.push({ type: 'heading', text });
      continue;
    }

    if (trimmed.startsWith('# ')) {
      flushParagraph();
      flushList();
      const text = trimmed.slice(2).trim();
      if (text) blocks.push({ type: 'heading', text });
      continue;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      flushParagraph();
      const item = trimmed.slice(2).trim();
      if (item) listItems.push(item);
      continue;
    }

    flushList();
    paragraphLines.push(trimmed);
  }

  flushParagraph();
  flushList();
  return blocks;
}

/**
 * Validates that a dynamic URL uses only http: or https: schemes, blocking
 * javascript:, data:, vbscript:, or other unsafe protocols.
 */
export function isSafeHttpUrl(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function slugifyText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}
