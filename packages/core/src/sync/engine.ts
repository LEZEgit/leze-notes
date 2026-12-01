/**
 * Sync engine (contracts/sync-engine.md, sync-model.md).
 *
 * One run: list the bucket, compute an action for every path with the pure `decide()`, execute.
 * Safety rules:
 * - The sync base advances only after the bucket confirmed a write, in the same local transaction
 *   that clears `dirty` (constitution I).
 * - Every write to the bucket is conditional (If-Match / If-None-Match / HEAD-then-DELETE), so a
 *   desktop write between "list" and "upload" turns into a conflict copy, never a lost update.
 * - Local state is re-read inside the transaction that applies a download, so typing during a sync
 *   is never overwritten: it becomes a conflict copy instead.
 * - Re-running after an interruption re-plans from the database and the bucket and converges,
 *   because every step is idempotent. (v1 executes directly from the plan; the persistent op queue
 *   in data-model.md is only needed once multi-object operations such as image moves arrive.)
 *
 * Images (`_attachments/`) are not synced yet (US6). Folder markers (`.keep`) are pulled as folders.
 */
import type { LocalStore, LocalStoreTx } from '../local/LocalStore';
import { uniqueTitle, sanitizeTitle } from '../markdown/title';
import { isDailyPath } from '../model/daily';
import { localParts, stampMinutes } from '../model/dates';
import {
  baseName,
  isNotePath,
  normalizePath,
  notePath,
  parentPath,
  splitPath,
  titleFromPath,
} from '../model/paths';
import type { Note, SyncStatus } from '../model/types';
import { sha256Hex } from '../storage/sigv4';
import { decodeUtf8, encodeUtf8 } from '../model/utf8'; // a leading BOM is dropped and never written back
import {
  AuthError,
  NotFound,
  PreconditionFailed,
  TransientError,
  type RemoteEntry,
  type StorageAdapter,
} from '../storage/StorageAdapter';
import { decide, type Action } from './decide';
import { imageContentType, isImagePath } from '../markdown/images';

export type SyncReason = 'launch' | 'foreground' | 'edit' | 'poll' | 'manual' | 'background';

export interface SyncResult {
  pulled: number;
  pushed: number;
  deleted: number;
  /** Paths of conflict copies created in this run. */
  conflicts: string[];
  errors: string[];
}

/** Where the app keeps image files (FR-063). Without it, the engine skips images. */
export interface AttachmentFiles {
  /** Saves downloaded bytes for a bucket path and returns the local URI. */
  write(path: string, bytes: Uint8Array): Promise<string>;
  read(localUri: string): Promise<Uint8Array>;
  remove(localUri: string): Promise<void>;
}

export interface SyncEngineOptions {
  /** Shown in conflict copy names: `Title (conflict iPhone 2026-11-30 1412).md`. */
  deviceName?: string;
  now?: () => Date;
  timeZone?: string;
  files?: AttachmentFiles;
}

const MARKER = '.keep';

/** Which bucket keys the engine handles (contracts/bucket-layout.md rules 6–7). */
export function classifyKey(path: string): 'note' | 'marker' | 'attachment' | 'ignore' {
  const segs = splitPath(path);
  const last = segs[segs.length - 1] ?? '';
  if (segs.slice(0, -1).some((s) => s.startsWith('.'))) return 'ignore';
  if (last === MARKER) return 'marker';
  if (last.startsWith('.')) return 'ignore';
  if (isNotePath(path)) return 'note';
  if (isImagePath(path)) return 'attachment';
  return 'ignore';
}

export class SyncEngine {
  private running: Promise<SyncResult> | null = null;
  private current: SyncStatus = { state: 'synced' };
  private readonly listeners = new Set<(s: SyncStatus) => void>();
  private readonly deviceName: string;
  private readonly now: () => Date;
  private readonly timeZone: string | undefined;
  private readonly files: AttachmentFiles | undefined;

  constructor(
    private readonly store: LocalStore,
    private readonly remote: StorageAdapter,
    opts: SyncEngineOptions = {},
  ) {
    this.deviceName = opts.deviceName ?? 'iPhone';
    this.now = opts.now ?? (() => new Date());
    this.timeZone = opts.timeZone;
    this.files = opts.files;
  }

  status(): SyncStatus {
    return this.current;
  }

