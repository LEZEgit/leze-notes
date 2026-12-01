/**
 * Title derivation (FR-005, data-model.md Note.title).
 *
 * The file name comes from the note's first line on the first save only. Later edits never rename
 * the file; the user can rename it explicitly.
 */
import { localParts, stampMinutes } from '../model/dates';
import { collisionKey, nfc } from '../model/paths';

export const MAX_TITLE_LENGTH = 120;

/** Removes Markdown syntax from one line so it reads as plain text. */
export function stripMarkdown(line: string): string {
  let s = line;
  s = s.replace(/^\s{0,3}(#{1,6})\s+/, ''); // ATX heading
  s = s.replace(/\s+#+\s*$/, ''); // closing hashes
  s = s.replace(/^\s*(>\s*)+/, ''); // blockquote
  s = s.replace(/^\s*([-*+]|\d+[.)])\s+/, ''); // list marker
  s = s.replace(/^\[[ xX]\]\s+/, ''); // task box
  s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1'); // image → alt
  s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'); // link → text
  s = s.replace(/\[\[([^\]|]*)(\|([^\]]*))?\]\]/g, (_m, target: string, _p, alias?: string) => alias ?? target); // wiki link
  s = s.replace(/`+([^`]*)`+/g, '$1'); // inline code
  s = s.replace(/(\*\*|__)(.+?)\1/g, '$2'); // bold
  s = s.replace(/(\*|_)(.+?)\1/g, '$2'); // italic
  s = s.replace(/~~(.+?)~~/g, '$1'); // strikethrough
  s = s.replace(/==(.+?)==/g, '$1'); // highlight
  return s;
}

/** First line that has any text after stripping Markdown and front matter. */
export function firstMeaningfulLine(body: string): string {
  let text = body.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  // Skip YAML front matter written by desktop tools.
  const fm = /^---\n[\s\S]*?\n(---|\.\.\.)\n/.exec(text);
  if (fm) text = text.slice(fm[0].length);
  for (const line of text.split('\n')) {
    const raw = line.trim();
    if (/^([-*_=]\s*){3,}$/.test(raw) || /^#+$/.test(raw)) continue; // rules, bare hashes
    const stripped = stripMarkdown(line).trim();
    if (stripped.length > 0) return stripped;
  }
  return '';
}

/** Turns arbitrary text into a safe file-name stem (no extension). Returns `""` if nothing is left. */
export function sanitizeTitle(raw: string): string {
  let s = nfc(raw);
  // eslint-disable-next-line no-control-regex
  s = s.replace(/[/\\:*?"<>|\u0000-\u001f\u007f]/g, '-');
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length > MAX_TITLE_LENGTH) {
    // Cut on a code point boundary, then prefer the last word boundary.
    const chars = Array.from(s).slice(0, MAX_TITLE_LENGTH);
    s = chars.join('');
    const lastSpace = s.lastIndexOf(' ');
    if (lastSpace > MAX_TITLE_LENGTH * 0.6) s = s.slice(0, lastSpace);
    s = s.trim();
  }
  s = s.replace(/^[.\s]+/, ''); // no hidden files
  s = s.replace(/[.\s]+$/, ''); // no trailing dots or spaces
  return s;
}

export function untitled(now: Date, timeZone?: string): string {
  return `Untitled ${stampMinutes(localParts(now, timeZone))}`;
}

/** Title for a note's first save. */
export function deriveTitle(body: string, now: Date, timeZone?: string): string {
  return sanitizeTitle(firstMeaningfulLine(body)) || untitled(now, timeZone);
}

/**
 * Picks a title that does not collide (case-insensitively) with `taken` names in the same folder.
 * `taken` holds titles without the `.md` extension. Appends ` 2`, ` 3`, …
 */
export function uniqueTitle(title: string, taken: Iterable<string>): string {
  const keys = new Set(Array.from(taken, (t) => collisionKey(t)));
  if (!keys.has(collisionKey(title))) return title;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const base = Array.from(title)
      .slice(0, MAX_TITLE_LENGTH - suffix.length)
      .join('')
      .trimEnd();
    const candidate = base + suffix;
    if (!keys.has(collisionKey(candidate))) return candidate;
  }
}
