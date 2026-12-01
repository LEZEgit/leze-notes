/**
 * The sync decision table (sync-model.md §3), as a pure function. No I/O, no timestamps:
 * only ETags (remote versions) and the local dirty flag decide what happens.
 */

export interface LocalSide {
  /** The note is active (not trashed). A trashed note counts as deleted locally. */
  active: boolean;
  /** Changed since the last confirmed sync. */
  dirty: boolean;
}

export interface BaseSide {
  /** Remote version at the last successful sync. */
  etag: string;
}

export interface RemoteSide {
  etag: string;
}

export type Action =
  /** Nothing to do. */
  | { kind: 'none' }
  /** Upload local changes, only if the remote is still at the base version (If-Match). */
  | { kind: 'push'; ifMatch: string }
  /** Upload a note the remote never had, or no longer has (If-None-Match: *). */
  | { kind: 'pushNew' }
  /** Download and overwrite local (local is unchanged). */
  | { kind: 'pull' }
  /** Both changed: keep remote in the note, save local as a conflict copy and push that. */
  | { kind: 'conflict' }
  /** Delete remote after confirming it is still at the base version (R2 has no conditional DELETE). */
  | { kind: 'deleteRemote'; checkEtag: string }
  /** Remote is gone and local is unchanged: move the local note to trash. */
  | { kind: 'trashLocal' }
  /** Deleted locally but changed remotely: edit wins, bring the remote version back. */
  | { kind: 'restoreFromRemote' }
  /** Gone on both sides: drop the base record. */
  | { kind: 'forgetBase' };

/**
 * `local` is null when no local row exists for the path; `base` null when the path never synced;
 * `remote` null when the bucket has no object at the path.
 */
export function decide(local: LocalSide | null, base: BaseSide | null, remote: RemoteSide | null): Action {
  const hasLocal = local !== null && local.active;
  const localGoneAfterSync = base !== null && !hasLocal; // deleted or trashed locally

  if (base === null) {
    if (hasLocal && remote === null) return { kind: 'pushNew' };
    // A note trashed on the phone before it ever synced does not block a remote note at that path.
    if (!hasLocal && remote !== null) return { kind: 'pull' };
    if (hasLocal && remote !== null) {
      // Both created the same path independently. We can't compare content without downloading,
      // so treat it as a conflict: the remote keeps the name, local becomes a conflict copy.
      return { kind: 'conflict' };
    }
    return { kind: 'none' };
  }

  const remoteChanged = remote !== null && remote.etag !== base.etag;
  const remoteGone = remote === null;

  if (localGoneAfterSync) {
    if (remoteGone) return { kind: 'forgetBase' };
    if (remoteChanged) return { kind: 'restoreFromRemote' }; // edit wins over delete
    return { kind: 'deleteRemote', checkEtag: base.etag };
  }

  const localChanged = local!.dirty;
  if (remoteGone) return localChanged ? { kind: 'pushNew' } : { kind: 'trashLocal' }; // edit wins over delete
  if (localChanged && remoteChanged) return { kind: 'conflict' };
  if (localChanged) return { kind: 'push', ifMatch: base.etag };
  if (remoteChanged) return { kind: 'pull' };
  return { kind: 'none' };
}
