/**
 * The local database, as seen by core logic (note service, sync engine).
 *
 * Implemented by the app over SQLite (`apps/mobile/src/db/SqliteLocalStore.ts`) and by an
 * in-memory fake for tests (`packages/core/src/testing/MemoryLocalStore.ts`).
 *
 * Rule (constitution I): every method that changes a note writes the note row, its search index
 * entry and the `dirty` flag together, in one transaction.
 */
import type {
  Attachment,
  EpochMs,
  Folder,
  Note,
  NoteSummary,
  Op,
  Settings,
  SortOrder,
  StorageTarget,
  SyncBase,
} from '../model/types';

export interface NewNote {
  path: string;
  body: string;
  createdAt: EpochMs;
  modifiedAt: EpochMs;
  isDaily: boolean;
  conflictOf?: string | null;
  /** Defaults to `true` (a new local note must be pushed). Pulls pass `false`. */
  dirty?: boolean;
}

export interface ListNotesOptions {
  folderPath: string;
  sort: SortOrder;
}

export interface LocalStoreTx {
  // Folders
  getFolder(path: string): Promise<Folder | null>;
  listFolders(): Promise<Folder[]>;
  /** Creates the folder and all missing ancestors. No-op for existing folders. */
  ensureFolder(path: string): Promise<void>;
  setFolderCollapsed(path: string, collapsed: boolean): Promise<void>;
  setFolderMarker(path: string, hasMarker: boolean): Promise<void>;
  /** Deletes the folder row only (callers move or trash its notes first). */
  deleteFolder(path: string): Promise<void>;

  // Notes
  getNote(id: number): Promise<Note | null>;
  getNoteByPath(path: string): Promise<Note | null>;
  /** Active (not trashed) notes in one folder, pinned first, then by `sort`. */
  listNotes(opts: ListNotesOptions): Promise<NoteSummary[]>;
  /** Paths of every active note (for the tree and collision checks). */
  listNotePaths(): Promise<string[]>;
  /** All notes including trashed ones (for sync planning). */
  listAllNotes(): Promise<Note[]>;
  insertNote(n: NewNote): Promise<Note>;
  /** Saves new text. Sets `dirty` and `modifiedAt` unless `opts.dirty === false` (a pull). */
  updateNoteBody(
    id: number,
    body: string,
    modifiedAt: EpochMs,
    opts?: { dirty?: boolean },
  ): Promise<void>;
  /** Changes the path (rename or move). Also updates `folderPath`, `title`, `isDaily`. */
  moveNote(id: number, newPath: string, isDaily: boolean): Promise<void>;
  setPinned(id: number, pinned: boolean): Promise<void>;
  setDirty(id: number, dirty: boolean): Promise<void>;
  /** Moves to trash (`deletedAt = at`) or restores (`at = null`). */
  setDeleted(id: number, at: EpochMs | null): Promise<void>;
  listTrash(): Promise<NoteSummary[]>;
  /** Removes the row and its search entry for good. */
  purgeNote(id: number): Promise<void>;

  // Attachments
  getAttachment(path: string): Promise<Attachment | null>;
  upsertAttachment(a: Attachment): Promise<void>;
  listAttachments(): Promise<Attachment[]>;
  deleteAttachment(path: string): Promise<void>;
  /** Replaces the set of attachments a note links to. */
  setNoteAttachments(noteId: number, paths: string[]): Promise<void>;

  // Sync state
  getBase(path: string): Promise<SyncBase | null>;
  listBases(): Promise<SyncBase[]>;
  putBase(b: SyncBase): Promise<void>;
  deleteBase(path: string): Promise<void>;
  enqueueOp(op: Omit<Op, 'id' | 'attempts' | 'lastError'>): Promise<number>;
  listOps(): Promise<Op[]>;
  updateOp(id: number, patch: Partial<Pick<Op, 'attempts' | 'lastError'>>): Promise<void>;
  deleteOp(id: number): Promise<void>;

  // Settings and storage target
  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  getStorageTarget(): Promise<StorageTarget | null>;
  setStorageTarget(t: StorageTarget | null): Promise<void>;
}

export interface LocalStore extends LocalStoreTx {
  /** Runs `fn` in one transaction. If it throws, nothing is written. */
  transaction<T>(fn: (tx: LocalStoreTx) => Promise<T>): Promise<T>;
}
