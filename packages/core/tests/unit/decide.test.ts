import { describe, expect, it } from 'vitest';
import { decide, type Action, type BaseSide, type LocalSide, type RemoteSide } from '../../src/sync/decide';

const clean: LocalSide = { active: true, dirty: false };
const edited: LocalSide = { active: true, dirty: true };
const trashed: LocalSide = { active: false, dirty: false };
const base: BaseSide = { etag: 'e1' };
const same: RemoteSide = { etag: 'e1' };
const changed: RemoteSide = { etag: 'e2' };

// One row per line of sync-model.md §3, plus the edge cases it implies.
const TABLE: [string, LocalSide | null, BaseSide | null, RemoteSide | null, Action['kind']][] = [
  ['same / same → nothing', clean, base, same, 'none'],
  ['changed / same → push', edited, base, same, 'push'],
  ['same / changed → pull', clean, base, changed, 'pull'],
  ['changed / changed → conflict', edited, base, changed, 'conflict'],
  ['new locally / absent → push new', edited, null, null, 'pushNew'],
  ['absent / new remotely → pull', null, null, same, 'pull'],
  ['deleted locally / same → delete remote', null, base, same, 'deleteRemote'],
  ['trashed locally / same → delete remote', trashed, base, same, 'deleteRemote'],
  ['deleted locally / changed → restore (edit wins)', null, base, changed, 'restoreFromRemote'],
  ['trashed locally / changed → restore (edit wins)', trashed, base, changed, 'restoreFromRemote'],
  ['same / deleted remotely → trash locally', clean, base, null, 'trashLocal'],
  ['changed / deleted remotely → re-upload (edit wins)', edited, base, null, 'pushNew'],
  ['gone on both sides → forget base', null, base, null, 'forgetBase'],
  ['trashed and gone remotely → forget base', trashed, base, null, 'forgetBase'],
  ['created on both sides → conflict', edited, null, same, 'conflict'],
  ['trashed before first sync, remote absent → nothing', trashed, null, null, 'none'],
  ['trashed before first sync, remote has one → nothing', trashed, null, same, 'none'],
  ['nothing anywhere → nothing', null, null, null, 'none'],
];

describe('decide', () => {
  it.each(TABLE)('%s', (_name, local, b, remote, expected) => {
    expect(decide(local, b, remote).kind).toBe(expected);
  });

  it('push is conditional on the base etag', () => {
    expect(decide(edited, base, same)).toEqual({ kind: 'push', ifMatch: 'e1' });
  });

  it('delete is checked against the base etag', () => {
    expect(decide(null, base, same)).toEqual({ kind: 'deleteRemote', checkEtag: 'e1' });
  });

  it('never loses a local edit: every dirty active local leads to push, pushNew or conflict', () => {
    for (const b of [null, base]) {
      for (const r of [null, same, changed]) {
        expect(['push', 'pushNew', 'conflict']).toContain(decide(edited, b, r).kind);
      }
    }
  });
});
