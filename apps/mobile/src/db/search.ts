/**
 * Full-text search over notes (T069, FR-030). FTS5 prefix query, ranked by bm25 with the title
 * weighted higher than the body; trashed notes are not in the index.
 */
import type { Database } from './Database';

export interface SearchHit {
  id: number;
  path: string;
  title: string;
  /** Snippet with matches wrapped in \u0001 … \u0002 for highlighting. */
  snippet: string;
}

/** Turns user input into a safe FTS5 query: each word becomes a quoted prefix term. */
export function toFtsQuery(input: string): string | null {
  const words = input
    .normalize('NFC')
    .split(/\s+/)
    .map((w) => w.replace(/"/g, ''))
    .filter((w) => w.length > 0);
  if (words.length === 0) return null;
  return words.map((w) => `"${w}"*`).join(' ');
}

export async function searchNotes(db: Database, input: string, limit = 50): Promise<SearchHit[]> {
  const q = toFtsQuery(input);
  if (!q) return [];
  return db.all<SearchHit>(
    `SELECT note.id AS id, note.path AS path, note.title AS title,
            snippet(note_fts, 1, char(1), char(2), '…', 12) AS snippet
       FROM note_fts JOIN note ON note.id = note_fts.rowid
      WHERE note_fts MATCH ? AND note.deleted_at IS NULL
      ORDER BY bm25(note_fts, 5.0, 1.0)
      LIMIT ?`,
    [q, limit],
  );
}
