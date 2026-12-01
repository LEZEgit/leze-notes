/**
 * LocalStore over SQLite (T016).
 *
 * Every call outside an explicit transaction still runs in its own serialized transaction, so a
 * save from the editor can never be swept into (and rolled back with) another transaction.
 * The FTS index is maintained by triggers (schema.ts), in the same transaction as the note row.
 *
 * Do not call the store itself from inside `transaction(fn)`; use the `tx` argument.
 */
import {
  DEFAULT_SETTINGS,
  ancestorFolders,
  baseName,
  normalizePath,
  parentPath,
  snippetOf,
  titleFromPath,
  type Attachment,
  type EpochMs,
  type Folder,
  type ListNotesOptions,
  type LocalStore,
  type LocalStoreTx,
  type NewNote,
  type Note,
  type NoteSummary,
  type Op,
  type Settings,
  type StorageTarget,
  type SyncBase,
} from '@leze/core';
import type { Database, SqlValue } from './Database';

interface FolderRow {
  path: string;
  parent_path: string;
  name: string;
  collapsed: number;
  has_marker: number;
}
interface NoteRow {
  id: number;
  path: string;
  folder_path: string;
  title: string;
  body: string;
  created_at: number;
  modified_at: number;
  pinned: number;
  is_daily: number;
  conflict_of: string | null;
  deleted_at: number | null;
  dirty: number;
}
function toAttachment(r: AttachmentRow): Attachment {
  return {
    path: r.path,
    localUri: r.local_uri,
    bytes: r.bytes,
    lastReferencedAt: r.last_referenced_at,
    deletedAt: r.deleted_at,
  };
}

interface AttachmentRow {
  path: string;
  local_uri: string | null;
  bytes: number;
  last_referenced_at: number | null;
  deleted_at: number | null;
}
interface BaseRow {
  path: string;
  kind: SyncBase['kind'];
  base_etag: string;
  base_hash: string;
  synced_at: number;
}
interface OpRow {
  id: number;
  type: Op['type'];
  path: string;
  dest_path: string | null;
  precondition: string;
  depends_on: number | null;
  attempts: number;
  last_error: string | null;
}

const toFolder = (r: FolderRow): Folder => ({
  path: r.path,
  parentPath: r.parent_path,
  name: r.name,
  collapsed: !!r.collapsed,
  hasMarker: !!r.has_marker,
});

const toNote = (r: NoteRow): Note => ({
  id: r.id,
  path: r.path,
  folderPath: r.folder_path,
  title: r.title,
  body: r.body,
  createdAt: r.created_at,
  modifiedAt: r.modified_at,
  pinned: !!r.pinned,
  isDaily: !!r.is_daily,
  conflictOf: r.conflict_of,
  deletedAt: r.deleted_at,
  dirty: !!r.dirty,
});

/** Lists only need the start of the body for the snippet. */
const SUMMARY_COLS =
  'id, path, folder_path, title, substr(body, 1, 600) AS body, created_at, modified_at, pinned, is_daily, conflict_of';

const toSummary = (r: NoteRow): NoteSummary => ({
  id: r.id,
  path: r.path,
  folderPath: r.folder_path,
  title: r.title,
  snippet: snippetOf(r.body),
  createdAt: r.created_at,
  modifiedAt: r.modified_at,
  pinned: !!r.pinned,
  isDaily: !!r.is_daily,
  conflictOf: r.conflict_of,
});

const ORDER: Record<ListNotesOptions['sort'], string> = {
  modified: 'pinned DESC, modified_at DESC, id ASC',
  created: 'pinned DESC, created_at DESC, id ASC',
  title: 'pinned DESC, title COLLATE NOCASE ASC, id ASC',
};

const b = (v: boolean): number => (v ? 1 : 0);

class SqliteTx implements LocalStoreTx {
  constructor(private readonly db: Database) {}

  // ------------------------------------------------------------ folders
  async getFolder(path: string) {
    const r = await this.db.get<FolderRow>('SELECT * FROM folder WHERE path = ?', [
      normalizePath(path),
    ]);
    return r ? toFolder(r) : null;
  }
  async listFolders() {
    return (await this.db.all<FolderRow>('SELECT * FROM folder ORDER BY path')).map(toFolder);
  }
  async ensureFolder(path: string) {
    const p = normalizePath(path);
    if (p === '') return;
    for (const a of ancestorFolders(p + '/x')) {
      await this.db.run('INSERT OR IGNORE INTO folder (path, parent_path, name) VALUES (?, ?, ?)', [
        a,
        parentPath(a),
        baseName(a),
      ]);
    }
  }
  async setFolderCollapsed(path: string, collapsed: boolean) {
    await this.db.run('UPDATE folder SET collapsed = ? WHERE path = ?', [
      b(collapsed),
      normalizePath(path),
    ]);
  }
  async setFolderMarker(path: string, hasMarker: boolean) {
    await this.db.run('UPDATE folder SET has_marker = ? WHERE path = ?', [
      b(hasMarker),
      normalizePath(path),
    ]);
  }
  async deleteFolder(path: string) {
    await this.db.run('DELETE FROM folder WHERE path = ?', [normalizePath(path)]);
  }

