/**
 * Note and folder operations (US1, US3). Pure logic over a LocalStore, so it is tested in Node and
 * the app's state layer is a thin wrapper around it.
 */
import type { LocalStore, LocalStoreTx } from '../local/LocalStore';
import { imagePathsIn, rewriteImageLinks } from '../markdown/images';
import { deriveTitle, sanitizeTitle, uniqueTitle } from '../markdown/title';
import { dailyNotePath, isDailyPath } from '../model/daily';
import {
  baseName,
  collisionKey,
  isInside,
  joinPath,
  normalizePath,
  notePath,
  parentPath,
  rebasePath,
  titleFromPath,
  validateSegment,
  type SegmentError,
} from '../model/paths';
import type { Note } from '../model/types';

export const TRASH_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export class NoteError extends Error {
  constructor(
    public readonly code: SegmentError | 'exists' | 'not-found' | 'into-itself',
    message: string,
  ) {
    super(message);
    this.name = 'NoteError';
  }
}

export interface NoteServiceOptions {
  now?: () => Date;
  /** IANA zone for daily notes and "Untitled" stamps. Defaults to the device zone. */
  timeZone?: string;
}

export class NoteService {
  private readonly now: () => Date;
  private readonly timeZone: string | undefined;

  constructor(
    private readonly store: LocalStore,
    opts: NoteServiceOptions = {},
  ) {
    this.now = opts.now ?? (() => new Date());
    this.timeZone = opts.timeZone;
  }

  // ---------------------------------------------------------------- notes

  /**
   * Creates a note in `folder`. Its file name comes from the first line of `body` (FR-005); an empty
   * body gives `Untitled YYYY-MM-DD HHmm`.
   */
  async createNote(folder: string, body = ''): Promise<Note> {
    return this.store.transaction(async (tx) => {
      const f = normalizePath(folder);
      const title = await this.freeTitle(tx, f, deriveTitle(body, this.now(), this.timeZone));
      return this.insert(tx, notePath(f, title), body);
    });
  }

  /**
   * Saves new text. With `retitle: true` (only while a brand-new note's first line is still being
   * typed), the file name follows the first line. Otherwise the file is never renamed (FR-005).
   * Returns the updated note.
   */
  async saveNote(id: number, body: string, opts: { retitle?: boolean } = {}): Promise<Note> {
    return this.store.transaction(async (tx) => {
      const note = await this.mustGet(tx, id);
      const ms = this.now().getTime();
      if (note.body !== body) {
        await tx.updateNoteBody(id, body, ms);
        await tx.setNoteAttachments(id, imagePathsIn(body, note.folderPath));
      }
      if (opts.retitle && !note.isDaily) {
        const wanted = deriveTitle(body, this.now(), this.timeZone);
        if (
          wanted !== note.title &&
          !(/^Untitled /.test(wanted) && /^Untitled /.test(note.title))
        ) {
          const title = await this.freeTitle(tx, note.folderPath, wanted, id);
          await tx.moveNote(id, notePath(note.folderPath, title), false);
        }
      }
      return this.mustGet(tx, id);
    });
  }

  /** Explicit rename by the user. */
  async renameNote(id: number, rawTitle: string): Promise<Note> {
    return this.store.transaction(async (tx) => {
      const note = await this.mustGet(tx, id);
      const title = sanitizeTitle(rawTitle);
      const err = validateSegment(title + '.md');
      if (!title || err) throw new NoteError(err ?? 'empty', 'That name cannot be used.');
      if (title === note.title) return note;
      if (collisionKey(title) !== collisionKey(note.title)) {
        await this.assertNoteNameFree(tx, note.folderPath, title, id);
      }
      await this.vacate(tx, note.folderPath, title, id);
      const path = notePath(note.folderPath, title);
      await tx.moveNote(id, path, await this.isDaily(tx, path));
      return this.mustGet(tx, id);
    });
  }

  async moveNote(id: number, toFolder: string): Promise<Note> {
    return this.store.transaction(async (tx) => {
      const note = await this.mustGet(tx, id);
      const folder = normalizePath(toFolder);
      if (folder === note.folderPath) return note;
      const title = await this.freeTitle(tx, folder, note.title, id);
      const path = notePath(folder, title);
      await tx.moveNote(id, path, await this.isDaily(tx, path));
      await this.keepImageLinks(tx, note.id, note.body, note.folderPath, folder);
      return this.mustGet(tx, id);
    });
  }

  async setPinned(id: number, pinned: boolean): Promise<void> {
    await this.store.setPinned(id, pinned);
  }