  onStatusChange(cb: (s: SyncStatus) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private setStatus(s: SyncStatus) {
    this.current = s;
    for (const l of this.listeners) l(s);
  }

  /** Runs one full reconciliation. Concurrent calls share the run in progress. */
  sync(_reason: SyncReason = 'manual'): Promise<SyncResult> {
    if (!this.running) {
      this.running = this.run().finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  private async run(): Promise<SyncResult> {
    const result: SyncResult = { pulled: 0, pushed: 0, deleted: 0, conflicts: [], errors: [] };
    this.setStatus({ state: 'pending' });
    try {
      // A conflict creates a local copy; the second pass uploads it.
      for (let pass = 0; pass < 2; pass++) {
        const before = result.conflicts.length;
        await this.pass(result);
        if (result.conflicts.length === before) break;
      }
      const at = this.now().getTime();
      await this.store.updateSettings({ lastSyncAt: at, lastSyncError: result.errors[0] ?? null });
      this.setStatus(
        result.errors.length ? { state: 'error', reason: result.errors[0]! } : { state: 'synced' },
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      result.errors.push(msg);
      await this.store.updateSettings({ lastSyncError: msg }).catch(() => undefined);
      this.setStatus(
        e instanceof TransientError ? { state: 'offline' } : { state: 'error', reason: msg },
      );
    }
    return result;
  }

  private async pass(result: SyncResult): Promise<void> {
    const listing = await this.remote.list();
    const remoteNotes = new Map<string, RemoteEntry>();
    const remoteImages = new Map<string, RemoteEntry>();
    for (const e of listing) {
      const kind = classifyKey(e.path);
      if (kind === 'note') remoteNotes.set(normalizePath(e.path), e);
      else if (kind === 'attachment') remoteImages.set(normalizePath(e.path), e);
      else if (kind === 'marker') await this.pullMarker(e.path);
    }
    // Images first, so a note never reaches the bucket before the pictures it links to.
    if (this.files) await this.syncAttachments(this.files, remoteImages, result);

    const locals = new Map<string, Note>();
    for (const n of await this.store.listAllNotes()) locals.set(n.path, n);
    const bases = new Map(
      (await this.store.listBases()).filter((b) => b.kind === 'note').map((b) => [b.path, b]),
    );

    const paths = new Set([...locals.keys(), ...remoteNotes.keys(), ...bases.keys()]);
    for (const path of [...paths].sort()) {
      const local = locals.get(path) ?? null;
      const base = bases.get(path) ?? null;
      const remote = remoteNotes.get(path) ?? null;
      const action = decide(
        local ? { active: local.deletedAt === null, dirty: local.dirty } : null,
        base ? { etag: base.baseEtag } : null,
        remote ? { etag: remote.version } : null,
      );
      if (action.kind === 'none') continue;
      try {
        await this.execute(path, action, result);
      } catch (e) {
        if (e instanceof AuthError || e instanceof TransientError) throw e; // stop the run
        result.errors.push(`${path}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    await this.pushMarkers(remoteNotes, listing);
  }

  /**
   * Images are immutable (unique names), so they need no conflict handling: upload the ones the
   * bucket lacks, download every one the phone lacks (offline, FR-063), re-download one replaced on
   * the desktop, and drop the local copy of one deleted on the desktop. The phone never deletes
   * images from the bucket (orphan cleanup is T067).
   */
  private async syncAttachments(
    files: AttachmentFiles,
    remote: Map<string, RemoteEntry>,
    result: SyncResult,
  ): Promise<void> {
    const locals = new Map((await this.store.listAttachments()).map((a) => [a.path, a]));
    const bases = new Map(
      (await this.store.listBases()).filter((b) => b.kind === 'attachment').map((b) => [b.path, b]),
    );
    const paths = new Set([...locals.keys(), ...remote.keys(), ...bases.keys()]);
    for (const path of [...paths].sort()) {
      const local = locals.get(path) ?? null;
      const base = bases.get(path) ?? null;
      const r = remote.get(path) ?? null;
      const hasFile = !!local?.localUri;
      const ms = this.now().getTime();
      try {
        if (r && (!hasFile || (base && base.baseEtag !== r.version))) {
          const got = await this.remote.get(path);
          const uri = await files.write(path, got.body);
          await this.store.transaction(async (tx) => {
            await tx.upsertAttachment({
              path,
              localUri: uri,
              bytes: got.body.length,
              lastReferencedAt: local?.lastReferencedAt ?? null,
              deletedAt: null,
            });
            await tx.putBase({
              path,
              kind: 'attachment',
              baseEtag: got.version,
              baseHash: '',
              syncedAt: ms,
            });
          });
          result.pulled++;
        } else if (r && !base) {
          await this.store.putBase({
            path,
            kind: 'attachment',
            baseEtag: r.version,
            baseHash: '',
            syncedAt: ms,
          });
        } else if (!r && hasFile && !base) {
          const bytes = await files.read(local!.localUri!);
          let version: string;
          try {
            version = await this.remote.put(
              path,
              bytes,
              { kind: 'ifAbsent' },
              imageContentType(path),
            );
          } catch (e) {
            if (!(e instanceof PreconditionFailed)) throw e;
            continue; // appeared meanwhile; the next run records it
          }
          await this.store.putBase({
            path,
            kind: 'attachment',
            baseEtag: version,
            baseHash: '',
            syncedAt: ms,
          });
          result.pushed++;
        } else if (!r && base) {
          // Deleted on another device.
          if (local?.localUri) await files.remove(local.localUri).catch(() => undefined);
          await this.store.transaction(async (tx) => {
            if (local) await tx.deleteAttachment(path);
            await tx.deleteBase(path);
          });
          result.deleted++;
        }
      } catch (e) {
        if (e instanceof AuthError || e instanceof TransientError) throw e;
        result.errors.push(`${path}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  private async execute(path: string, action: Action, result: SyncResult): Promise<void> {
    switch (action.kind) {
      case 'none':
        return;
      case 'push':
      case 'pushNew': {
        const note = await this.store.getNoteByPath(path);
        if (!note || note.deletedAt !== null) return;
        const body = encodeUtf8(note.body);
        let version: string;
        try {
          version = await this.remote.put(
            path,
            body,
            action.kind === 'push'
              ? { kind: 'ifMatch', version: action.ifMatch }
              : { kind: 'ifAbsent' },
            'text/markdown; charset=utf-8',
          );
        } catch (e) {
          if (e instanceof PreconditionFailed) {
            // Someone wrote this path after we listed: keep both versions.
            await this.conflict(path, result);
            return;
          }
          throw e;
        }
        await this.store.transaction(async (tx) => {
          const cur = await tx.getNoteByPath(path);
          // Only clear `dirty` if nothing was typed while the upload was in flight.
          if (cur && cur.body === note.body) await tx.setDirty(cur.id, false);
          await tx.putBase({
            path,
            kind: 'note',
            baseEtag: version,
            baseHash: sha256Hex(body),
            syncedAt: this.now().getTime(),
          });
        });
        result.pushed++;
        return;
      }
      case 'pull':
      case 'restoreFromRemote': {
        let got: { body: Uint8Array; version: string };
        try {
          got = await this.remote.get(path);
        } catch (e) {
          if (e instanceof NotFound) return; // deleted since listing; next run handles it
          throw e;
        }
        const text = decodeUtf8(got.body);
        const applied = await this.store.transaction(async (tx) => {
          const cur = await tx.getNoteByPath(path);
          if (cur && cur.dirty && cur.deletedAt === null) return false; // typed meanwhile → conflict
          const ms = this.now().getTime();
          if (cur && cur.deletedAt !== null && cur.dirty && cur.body !== text) {
            // Unsynced text sitting in the phone trash: keep it there under another name.
            await this.moveAside(tx, cur);
          }
          const target = cur && (await tx.getNoteByPath(path));
          if (target) {
            await tx.updateNoteBody(target.id, text, ms, { dirty: false });
            if (target.deletedAt !== null) await tx.setDeleted(target.id, null);
          } else {
            await tx.insertNote({
              path,
              body: text,
              createdAt: ms,
              modifiedAt: ms,
              isDaily: isDailyPath(path, (await tx.getSettings()).journalFolder),
              dirty: false,
            });
          }
          await tx.putBase({
            path,
            kind: 'note',
            baseEtag: got.version,
            baseHash: sha256Hex(got.body),
            syncedAt: ms,
          });
          return true;
        });
        if (applied) result.pulled++;
        else await this.conflict(path, result);
        return;
      }
      case 'conflict':
        await this.conflict(path, result);
        return;
      case 'deleteRemote': {
        try {
          await this.remote.delete(path, { kind: 'ifMatch', version: action.checkEtag });
        } catch (e) {
          if (e instanceof PreconditionFailed) {
            // Changed remotely after we listed: edit wins over delete.
            await this.execute(path, { kind: 'restoreFromRemote' }, result);
            return;
          }
          throw e;
        }
        await this.store.deleteBase(path);
        result.deleted++;
        return;
      }
      case 'trashLocal': {
        await this.store.transaction(async (tx) => {
          const cur = await tx.getNoteByPath(path);
          if (cur && cur.dirty) return; // edited meanwhile: next run re-uploads it
          if (cur && cur.deletedAt === null) await tx.setDeleted(cur.id, this.now().getTime());
          await tx.deleteBase(path);
        });
        result.deleted++;
        return;
      }
      case 'forgetBase':
        await this.store.deleteBase(path);
        return;
    }
  }

  /**
   * Both sides changed. The note keeps the remote version; the local text moves to a new note
   * `<title> (conflict <device> YYYY-MM-DD HHmm).md` in the same folder, uploaded on the next pass.
   */
  private async conflict(path: string, result: SyncResult): Promise<void> {
    let got: { body: Uint8Array; version: string } | null = null;
    try {
      got = await this.remote.get(path);
    } catch (e) {
      if (!(e instanceof NotFound)) throw e;
    }
    const copyPath = await this.store.transaction(async (tx) => {
      const cur = await tx.getNoteByPath(path);
      const ms = this.now().getTime();
      if (!got) {
        // Remote vanished meanwhile: nothing to conflict with; upload ours as new next time.
        if (cur) await tx.setDirty(cur.id, true);
        await tx.deleteBase(path);
        return null;
      }
      const text = decodeUtf8(got.body);
      let made: string | null = null;
      if (cur && cur.body !== text) {
        const folder = parentPath(path);
        const stamp = stampMinutes(localParts(this.now(), this.timeZone));
        const wanted = sanitizeTitle(
          `${titleFromPath(path)} (conflict ${this.deviceName} ${stamp})`,
        );
        const taken = (await tx.listAllNotes())
          .filter((n) => n.folderPath === folder)
          .map((n) => n.title);
        made = notePath(folder, uniqueTitle(wanted, taken));
        await tx.insertNote({
          path: made,
          body: cur.body,
          createdAt: ms,
          modifiedAt: ms,
          isDaily: false,
          conflictOf: path,
          dirty: true,
        });
      }
      if (cur) {
        await tx.updateNoteBody(cur.id, text, ms, { dirty: false });
        if (cur.deletedAt !== null) await tx.setDeleted(cur.id, null);
      } else {
        await tx.insertNote({
          path,
          body: text,
          createdAt: ms,
          modifiedAt: ms,
          isDaily: false,
          dirty: false,
        });
      }
      await tx.putBase({
        path,
        kind: 'note',
        baseEtag: got.version,
        baseHash: sha256Hex(got.body),
        syncedAt: ms,
      });
      return made;
    });
    if (copyPath) result.conflicts.push(copyPath);
    result.pulled++;
  }

  /** Renames a note to a free name in its folder (used to keep trashed unsynced text). */
  private async moveAside(tx: LocalStoreTx, note: Note): Promise<void> {
    const taken = (await tx.listAllNotes())
      .filter((n) => n.folderPath === note.folderPath)
      .map((n) => n.title);
    await tx.moveNote(note.id, notePath(note.folderPath, uniqueTitle(note.title, taken)), false);
  }

  private async pullMarker(path: string): Promise<void> {
    const folder = parentPath(normalizePath(path));
    if (folder === '') return;
    await this.store.transaction(async (tx) => {
      await tx.ensureFolder(folder);
      await tx.setFolderMarker(folder, true);
    });
  }

  /** Writes `.keep` for empty folders the user created, so they exist in the bucket too. */
  private async pushMarkers(
    remoteNotes: Map<string, RemoteEntry>,
    listing: RemoteEntry[],
  ): Promise<void> {
    const remoteKeys = new Set(listing.map((e) => normalizePath(e.path)));
    const prefixes = new Set<string>();
    for (const p of remoteNotes.keys()) {
      const segs = splitPath(p);
      for (let i = 1; i < segs.length; i++) prefixes.add(segs.slice(0, i).join('/'));
    }
    const notePaths = await this.store.listNotePaths();
    for (const p of notePaths) {
      const segs = splitPath(p);
      for (let i = 1; i < segs.length; i++) prefixes.add(segs.slice(0, i).join('/'));
    }
    for (const f of await this.store.listFolders()) {
      if (!f.hasMarker || prefixes.has(f.path) || baseName(f.path).startsWith('.')) continue;
      const key = `${f.path}/${MARKER}`;
      if (remoteKeys.has(key)) continue;
      try {
        await this.remote.put(
          key,
          new Uint8Array(),
          { kind: 'ifAbsent' },
          'application/octet-stream',
        );
      } catch (e) {
        if (!(e instanceof PreconditionFailed)) throw e;
      }
    }
  }
}
