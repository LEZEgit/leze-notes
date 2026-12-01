/**
 * In-memory LocalStore for tests (T045). Behaves like the SQLite store, including transactions
 * (snapshot + rollback on throw).
 */
import type { ListNotesOptions, LocalStore, LocalStoreTx, NewNote } from '../local/LocalStore';
import {
  ancestorFolders,
  baseName,
  normalizePath,
  parentPath,
  titleFromPath,
} from '../model/paths';
import {
  DEFAULT_SETTINGS,
  type Attachment,
  type Folder,
  type Note,
  type NoteSummary,
  type Op,
  type Settings,
  type StorageTarget,
  type SyncBase,
} from '../model/types';
import { compareNotes, snippetOf } from '../notes/listing';

interface State {
  folders: Map<string, Folder>;
  notes: Map<number, Note>;
  attachments: Map<string, Attachment>;
  noteAttachments: Map<number, string[]>;
  bases: Map<string, SyncBase>;
  ops: Map<number, Op>;
  settings: Settings;
  target: StorageTarget | null;
  nextNoteId: number;
  nextOpId: number;
}

function clone(s: State): State {
  const copyMap = <K, V extends object>(m: Map<K, V>) =>
    new Map([...m].map(([k, v]) => [k, (Array.isArray(v) ? [...v] : { ...v }) as V]));
  return {
    ...s,
    folders: copyMap(s.folders),
    notes: copyMap(s.notes),
    attachments: copyMap(s.attachments),
    noteAttachments: copyMap(s.noteAttachments),
    bases: copyMap(s.bases),
    ops: copyMap(s.ops),
    settings: { ...s.settings },
    target: s.target ? { ...s.target } : null,
  };
}

export class MemoryLocalStore implements LocalStore {
  private s: State = {
    folders: new Map(),
    notes: new Map(),
    attachments: new Map(),
    noteAttachments: new Map(),
    bases: new Map(),
    ops: new Map(),
    settings: { ...DEFAULT_SETTINGS },
    target: null,
    nextNoteId: 1,
    nextOpId: 1,
  };
  private txDepth = 0;

  async transaction<T>(fn: (tx: LocalStoreTx) => Promise<T>): Promise<T> {
    if (this.txDepth > 0) return fn(this);
    const snapshot = clone(this.s);
    this.txDepth++;
    try {
      return await fn(this);
    } catch (e) {
      this.s = snapshot;
      throw e;
    } finally {
      this.txDepth--;
    }
  }

  // Folders
  async getFolder(path: string) {
    const f = this.s.folders.get(normalizePath(path));
    return f ? { ...f } : null;
  }
  async listFolders() {
    return [...this.s.folders.values()].map((f) => ({ ...f }));
  }
  async ensureFolder(path: string) {
    const p = normalizePath(path);
    if (p === '') return;
    for (const a of ancestorFolders(p + '/x')) {
      if (!this.s.folders.has(a)) {
        this.s.folders.set(a, {
          path: a,
          parentPath: parentPath(a),
          name: baseName(a),
          collapsed: false,
          hasMarker: false,
        });
      }
    }
  }
  async setFolderCollapsed(path: string, collapsed: boolean) {
    const f = this.s.folders.get(normalizePath(path));
    if (f) f.collapsed = collapsed;
  }
  async setFolderMarker(path: string, hasMarker: boolean) {
    const f = this.s.folders.get(normalizePath(path));
    if (f) f.hasMarker = hasMarker;
  }
  async deleteFolder(path: string) {
    this.s.folders.delete(normalizePath(path));
  }

