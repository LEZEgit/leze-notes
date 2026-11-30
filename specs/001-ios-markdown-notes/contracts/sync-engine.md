# Contract: sync engine (packages/core)

## API

```ts
interface SyncEngine {
  /** Run one full reconciliation. Safe to call concurrently (calls coalesce). */
  sync(reason: 'launch' | 'foreground' | 'edit' | 'poll' | 'manual' | 'background'): Promise<SyncResult>;
  status(): SyncStatus;                        // synced | pending | offline | error(reason)
  onStatusChange(cb: (s: SyncStatus) => void): () => void;
}

interface SyncResult { pulled: number; pushed: number; deleted: number; conflicts: string[]; errors: string[]; }
```

The engine depends on `StorageAdapter` ([storage-adapter.md](storage-adapter.md)) and a `LocalStore` interface implemented by the app over SQLite (transactions, notes, attachments, sync base, op queue).

## Algorithm (one run)

1. **List** remote → map `path → version`.
2. **Plan**: for every path in (local ∪ remote ∪ base) compute an action with the pure function `decide(local, base, remote)` (table in [sync-model.md §3](../sync-model.md)). `decide` has no I/O and is exhaustively unit-tested.
3. **Enqueue** ops (attachments before the notes that link them; copies before deletes).
4. **Execute** ops in order. On success, update `SyncBase` in the same local transaction as clearing `dirty`. On `PreconditionFailed`, re-plan that path (it becomes a conflict or a pull).
5. **Report** status.

## Invariants (tested)

- No local edit is discarded: after any sequence of interleaved local edits, remote edits and interrupted runs, every distinct content ever saved locally exists either in the note, a conflict copy, the remote, or the trash.
- Base is advanced only after the remote confirmed the write.
- Re-running an interrupted run converges to the same result (idempotency).
- Timestamps are never inputs to `decide`.
