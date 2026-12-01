import type { Note, SortOrder } from '../model/types';
import { firstMeaningfulLine, stripMarkdown } from '../markdown/title';

/** Pinned first (FR-013), then by the chosen order (FR-012). Ties break by id for stability. */
export function compareNotes(
  a: Pick<Note, 'pinned' | 'modifiedAt' | 'createdAt' | 'title' | 'id'>,
  b: Pick<Note, 'pinned' | 'modifiedAt' | 'createdAt' | 'title' | 'id'>,
  sort: SortOrder,
): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  const c =
    sort === 'modified'
      ? b.modifiedAt - a.modifiedAt
      : sort === 'created'
        ? b.createdAt - a.createdAt
        : a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
  return c || a.id - b.id;
}

/** A one-line preview: the body text after the first meaningful line, Markdown stripped. */
export function snippetOf(body: string, max = 140): string {
  const first = firstMeaningfulLine(body);
  const lines = body
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => stripMarkdown(l).trim())
    .filter((l) => l.length > 0);
  const idx = lines.indexOf(first);
  const rest = (idx >= 0 ? lines.slice(idx + 1) : lines).join(' ');
  return Array.from(rest).slice(0, max).join('');
}
