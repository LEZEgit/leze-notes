# Contract: StorageAdapter (packages/core)

Every backend (R2 in v1, Google Drive later) implements this interface. The sync engine depends only on it.

```ts
type Version = string;            // opaque: S3 ETag, Drive revision id, …

interface RemoteEntry { path: string; version: Version; size: number; }

type Precondition =
  | { kind: 'none' }
  | { kind: 'ifMatch'; version: Version }      // update only if unchanged
  | { kind: 'ifAbsent' };                      // create only if missing

interface StorageAdapter {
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

class PreconditionFailed extends Error {}
class AuthError extends Error {}        // 401/403 → sync status "error", not retried
class TransientError extends Error {}   // network, 5xx, 429 → retried with backoff
```

## R2 implementation notes

- Endpoint `https://<account_id>.r2.cloudflarestorage.com`, region `auto`, path-style addressing, SigV4.
- `put` with `ifMatch` → `If-Match`; `ifAbsent` → `If-None-Match: *`; 412 → `PreconditionFailed`.
- `delete` with `ifMatch` → `head` first; mismatch → `PreconditionFailed`; then unconditional `DeleteObject` (R2 has no conditional delete; research R6).
- `copy` with `ifAbsent` → `cf-copy-destination-if-none-match: *` (beta; fallback get + put).
