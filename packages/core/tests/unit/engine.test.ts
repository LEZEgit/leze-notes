import { beforeEach, describe, expect, it } from 'vitest';
import { NoteService } from '../../src/notes/NoteService';
import { TransientError, AuthError } from '../../src/storage/StorageAdapter';
import { SyncEngine, classifyKey } from '../../src/sync/engine';
import { MemoryLocalStore } from '../../src/testing/MemoryLocalStore';
import { MemoryStorageAdapter } from '../../src/testing/MemoryStorageAdapter';

let store: MemoryLocalStore;
let remote: MemoryStorageAdapter;
let notes: NoteService;
let engine: SyncEngine;
const now = () => new Date('2026-12-01T09:05:00Z');

beforeEach(() => {
  store = new MemoryLocalStore();
  remote = new MemoryStorageAdapter();
  notes = new NoteService(store, { now, timeZone: 'UTC' });
  engine = new SyncEngine(store, remote, { now, timeZone: 'UTC' });
});

const body = async (path: string) => (await store.getNoteByPath(path))?.body;

describe('SyncEngine', () => {
  it('pushes a new note and clears dirty only after the upload', async () => {
    const n = await notes.createNote('Work', '# Plan\nhello');
    const r = await engine.sync();
    expect(r.pushed).toBe(1);
    expect(remote.text('Work/Plan.md')).toBe('# Plan\nhello');
    expect((await store.getNote(n.id))?.dirty).toBe(false);
    expect((await store.getBase('Work/Plan.md'))?.baseEtag).toBe(remote.objects.get('Work/Plan.md')?.version);
    expect(engine.status()).toEqual({ state: 'synced' });
  });

  it('pulls notes written on the desktop, creating folders', async () => {
    remote.write('Ideas/Deep/Thing.md', 'from desktop');
    const r = await engine.sync();
    expect(r.pulled).toBe(1);
    expect(await body('Ideas/Deep/Thing.md')).toBe('from desktop');
    expect(await store.getFolder('Ideas/Deep')).not.toBeNull();
    expect((await store.getNoteByPath('Ideas/Deep/Thing.md'))?.dirty).toBe(false);
  });

  it('round-trips edits in both directions', async () => {
    const n = await notes.createNote('', 'Note');
    await engine.sync();
    await notes.saveNote(n.id, 'Note\nphone edit');
    await engine.sync();
    expect(remote.text('Note.md')).toBe('Note\nphone edit');
    remote.write('Note.md', 'Note\ndesktop edit');
    await engine.sync();
    expect(await body('Note.md')).toBe('Note\ndesktop edit');
  });

  it('keeps both versions when both sides changed', async () => {
    const n = await notes.createNote('Work', 'Plan');
    await engine.sync();
    await notes.saveNote(n.id, 'Plan\nphone');
    remote.write('Work/Plan.md', 'Plan\ndesktop');
    const r = await engine.sync();
    const copy = 'Work/Plan (conflict iPhone 2026-12-01 0905).md';
    expect(r.conflicts).toEqual([copy]);
    expect(await body('Work/Plan.md')).toBe('Plan\ndesktop');
    expect(await body(copy)).toBe('Plan\nphone');
    expect((await store.getNoteByPath(copy))?.conflictOf).toBe('Work/Plan.md');
    expect(remote.text(copy)).toBe('Plan\nphone'); // uploaded in the same run
    expect(remote.text('Work/Plan.md')).toBe('Plan\ndesktop');
  });

  it('turns a lost race on upload into a conflict copy (If-Match)', async () => {
    const n = await notes.createNote('', 'Race');
    await engine.sync();
    await notes.saveNote(n.id, 'Race\nphone');
    // Desktop writes after our list but before our put.
    const realPut = remote.put.bind(remote);
    let once = true;
    remote.put = async (p, b, c, t) => {
      if (once && p === 'Race.md') {
        once = false;
        remote.write('Race.md', 'Race\ndesktop');
      }
      return realPut(p, b, c, t);
    };
    const r = await engine.sync();
    expect(r.conflicts).toHaveLength(1);
    expect(await body('Race.md')).toBe('Race\ndesktop');
    expect(await body(r.conflicts[0]!)).toBe('Race\nphone');
  });

  it('does not overwrite text typed while a download is in flight', async () => {
    const n = await notes.createNote('', 'Typing');
    await engine.sync();
    remote.write('Typing.md', 'Typing\ndesktop');
    const realGet = remote.get.bind(remote);
    remote.get = async (p) => {
      const r = await realGet(p);
      if (p === 'Typing.md') await store.updateNoteBody(n.id, 'Typing\nphone', 1);
      remote.get = realGet;
      return r;
    };
    const r = await engine.sync();
    expect(r.conflicts).toHaveLength(1);
    expect(await body(r.conflicts[0]!)).toBe('Typing\nphone');
  });

  it('keeps dirty when the note changed during an upload', async () => {
    const n = await notes.createNote('', 'Up');
    const realPut = remote.put.bind(remote);
    remote.put = async (p, b, c, t) => {
      const v = await realPut(p, b, c, t);
      await store.updateNoteBody(n.id, 'Up\nmore', 1);
      remote.put = realPut;
      return v;
    };
    await engine.sync();
    expect((await store.getNote(n.id))?.dirty).toBe(true);
    await engine.sync();
    expect(remote.text('Up.md')).toBe('Up\nmore');
  });

  it('deletes remotely after a local delete, and trashes locally after a remote delete', async () => {
    const a = await notes.createNote('', 'A');
    await notes.createNote('', 'B');
    await engine.sync();
    await notes.trashNote(a.id);
    remote.objects.delete('B.md');
    const r = await engine.sync();
    expect(r.deleted).toBe(2);
    expect(remote.objects.has('A.md')).toBe(false);
    expect((await store.getNoteByPath('B.md'))?.deletedAt).not.toBeNull(); // in phone trash (FR-004)
    expect(await store.getBase('A.md')).toBeNull();
  });

  it('edit wins over delete, both ways', async () => {
    const a = await notes.createNote('', 'A');
    const b = await notes.createNote('', 'B');
    await engine.sync();
    // Deleted on phone, edited on desktop → comes back.
    await notes.trashNote(a.id);
    remote.write('A.md', 'A\ndesktop');
    // Edited on phone, deleted on desktop → re-uploaded.
    await notes.saveNote(b.id, 'B\nphone');
    remote.objects.delete('B.md');
    await engine.sync();
    expect((await store.getNote(a.id))?.deletedAt).toBeNull();
    expect(await body('A.md')).toBe('A\ndesktop');
    expect(remote.text('B.md')).toBe('B\nphone');
  });

  it('never uploads notes that were in Recently Deleted before the first sync', async () => {
    const old = await notes.createNote('', 'Lod');
    await notes.trashNote(old.id);
    const kept = await notes.createNote('', 'Keep');
    await engine.sync();
    expect([...remote.objects.keys()].filter((k) => k.endsWith('.md'))).toEqual(['Keep.md']);
    expect((await store.getNote(old.id))?.deletedAt).not.toBeNull();
    expect((await store.getNote(kept.id))?.dirty).toBe(false);
  });

  it('restoring from trash re-creates the file in the bucket', async () => {
    const a = await notes.createNote('', 'A');
    await engine.sync();
    await notes.trashNote(a.id);
    await engine.sync();
    expect(remote.objects.has('A.md')).toBe(false);
    await notes.restoreNote(a.id);
    await engine.sync();
    expect(remote.text('A.md')).toBe('A');
  });

  it('renames in the app become delete + create in the bucket', async () => {
    const a = await notes.createNote('Work', 'Old');
    await engine.sync();
    await notes.renameNote(a.id, 'New');
    await engine.sync();
    expect(remote.objects.has('Work/Old.md')).toBe(false);
    expect(remote.text('Work/New.md')).toBe('Old');
  });

  it('ignores dot-files and non-notes, and syncs empty folders as .keep', async () => {
    remote.write('.leze/probe', 'x');
    remote.write('.obsidian/workspace.json', '{}');
    remote.write('Docs/file.pdf', '%PDF');
    remote.write('Empty/.keep', '');
    await notes.createFolder('', 'Mine');
    await engine.sync();
    expect(await store.listNotePaths()).toEqual([]);
    expect(await store.getFolder('Empty')).not.toBeNull();
    expect(remote.objects.has('Mine/.keep')).toBe(true);
    expect(remote.text('Docs/file.pdf')).toBe('%PDF');
    expect(classifyKey('a/.hidden.md')).toBe('ignore');
  });

  it('tolerates a BOM and CRLF from desktop tools', async () => {
    remote.objects.set('Win.md', { body: new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('Hi\r\nthere')]), version: '"w"' });
    await engine.sync();
    expect(await body('Win.md')).toBe('Hi\r\nthere');
  });

  it('goes offline on network errors and keeps local edits', async () => {
    await notes.createNote('', 'Offline');
    remote.failNext = new TransientError('no network');
    await engine.sync();
    expect(engine.status()).toEqual({ state: 'offline' });
    expect((await store.getNoteByPath('Offline.md'))?.dirty).toBe(true);
    await engine.sync();
    expect(remote.text('Offline.md')).toBe('Offline');
    expect(engine.status()).toEqual({ state: 'synced' });
  });

  it('reports auth errors', async () => {
    remote.failNext = new AuthError('403 AccessDenied');
    await engine.sync();
    expect(engine.status()).toEqual({ state: 'error', reason: '403 AccessDenied' });
    expect((await store.getSettings()).lastSyncError).toBe('403 AccessDenied');
  });

  it('coalesces concurrent calls', async () => {
    await notes.createNote('', 'Once');
    const [a, b] = await Promise.all([engine.sync('edit'), engine.sync('poll')]);
    expect(a).toBe(b);
  });

  it('a note created on both sides at the same path keeps both', async () => {
    remote.write('Journal/2026/2026-12-01.md', 'desktop journal');
    await notes.openOrCreateToday();
    const t = await store.getNoteByPath('Journal/2026/2026-12-01.md');
    await notes.saveNote(t!.id, 'phone journal');
    const r = await engine.sync();
    expect(await body('Journal/2026/2026-12-01.md')).toBe('desktop journal');
    expect(await body(r.conflicts[0]!)).toBe('phone journal');
  });
});