  // ------------------------------------------------------------ notes
  async getNote(id: number) {
    const r = await this.db.get<NoteRow>('SELECT * FROM note WHERE id = ?', [id]);
    return r ? toNote(r) : null;
  }
  async getNoteByPath(path: string) {
    const r = await this.db.get<NoteRow>('SELECT * FROM note WHERE path = ?', [
      normalizePath(path),
    ]);
    return r ? toNote(r) : null;
  }
  async listNotes(opts: ListNotesOptions) {
    const rows = await this.db.all<NoteRow>(
      `SELECT ${SUMMARY_COLS} FROM note WHERE folder_path = ? AND deleted_at IS NULL ORDER BY ${ORDER[opts.sort]}`,
      [normalizePath(opts.folderPath)],
    );
    return rows.map(toSummary);
  }
  async listNotePaths() {
    const rows = await this.db.all<{ path: string }>(
      'SELECT path FROM note WHERE deleted_at IS NULL',
    );
    return rows.map((r) => r.path);
  }
  async listAllNotes() {
    return (await this.db.all<NoteRow>('SELECT * FROM note ORDER BY id')).map(toNote);
  }
  async insertNote(n: NewNote): Promise<Note> {
    const path = normalizePath(n.path);
    const folder = parentPath(path);
    await this.ensureFolder(folder);
    const r = await this.db.run(
      `INSERT INTO note (path, folder_path, title, body, created_at, modified_at, is_daily, conflict_of, dirty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        path,
        folder,
        titleFromPath(path),
        n.body,
        n.createdAt,
        n.modifiedAt,
        b(n.isDaily),
        n.conflictOf ?? null,
        b(n.dirty ?? true),
      ],
    );
    const note = await this.getNote(r.lastInsertRowId);
    if (!note) throw new Error('insert failed');
    return note;
  }
  async updateNoteBody(id: number, body: string, modifiedAt: EpochMs, opts?: { dirty?: boolean }) {
    await this.db.run('UPDATE note SET body = ?, modified_at = ?, dirty = ? WHERE id = ?', [
      body,
      modifiedAt,
      b(opts?.dirty ?? true),
      id,
    ]);
  }
  async moveNote(id: number, newPath: string, isDaily: boolean) {
    const p = normalizePath(newPath);
    await this.ensureFolder(parentPath(p));
    await this.db.run(
      'UPDATE note SET path = ?, folder_path = ?, title = ?, is_daily = ?, dirty = 1 WHERE id = ?',
      [p, parentPath(p), titleFromPath(p), b(isDaily), id],
    );
  }
  async setPinned(id: number, pinned: boolean) {
    await this.db.run('UPDATE note SET pinned = ? WHERE id = ?', [b(pinned), id]);
  }
  async setDirty(id: number, dirty: boolean) {
    await this.db.run('UPDATE note SET dirty = ? WHERE id = ?', [b(dirty), id]);
  }
  async setDeleted(id: number, at: EpochMs | null) {
    await this.db.run('UPDATE note SET deleted_at = ? WHERE id = ?', [at, id]);
  }
  async listTrash() {
    const rows = await this.db.all<NoteRow>(
      `SELECT ${SUMMARY_COLS} FROM note WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC`,
    );
    return rows.map(toSummary);
  }
  async purgeNote(id: number) {
    await this.db.run('DELETE FROM note WHERE id = ?', [id]);
  }

  // ------------------------------------------------------------ attachments
  async getAttachment(path: string) {
    const r = await this.db.get<AttachmentRow>('SELECT * FROM attachment WHERE path = ?', [path]);
    return r ? toAttachment(r) : null;
  }
  async listAttachments() {
    return (await this.db.all<AttachmentRow>('SELECT * FROM attachment ORDER BY path')).map(
      toAttachment,
    );
  }
  async deleteAttachment(path: string) {
    await this.db.run('DELETE FROM attachment WHERE path = ?', [path]);
  }
  async upsertAttachment(a: Attachment) {
    await this.db.run(
      `INSERT INTO attachment (path, local_uri, bytes, last_referenced_at, deleted_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(path) DO UPDATE SET local_uri = excluded.local_uri, bytes = excluded.bytes,
         last_referenced_at = excluded.last_referenced_at, deleted_at = excluded.deleted_at`,
      [a.path, a.localUri, a.bytes, a.lastReferencedAt, a.deletedAt],
    );
  }
  async setNoteAttachments(noteId: number, paths: string[]) {
    await this.db.run('DELETE FROM note_attachment WHERE note_id = ?', [noteId]);
    for (const p of new Set(paths)) {
      await this.db.run('INSERT INTO note_attachment (note_id, attachment_path) VALUES (?, ?)', [
        noteId,
        p,
      ]);
    }
  }

  // ------------------------------------------------------------ sync state
  async getBase(path: string) {
    const r = await this.db.get<BaseRow>('SELECT * FROM sync_base WHERE path = ?', [path]);
    return r ? toBase(r) : null;
  }
  async listBases() {
    return (await this.db.all<BaseRow>('SELECT * FROM sync_base')).map(toBase);
  }
  async putBase(s: SyncBase) {
    await this.db.run(
      `INSERT INTO sync_base (path, kind, base_etag, base_hash, synced_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(path) DO UPDATE SET kind = excluded.kind, base_etag = excluded.base_etag,
         base_hash = excluded.base_hash, synced_at = excluded.synced_at`,
      [s.path, s.kind, s.baseEtag, s.baseHash, s.syncedAt],
    );
  }
  async deleteBase(path: string) {
    await this.db.run('DELETE FROM sync_base WHERE path = ?', [path]);
  }
  async enqueueOp(op: Omit<Op, 'id' | 'attempts' | 'lastError'>) {
    const r = await this.db.run(
      'INSERT INTO op (type, path, dest_path, precondition, depends_on) VALUES (?, ?, ?, ?, ?)',
      [op.type, op.path, op.destPath, op.precondition, op.dependsOn],
    );
    return r.lastInsertRowId;
  }
  async listOps() {
    const rows = await this.db.all<OpRow>('SELECT * FROM op ORDER BY id');
    return rows.map((r): Op => ({
      id: r.id,
      type: r.type,
      path: r.path,
      destPath: r.dest_path,
      precondition: r.precondition,
      dependsOn: r.depends_on,
      attempts: r.attempts,
      lastError: r.last_error,
    }));
  }
  async updateOp(id: number, patch: Partial<Pick<Op, 'attempts' | 'lastError'>>) {
    const sets: string[] = [];
    const params: SqlValue[] = [];
    if (patch.attempts !== undefined) {
      sets.push('attempts = ?');
      params.push(patch.attempts);
    }
    if (patch.lastError !== undefined) {
      sets.push('last_error = ?');
      params.push(patch.lastError);
    }
    if (sets.length)
      await this.db.run(`UPDATE op SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
  }
  async deleteOp(id: number) {
    await this.db.run('DELETE FROM op WHERE id = ?', [id]);
  }

  // ------------------------------------------------------------ settings
  async getSettings(): Promise<Settings> {
    const rows = await this.db.all<{ key: string; value: string }>(
      'SELECT key, value FROM settings',
    );
    const s: Settings = { ...DEFAULT_SETTINGS };
    for (const { key, value } of rows) {
      if (key in s) (s as unknown as Record<string, unknown>)[key] = JSON.parse(value);
    }
    return s;
  }
  async updateSettings(patch: Partial<Settings>) {
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      await this.db.run(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [key, JSON.stringify(value)],
      );
    }
  }
  async getStorageTarget(): Promise<StorageTarget | null> {
    const r = await this.db.get<{
      kind: StorageTarget['kind'];
      endpoint: string;
      bucket: string;
      account_id: string;
    }>('SELECT kind, endpoint, bucket, account_id FROM storage_target WHERE id = 1');
    return r
      ? { kind: r.kind, endpoint: r.endpoint, bucket: r.bucket, accountId: r.account_id }
      : null;
  }
  async setStorageTarget(t: StorageTarget | null) {
    await this.db.run('DELETE FROM storage_target');
    if (t) {
      await this.db.run(
        'INSERT INTO storage_target (id, kind, endpoint, bucket, account_id) VALUES (1, ?, ?, ?, ?)',
        [t.kind, t.endpoint, t.bucket, t.accountId],
      );
    }
  }
}

const toBase = (r: BaseRow): SyncBase => ({
  path: r.path,
  kind: r.kind,
  baseEtag: r.base_etag,
  baseHash: r.base_hash,
  syncedAt: r.synced_at,
});

export function createSqliteLocalStore(db: Database): LocalStore {
  const tx = new SqliteTx(db);
  const store: Record<string, unknown> = {
    transaction: <T>(fn: (t: LocalStoreTx) => Promise<T>) => db.transaction(() => fn(tx)),
  };
  for (const key of Object.getOwnPropertyNames(SqliteTx.prototype)) {
    if (key === 'constructor') continue;
    const method = (tx as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[key]!;
    store[key] = (...args: unknown[]) => db.transaction(() => method.apply(tx, args));
  }
  return store as unknown as LocalStore;
}