  /** Opens today's journal note, creating it if missing (FR-014). Restores it from trash if needed. */
  async openOrCreateToday(): Promise<Note> {
    return this.store.transaction(async (tx) => {
      const { journalFolder } = await tx.getSettings();
      const path = dailyNotePath(journalFolder, this.now(), this.timeZone);
      const existing = await tx.getNoteByPath(path);
      if (existing) {
        if (existing.deletedAt !== null) await tx.setDeleted(existing.id, null);
        return this.mustGet(tx, existing.id);
      }
      return this.insert(tx, path, '');
    });
  }

  // ---------------------------------------------------------------- trash (FR-004)

  async trashNote(id: number): Promise<void> {
    await this.store.setDeleted(id, this.now().getTime());
  }

  /** Restores a note. If its name was taken meanwhile, it comes back as `Title 2`. */
  async restoreNote(id: number): Promise<Note> {
    return this.store.transaction(async (tx) => {
      const note = await this.mustGet(tx, id);
      await tx.ensureFolder(note.folderPath);
      const title = await this.freeTitle(tx, note.folderPath, note.title, id);
      if (title !== note.title) {
        const path = notePath(note.folderPath, title);
        await tx.moveNote(id, path, await this.isDaily(tx, path));
      }
      await tx.setDeleted(id, null);
      await tx.setDirty(id, true); // restoring re-creates the file in the bucket
      return this.mustGet(tx, id);
    });
  }

  async deleteForever(id: number): Promise<void> {
    await this.store.purgeNote(id);
  }

  /** Purges notes trashed more than 30 days ago. Run on launch. Returns how many were purged. */
  async purgeExpiredTrash(): Promise<number> {
    const cutoff = this.now().getTime() - TRASH_RETENTION_DAYS * DAY_MS;
    return this.store.transaction(async (tx) => {
      const all = await tx.listAllNotes();
      const expired = all.filter((n) => n.deletedAt !== null && n.deletedAt < cutoff);
      for (const n of expired) await tx.purgeNote(n.id);
      return expired.length;
    });
  }

  async emptyTrash(): Promise<void> {
    await this.store.transaction(async (tx) => {
      for (const n of await tx.listAllNotes()) if (n.deletedAt !== null) await tx.purgeNote(n.id);
    });
  }

  // ---------------------------------------------------------------- folders (FR-010)

  async createFolder(parent: string, rawName: string): Promise<string> {
    return this.store.transaction(async (tx) => {
      const name = rawName.normalize('NFC').trim();
      const err = validateSegment(name);
      if (err) throw new NoteError(err, folderErrorMessage(err));
      const p = normalizePath(parent);
      await this.assertFolderNameFree(tx, p, name);
      const path = joinPath(p, name);
      await tx.ensureFolder(path);
      await tx.setFolderMarker(path, true);
      return path;
    });
  }

  async renameFolder(path: string, rawName: string): Promise<string> {
    const name = rawName.normalize('NFC').trim();
    const err = validateSegment(name);
    if (err) throw new NoteError(err, folderErrorMessage(err));
    return this.relocateFolder(path, joinPath(parentPath(path), name));
  }

  async moveFolder(path: string, toParent: string): Promise<string> {
    return this.relocateFolder(path, joinPath(toParent, baseName(path)));
  }

  /** Moves every note in the folder (and below) to the trash and removes the folder rows. */
  async deleteFolder(path: string): Promise<number> {
    const from = normalizePath(path);
    return this.store.transaction(async (tx) => {
      const at = this.now().getTime();
      let count = 0;
      for (const n of await tx.listAllNotes()) {
        if (n.deletedAt === null && isInside(n.folderPath, from)) {
          await tx.setDeleted(n.id, at);
          count++;
        }
      }
      for (const f of await tx.listFolders())
        if (isInside(f.path, from)) await tx.deleteFolder(f.path);
      return count;
    });
  }

  async setFolderCollapsed(path: string, collapsed: boolean): Promise<void> {
    await this.store.setFolderCollapsed(path, collapsed);
  }

  // ---------------------------------------------------------------- internals

  /** After a note changes folder, rewrites its image links so they still find the same files (FR-064). */
  private async keepImageLinks(
    tx: LocalStoreTx,
    id: number,
    body: string,
    from: string,
    to: string,
  ) {
    const next = rewriteImageLinks(body, from, to);
    if (next !== body) await tx.updateNoteBody(id, next, this.now().getTime());
  }

