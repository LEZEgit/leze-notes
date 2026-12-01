/**
 * Daily journal notes (FR-014): `<journal folder>/YYYY/YYYY-MM-DD.md`.
 */
import { isoDate, localParts, pad } from './dates';
import { joinPath, normalizePath } from './paths';

export function dailyNoteTitle(date: Date, timeZone?: string): string {
  return isoDate(localParts(date, timeZone));
}

export function dailyNoteFolder(journalFolder: string, date: Date, timeZone?: string): string {
  return joinPath(journalFolder, pad(localParts(date, timeZone).year, 4));
}

export function dailyNotePath(journalFolder: string, date: Date, timeZone?: string): string {
  const p = localParts(date, timeZone);
  return joinPath(journalFolder, pad(p.year, 4), `${isoDate(p)}.md`);
}

const DAILY_RE = /^(\d{4})\/(\d{4})-(\d{2})-(\d{2})\.md$/;

/** True when `path` is `<journalFolder>/YYYY/YYYY-MM-DD.md` with a real calendar date in that year. */
export function isDailyPath(path: string, journalFolder: string): boolean {
  const p = normalizePath(path);
  const j = normalizePath(journalFolder);
  const rest = j === '' ? p : p.startsWith(j + '/') ? p.slice(j.length + 1) : null;
  if (rest === null) return false;
  const m = DAILY_RE.exec(rest);
  if (!m) return false;
  const [, folderYear, y, mo, d] = m;
  if (folderYear !== y) return false;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}
