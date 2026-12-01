/**
 * Storage backend interface (contracts/storage-adapter.md). R2 in v1, Google Drive later.
 * The sync engine depends only on this.
 */

/** Opaque version: S3 ETag, Drive revision id, … */
export type Version = string;

export interface RemoteEntry {
  path: string;
  version: Version;
  size: number;
}

export type Precondition =
  | { kind: 'none' }
  /** Update only if unchanged since `version`. */
  | { kind: 'ifMatch'; version: Version }
  /** Create only if missing. */
  | { kind: 'ifAbsent' };

export interface StorageAdapter {
  /** All objects under the root, paginated internally. */
  list(): Promise<RemoteEntry[]>;
  get(path: string): Promise<{ body: Uint8Array; version: Version }>;
  head(path: string): Promise<RemoteEntry | null>;
  /** Throws PreconditionFailed when the condition does not hold. */
  put(path: string, body: Uint8Array, cond: Precondition, contentType: string): Promise<Version>;
  /** Best-effort conditional: implementations without native support do head-then-delete. */
  delete(path: string, cond: Precondition): Promise<void>;
  copy(from: string, to: string, cond: Precondition): Promise<Version>;
  /** Cheap credentials/permissions check used by setup. */
  probe(): Promise<void>;
}

export class PreconditionFailed extends Error {
  override name = 'PreconditionFailed';
}
/** 401/403: sync status "error", not retried. */
export class AuthError extends Error {
  override name = 'AuthError';
}
/** Network, 5xx, 429: retried with backoff. */
export class TransientError extends Error {
  override name = 'TransientError';
}
export class NotFound extends Error {
  override name = 'NotFound';
}