  // Notes
  async getNote(id: number) {
    const n = this.s.notes.get(id);
    return n ? { ...n } : null;
  }
  async getNoteByPath(path: string) {
    const p = normalizePath(path);
    for (const n of this.s.notes.values()) if (n.path === p) return { ...n };
    return null;
  }
  async listNotes(opts: ListNotesOptions): Promise<NoteSummary[]> {
    const folder = normalizePath(opts.folderPath);
    return [...this.s.notes.values()]
      .filter((n) => n.deletedAt === null && n.folderPath === folder)
      .sort((a, b) => compareNotes(a, b, opts.sort))
      .map(toSummary);
  }
  async listNotePaths() {
    return [...this.s.notes.values()].filter((n) => n.deletedAt === null).map((n) => n.path);
  }
  async listAllNotes() {
    return [...this.s.notes.values()].map((n) => ({ ...n }));
  }
  async insertNote(n: NewNote): Promise<Note> {
    const path = normalizePath(n.path);
    if (await this.getNoteByPath(path))
      throw new Error(`UNIQUE constraint failed: note.path (${path})`);
    await this.ensureFolder(parentPath(path));
    const note: Note = {
      id: this.s.nextNoteId++,
      path,
      folderPath: parentPath(path),
      title: titleFromPath(path),
      body: n.body,
      createdAt: n.createdAt,
      modifiedAt: n.modifiedAt,
      pinned: false,
      isDaily: n.isDaily,
      conflictOf: n.conflictOf ?? null,
      deletedAt: null,
      dirty: n.dirty ?? true,
    };
    this.s.notes.set(note.id, note);
    return { ...note };
  }
  private mustGet(id: number): Note {
    const n = this.s.notes.get(id);
    if (!n) throw new Error(`note ${id} not found`);
    return n;
  }
  async updateNoteBody(id: number, body: string, modifiedAt: number, opts?: { dirty?: boolean }) {
    const n = this.mustGet(id);
    n.body = body;
    n.modifiedAt = modifiedAt;
    n.dirty = opts?.dirty ?? true;
  }
  async moveNote(id: number, newPath: string, isDaily: boolean) {
    const n = this.mustGet(id);
    const p = normalizePath(newPath);
    const clash = await this.getNoteByPath(p);
    if (clash && clash.id !== id) throw new Error(`UNIQUE constraint failed: note.path (${p})`);
    await this.ensureFolder(parentPath(p));
    n.path = p;
    n.folderPath = parentPath(p);
    n.title = titleFromPath(p);
    n.isDaily = isDaily;
    n.dirty = true;
  }
  async setPinned(id: number, pinned: boolean) {
    this.mustGet(id).pinned = pinned;
  }
  async setDirty(id: number, dirty: boolean) {
    this.mustGet(id).dirty = dirty;
  }
  async setDeleted(id: number, at: number | null) {
    this.mustGet(id).deletedAt = at;
  }
  async listTrash() {
    return [...this.s.notes.values()]
      .filter((n) => n.deletedAt !== null)
      .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0))
      .map(toSummary);
  }
  async purgeNote(id: number) {
    this.s.notes.delete(id);
    this.s.noteAttachments.delete(id);
  }

  // Attachments
  async getAttachment(path: string) {
    const a = this.s.attachments.get(path);
    return a ? { ...a } : null;
  }
  async upsertAttachment(a: Attachment) {
    this.s.attachments.set(a.path, { ...a });
  }
  async listAttachments() {
    return [...this.s.attachments.values()].map((a) => ({ ...a }));
  }
  async deleteAttachment(path: string) {
    this.s.attachments.delete(path);
  }
  async setNoteAttachments(noteId: number, paths: string[]) {
    this.s.noteAttachments.set(noteId, [...paths]);
  }

  // Sync state
  async getBase(path: string) {
    const b = this.s.bases.get(path);
    return b ? { ...b } : null;
  }
  async listBases() {
    return [...this.s.bases.values()].map((b) => ({ ...b }));
  }
  async putBase(b: SyncBase) {
    this.s.bases.set(b.path, { ...b });
  }
  async deleteBase(path: string) {
    this.s.bases.delete(path);
  }
  async enqueueOp(op: Omit<Op, 'id' | 'attempts' | 'lastError'>) {
    const id = this.s.nextOpId++;
    this.s.ops.set(id, { ...op, id, attempts: 0, lastError: null });
    return id;
  }
  async listOps() {
    return [...this.s.ops.values()].sort((a, b) => a.id - b.id).map((o) => ({ ...o }));
  }
  async updateOp(id: number, patch: Partial<Pick<Op, 'attempts' | 'lastError'>>) {
    const o = this.s.ops.get(id);
    if (o) Object.assign(o, patch);
  }
  async deleteOp(id: number) {
    this.s.ops.delete(id);
  }

  // Settings
  async getSettings() {
    return { ...this.s.settings };
  }
  async updateSettings(patch: Partial<Settings>) {
    this.s.settings = { ...this.s.settings, ...patch };
  }
  async getStorageTarget() {
    return this.s.target ? { ...this.s.target } : null;
  }
  async setStorageTarget(t: StorageTarget | null) {
    this.s.target = t ? { ...t } : null;
  }
}

function toSummary(n: Note): NoteSummary {
  return {
    id: n.id,
    path: n.path,
    folderPath: n.folderPath,
    title: n.title,
    snippet: snippetOf(n.body),
    createdAt: n.createdAt,
    modifiedAt: n.modifiedAt,
    pinned: n.pinned,
    isDaily: n.isDaily,
    conflictOf: n.conflictOf,
  };
}
