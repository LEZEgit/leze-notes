/**
 * Image links in note bodies (FR-060–FR-064, contracts/bucket-layout.md rule 3).
 *
 * Images are separate files linked with standard relative Markdown, `![](_attachments/x.jpg)`,
 * so Obsidian, VS Code and Typora show them too. Image files never move on the phone; when a
 * note moves to another folder its links are rewritten to keep pointing at the same file.
 */
import { localParts, pad } from '../model/dates';
import { baseName, joinPath, normalizePath, splitPath } from '../model/paths';

export const ATTACHMENTS_DIR = '_attachments';
export const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'gif', 'webp'] as const;

/** `![alt](url "title")` with an optional `<url>`. Group 1: alt, group 2: url. */
const IMAGE_LINK = /!\[([^\]\n]*)\]\(\s*(<[^>\n]+>|[^)\s]+)(\s+"[^"\n]*")?\s*\)/g;

const hasScheme = (u: string) => /^[a-z][a-z0-9+.-]*:/i.test(u);

export function isImagePath(p: string): boolean {
  const ext = /\.([a-z0-9]+)$/i.exec(baseName(p))?.[1]?.toLowerCase();
  return !!ext && (IMAGE_EXTS as readonly string[]).includes(ext);
}

export function imageContentType(p: string): string {
  const ext = /\.([a-z0-9]+)$/i.exec(p)?.[1]?.toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  return 'application/octet-stream';
}

function decodeRef(raw: string): string {
  const u = raw.startsWith('<') && raw.endsWith('>') ? raw.slice(1, -1) : raw;
  try {
    return decodeURIComponent(u);
  } catch {
    return u;
  }
}

/**
 * Resolves a relative link from a note in `noteFolder` to a bucket path. Returns null for URLs,
 * absolute paths and links that climb above the bucket root.
 */
export function resolveRef(noteFolder: string, ref: string): string | null {
  const r = decodeRef(ref.trim()).split('#')[0]!.split('?')[0]!;
  if (!r || hasScheme(r) || r.startsWith('/')) return null;
  const out = splitPath(noteFolder);
  for (const seg of r.replace(/\\/g, '/').split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (out.length === 0) return null;
      out.pop();
    } else out.push(seg);
  }
  return normalizePath(out.join('/'));
}

/** Bucket paths of the local images a note links to (deduplicated, in order of appearance). */
export function imagePathsIn(body: string, noteFolder: string): string[] {
  const seen = new Set<string>();
  for (const m of body.matchAll(IMAGE_LINK)) {
    const p = resolveRef(noteFolder, m[2]!);
    if (p && isImagePath(p)) seen.add(p);
  }
  return [...seen];
}

/** Relative link from `fromFolder` to bucket path `target`, with spaces encoded for Markdown. */
export function relativeLink(fromFolder: string, target: string): string {
  const from = splitPath(fromFolder);
  const to = splitPath(target);
  let i = 0;
  while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++;
  const parts = [...Array<string>(from.length - i).fill('..'), ...to.slice(i)];
  return parts
    .map((s) =>
      s.replace(/%/g, '%25').replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29'),
    )
    .join('/');
}

/**
 * Rewrites relative image links when a note moves from `fromFolder` to `toFolder`, so each still
 * points at the same file. Other text, URLs and non-image links are untouched.
 */
export function rewriteImageLinks(body: string, fromFolder: string, toFolder: string): string {
  if (normalizePath(fromFolder) === normalizePath(toFolder)) return body;
  return body.replace(IMAGE_LINK, (whole, alt: string, url: string, title: string | undefined) => {
    const p = resolveRef(fromFolder, url);
    if (!p || !isImagePath(p)) return whole;
    return `![${alt}](${relativeLink(toFolder, p)}${title ?? ''})`;
  });
}

/**
 * New attachment path next to a note: `<folder>/_attachments/YYYYMMDD-HHmmss-xxxxxx.<ext>`.
 * `random` supplies the 6 characters (injectable for tests).
 */
export function newAttachmentPath(
  noteFolder: string,
  ext: string,
  now: Date,
  opts: { timeZone?: string; random?: () => string } = {},
): string {
  const p = localParts(now, opts.timeZone);
  const stamp = `${pad(p.year, 4)}${pad(p.month)}${pad(p.day)}-${pad(p.hour)}${pad(p.minute)}${pad(p.second)}`;
  const rand = (opts.random ?? randomChars)();
  return joinPath(noteFolder, ATTACHMENTS_DIR, `${stamp}-${rand}.${ext.toLowerCase()}`);
}

function randomChars(): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}