  /** Rewrites the paths of a folder, its subfolders and every note inside, in one transaction. */
  private async relocateFolder(path: string, dest: string): Promise<string> {
    const from = normalizePath(path);
    const to = normalizePath(dest);
    if (from === to) return from;
    if (isInside(to, from))
      throw new NoteError('into-itself', 'A folder cannot be moved into itself.');
    return this.store.transaction(async (tx) => {
      if (!(await tx.getFolder(from))) throw new NoteError('not-found', 'Folder not found.');
      if (collisionKey(from) !== collisionKey(to)) {
        await this.assertFolderNameFree(tx, parentPath(to), baseName(to));
      }
      const folders = (await tx.listFolders()).filter((f) => isInside(f.path, from));
      for (const f of folders) {
        const np = rebasePath(f.path, from, to);
        await tx.ensureFolder(np);
        await tx.setFolderCollapsed(np, f.collapsed);
        await tx.setFolderMarker(np, f.hasMarker);
      }
      for (const n of await tx.listAllNotes()) {
        if (isInside(n.folderPath, from)) {
          const np = rebasePath(n.path, from, to);
          await tx.moveNote(n.id, np, await this.isDaily(tx, np));
          await this.keepImageLinks(tx, n.id, n.body, n.folderPath, parentPath(np));
        }
      }
      // Remove old rows, deepest first. Skip any that are also new paths (case-only rename).
      const newPaths = new Set(folders.map((f) => rebasePath(f.path, from, to)));
      for (const f of folders.sort((a, b) => b.path.length - a.path.length)) {
        if (!newPaths.has(f.path)) await tx.deleteFolder(f.path);
      }
      return to;
    });
  }

  private async insert(tx: LocalStoreTx, path: string, body: string): Promise<Note> {
    const ms = this.now().getTime();
    return tx.insertNote({
      path,
      body,
      createdAt: ms,
      modifiedAt: ms,
      isDaily: await this.isDaily(tx, path),
    });
  }

  private async isDaily(tx: LocalStoreTx, path: string): Promise<boolean> {
    return isDailyPath(path, (await tx.getSettings()).journalFolder);
  }

  private async mustGet(tx: LocalStoreTx, id: number): Promise<Note> {
    const n = await tx.getNote(id);
    if (!n) throw new NoteError('not-found', `Note ${id} not found.`);
    return n;
  }

  /**
   * Titles of active notes in a folder, except `exceptId`. Notes in Recently Deleted do not
   * reserve their names (see `freeTitle`).
   */
  private async takenTitles(
    tx: LocalStoreTx,
    folder: string,
    exceptId?: number,
  ): Promise<string[]> {
    const f = normalizePath(folder);
    return (await tx.listAllNotes())
      .filter((n) => n.folderPath === f && n.id !== exceptId && n.deletedAt === null)
      .map((n) => titleFromPath(n.path));
  }

  /**
   * Picks a title not used by an active note, then moves any trashed note holding that name out of
   * the way (it stays in Recently Deleted as `Title 2`), so the path is free for the caller.
   */
  private async freeTitle(tx: LocalStoreTx, folder: string, title: string, exceptId?: number) {
    const chosen = uniqueTitle(title, await this.takenTitles(tx, folder, exceptId));
    await this.vacate(tx, folder, chosen, exceptId);
    return chosen;
  }

  private async vacate(tx: LocalStoreTx, folder: string, title: string, exceptId?: number) {
    const f = normalizePath(folder);
    const key = collisionKey(title);
    const inFolder = (await tx.listAllNotes()).filter(
      (n) => n.folderPath === f && n.id !== exceptId,
    );
    for (const n of inFolder) {
      if (n.deletedAt === null || collisionKey(n.title) !== key) continue;
      const taken = [title, ...inFolder.filter((o) => o.id !== n.id).map((o) => o.title)];
      const aside = uniqueTitle(n.title, taken);
      await tx.moveNote(n.id, notePath(f, aside), false);
      inFolder.forEach((o) => o.id === n.id && (o.title = aside));
    }
  }

  private async assertNoteNameFree(
    tx: LocalStoreTx,
    folder: string,
    title: string,
    exceptId?: number,
  ) {
    const key = collisionKey(title);
    if ((await this.takenTitles(tx, folder, exceptId)).some((t) => collisionKey(t) === key)) {
      throw new NoteError('exists', `A note named “${title}” already exists here.`);
    }
  }

  private async assertFolderNameFree(tx: LocalStoreTx, parent: string, name: string) {
    const key = collisionKey(joinPath(parent, name));
    const clash = (await tx.listFolders()).some((f) => collisionKey(f.path) === key);
    if (clash) throw new NoteError('exists', `A folder named “${name}” already exists here.`);
  }
}

function folderErrorMessage(err: SegmentError): string {
  switch (err) {
    case 'empty':
      return 'Enter a folder name.';
    case 'too-long':
      return 'That name is too long.';
    case 'unsafe-character':
      return 'Folder names cannot contain / \\ : * ? " < > |';
    case 'leading-or-trailing-space':
      return 'Folder names cannot start or end with a space.';
    case 'trailing-dot':
      return 'Folder names cannot end with a dot.';
    case 'reserved':
      return 'That name is reserved.';
  }
}
