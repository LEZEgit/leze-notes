/**
 * Path rules (data-model.md, Folder.name and Note.path).
 *
 * All paths are bucket-relative, `/`-separated, NFC-normalized and have no leading or trailing
 * slash. The root folder is `""`.
 */
import { encodeUtf8 } from './utf8';

export const NOTE_EXT = '.md';

/** Characters that are unsafe in a file or folder name on iOS, macOS, Windows or in S3 tooling. */
// eslint-disable-next-line no-control-regex
export const UNSAFE_NAME_CHARS = /[/\\:*?"<>|\u0000-\u001f\u007f]/g;

const MAX_SEGMENT_BYTES = 255;

export type SegmentError =
  | 'empty'
  | 'too-long'
  | 'unsafe-character'
  | 'leading-or-trailing-space'
  | 'trailing-dot'
  | 'reserved';

/** Unicode NFC normalization. iOS file names can arrive as NFD; the bucket always uses NFC. */
export function nfc(s: string): string {
  return s.normalize('NFC');
}

function utf8Length(s: string): number {
  return encodeUtf8(s).length;
}

/** Validates one path segment (a folder name or a file name). Returns `null` when valid. */
export function validateSegment(raw: string): SegmentError | null {
  const name = nfc(raw);
  if (name.length === 0) return 'empty';
  if (utf8Length(name) > MAX_SEGMENT_BYTES) return 'too-long';
  if (new RegExp(UNSAFE_NAME_CHARS.source).test(name)) return 'unsafe-character';
  if (name !== name.trim()) return 'leading-or-trailing-space';
  if (name.endsWith('.')) return 'trailing-dot';
  if (name === '.' || name === '..') return 'reserved';
  return null;
}

export function isValidSegment(name: string): boolean {
  return validateSegment(name) === null;
}

/** Normalizes a path: NFC, `\` → `/`, collapses duplicate slashes, strips leading/trailing slashes. */
export function normalizePath(p: string): string {
  return nfc(p)
    .replace(/\\/g, '/')
    .split('/')
    .filter((s) => s.length > 0)
    .join('/');
}

export function splitPath(p: string): string[] {
  const n = normalizePath(p);
  return n === '' ? [] : n.split('/');
}

/** Every segment is valid. The root (`""`) is valid. */
export function isValidPath(p: string): boolean {
  return splitPath(p).every(isValidSegment);
}

export function joinPath(...parts: string[]): string {
  return normalizePath(parts.filter((p) => p.length > 0).join('/'));
}

/** `a/b/c.md` → `a/b`; `c.md` → `""`; `""` → `""`. */
export function parentPath(p: string): string {
  const segs = splitPath(p);
  segs.pop();
  return segs.join('/');
}

/** Last segment: `a/b/c.md` → `c.md`. */
export function baseName(p: string): string {
  const segs = splitPath(p);
  return segs[segs.length - 1] ?? '';
}

/** Every ancestor folder of a path, outermost first: `a/b/c.md` → `["a", "a/b"]`. */
export function ancestorFolders(p: string): string[] {
  const segs = splitPath(p);
  segs.pop();
  const out: string[] = [];
  for (let i = 1; i <= segs.length; i++) out.push(segs.slice(0, i).join('/'));
  return out;
}

/** True when `p` equals `folder` or is inside it. Root contains everything. */
export function isInside(p: string, folder: string): boolean {
  const f = normalizePath(folder);
  const n = normalizePath(p);
  return f === '' || n === f || n.startsWith(f + '/');
}

/** Replaces the `from` prefix of `p` with `to` (for folder moves and renames). */
export function rebasePath(p: string, from: string, to: string): string {
  const n = normalizePath(p);
  const f = normalizePath(from);
  if (n === f) return normalizePath(to);
  if (f === '' || !n.startsWith(f + '/')) throw new Error(`${p} is not inside ${from}`);
  return joinPath(to, n.slice(f.length + 1));
}

/**
 * Key used to detect collisions on case-insensitive file systems (iOS, macOS, Windows):
 * NFC, then lower-cased.
 */
export function collisionKey(p: string): string {
  return normalizePath(p).toLocaleLowerCase('en-US');
}

export function isNotePath(p: string): boolean {
  return p.toLowerCase().endsWith(NOTE_EXT) && baseName(p).length > NOTE_EXT.length;
}

/** `Work/Idea.md` → `Idea`. */
export function titleFromPath(p: string): string {
  const b = baseName(p);
  return b.toLowerCase().endsWith(NOTE_EXT) ? b.slice(0, -NOTE_EXT.length) : b;
}

export function notePath(folder: string, title: string): string {
  return joinPath(folder, title + NOTE_EXT);
}
