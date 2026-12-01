/**
 * Domain types. Mirrors specs/001-ios-markdown-notes/data-model.md.
 *
 * Paths are always bucket-relative, `/`-separated, NFC-normalized and have no leading slash.
 * The root folder is the empty string `""`.
 */

/** Milliseconds since the Unix epoch. Used for display and sorting only, never to resolve conflicts. */
export type EpochMs = number;

export interface Folder {
  /** e.g. `Journal/2026`. Root (`""`) is implicit and never stored. */
  path: string;
  /** Path minus the last segment (`""` for top-level folders). */
  parentPath: string;
  /** Last path segment. */
  name: string;
  /** Tree UI state (FR-011). Local only. */
  collapsed: boolean;
  /** Whether `<path>/.keep` exists or must be created because the folder is empty. */
  hasMarker: boolean;
}

export interface Note {
  /** Local row id. Never leaves the device. */
  id: number;
  /** `<folder>/<title>.md`. The note's identity in the bucket. */
  path: string;
  folderPath: string;
  /** File name without `.md` (FR-005). */
  title: string;
  /** Full Markdown, UTF-8. */
  body: string;
  createdAt: EpochMs;
  modifiedAt: EpochMs;
  /** Local only (FR-013). */
  pinned: boolean;
  /** Derived: path matches `<journal folder>/YYYY/YYYY-MM-DD.md`. */
  isDaily: boolean;
  /** For a conflict copy: the path of the original note. */
  conflictOf: string | null;
  /** Set when the note is in the phone trash. */
  deletedAt: EpochMs | null;
  /** Set on every local save; cleared when a push is confirmed. */
  dirty: boolean;
}

/** Lightweight note row for lists (no body). */
export interface NoteSummary {
  id: number;
  path: string;
  folderPath: string;
  title: string;
  snippet: string;
  createdAt: EpochMs;
  modifiedAt: EpochMs;
  pinned: boolean;
  isDaily: boolean;
  conflictOf: string | null;
}

export interface Attachment {
  /** `<folder>/_attachments/YYYYMMDD-HHmmss-xxxxxx.<ext>` */
  path: string;
  /** File in the app document directory. `null` until downloaded. */
  localUri: string | null;
  bytes: number;
  /** Updated when any note body links it. `null` means orphan. */
  lastReferencedAt: EpochMs | null;
  deletedAt: EpochMs | null;
}

export type SyncKind = 'note' | 'attachment' | 'marker';

/** The state of a remote object at the last successful sync. */
export interface SyncBase {
  path: string;
  kind: SyncKind;
  baseEtag: string;
  /** SHA-256 (hex) of the content at the last successful sync. */
  baseHash: string;
  syncedAt: EpochMs;
}

export type OpType = 'put' | 'delete' | 'copy' | 'get';

/** `if-match:<etag>` · `if-none-match:*` · `check-etag:<etag>` (delete) · `none` */
export type OpPrecondition = string;

export interface Op {
  /** FIFO order. */
  id: number;
  type: OpType;
  path: string;
  destPath: string | null;
  precondition: OpPrecondition;
  dependsOn: number | null;
  attempts: number;
  lastError: string | null;
}

export type StorageKind = 'r2' | 'gdrive';

/** Non-secret part of a storage target. Secrets live in the Keychain only (FR-040). */
export interface StorageTarget {
  kind: StorageKind;
  endpoint: string;
  bucket: string;
  accountId: string;
}

export type SortOrder = 'modified' | 'created' | 'title';

export interface Settings {
  journalFolder: string;
  appLockEnabled: boolean;
  sortOrder: SortOrder;
  lastSyncAt: EpochMs | null;
  lastSyncError: string | null;
}

export const DEFAULT_SETTINGS: Settings = {
  journalFolder: 'Journal',
  appLockEnabled: false,
  sortOrder: 'modified',
  lastSyncAt: null,
  lastSyncError: null,
};

export type SyncStatus =
  | { state: 'synced' }
  | { state: 'pending' }
  | { state: 'offline' }
  | { state: 'error'; reason: string };
