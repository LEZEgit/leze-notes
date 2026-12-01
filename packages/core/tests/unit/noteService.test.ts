import { beforeEach, describe, expect, it } from 'vitest';
import { NoteError, NoteService } from '../../src/notes/NoteService';
import { MemoryLocalStore } from '../../src/testing/MemoryLocalStore';

let store: MemoryLocalStore;
let clock: Date;
let svc: NoteService;

beforeEach(() => {
  store = new MemoryLocalStore();
  clock = new Date('2026-11-30T14:12:00Z');
  svc = new NoteService(store, { now: () => clock, timeZone: 'UTC' });
});

const advance = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
};

describe('notes', () => {
  it('names a new note from its first line and marks it dirty', async () => {
    const n = await svc.createNote('Work', '# Plan\nbody');
    expect(n.path).toBe('Work/Plan.md');
    expect(n.title).toBe('Plan');
    expect(n.dirty).toBe(true);
    expect(await store.getFolder('Work')).not.toBeNull();
  });

  it('gives an empty note an Untitled name', async () => {
    const n = await svc.createNote('');
    expect(n.path).toBe('Untitled 2026-11-30 1412.md');
  });

  it('never renames on later saves (FR-005)', async () => {
    const n = await svc.createNote('', 'Hello');
    const saved = await svc.saveNote(n.id, 'Changed first line\nmore');
    expect(saved.path).toBe('Hello.md');
    expect(saved.body).toBe('Changed first line\nmore');
  });

  it('follows the first line while retitle is on', async () => {
    const n = await svc.createNote('Inbox');
    expect(n.title.startsWith('Untitled')).toBe(true);
    let s = await svc.saveNote(n.id, 'Gro', { retitle: true });
    expect(s.path).toBe('Inbox/Gro.md');
    s = await svc.saveNote(n.id, 'Groceries', { retitle: true });
    expect(s.path).toBe('Inbox/Groceries.md');
    s = await svc.saveNote(n.id, 'Groceries\nmilk');
    expect(s.path).toBe('Inbox/Groceries.md');
  });

  it('avoids name collisions case-insensitively', async () => {
    await svc.createNote('', 'Idea');
    const b = await svc.createNote('', 'idea');
    expect(b.title).toBe('idea 2');
  });

  it('updates modifiedAt only when text changes', async () => {
    const n = await svc.createNote('', 'x');
    advance(1000);
    const same = await svc.saveNote(n.id, 'x');
    expect(same.modifiedAt).toBe(n.modifiedAt);
    const changed = await svc.saveNote(n.id, 'x y');
    expect(changed.modifiedAt).toBe(n.modifiedAt + 1000);
  });

  it('renames explicitly and rejects clashes', async () => {
    const a = await svc.createNote('', 'A');
    await svc.createNote('', 'B');
    expect((await svc.renameNote(a.id, 'Alpha')).path).toBe('Alpha.md');
    await expect(svc.renameNote(a.id, 'b')).rejects.toBeInstanceOf(NoteError);
    // case-only rename of itself is allowed
    expect((await svc.renameNote(a.id, 'ALPHA')).path).toBe('ALPHA.md');
  });

  it('moves a note and suffixes on clash', async () => {
    await svc.createNote('Archive', 'Same');
    const n = await svc.createNote('', 'Same');
    const moved = await svc.moveNote(n.id, 'Archive');
    expect(moved.path).toBe('Archive/Same 2.md');
  });

  it('pins notes to the top of the list', async () => {
    const a = await svc.createNote('F', 'A');
    advance(1000);
    await svc.createNote('F', 'B');
    await svc.setPinned(a.id, true);
    const list = await store.listNotes({ folderPath: 'F', sort: 'modified' });
    expect(list.map((n) => n.title)).toEqual(['A', 'B']);
  });
});

describe('today', () => {
  it('creates the daily note once and returns it again', async () => {
    const a = await svc.openOrCreateToday();
    expect(a.path).toBe('Journal/2026/2026-11-30.md');
    expect(a.isDaily).toBe(true);
    const b = await svc.openOrCreateToday();
    expect(b.id).toBe(a.id);
  });

  it('follows the journal folder setting', async () => {
    await store.updateSettings({ journalFolder: 'Diary' });
    expect((await svc.openOrCreateToday()).path).toBe('Diary/2026/2026-11-30.md');
  });

  it('is never renamed from its first line', async () => {
    const a = await svc.openOrCreateToday();
    const s = await svc.saveNote(a.id, '# Great day', { retitle: true });
    expect(s.path).toBe('Journal/2026/2026-11-30.md');
  });

  it('restores today from trash instead of duplicating it', async () => {
    const a = await svc.openOrCreateToday();
    await svc.trashNote(a.id);
    const b = await svc.openOrCreateToday();
    expect(b.id).toBe(a.id);
    expect(b.deletedAt).toBeNull();
  });
});

describe('trash', () => {
  it('trashes, restores and purges after 30 days', async () => {
    const n = await svc.createNote('', 'Old');
    await svc.trashNote(n.id);
    expect(await store.listNotePaths()).toEqual([]);
    expect((await store.listTrash()).map((t) => t.id)).toEqual([n.id]);

    const r = await svc.restoreNote(n.id);
    expect(r.deletedAt).toBeNull();
    expect(r.dirty).toBe(true);

    await svc.trashNote(n.id);
    advance(29 * 86_400_000);
    expect(await svc.purgeExpiredTrash()).toBe(0);
    advance(2 * 86_400_000);
    expect(await svc.purgeExpiredTrash()).toBe(1);
    expect(await store.getNote(n.id)).toBeNull();
  });

  it('names in Recently Deleted can be reused', async () => {
    const a = await svc.createNote('', 'hi there');
    await svc.trashNote(a.id);
    const b = await svc.createNote('', 'hi there');
    expect(b.path).toBe('hi there.md');
    expect((await store.getNote(a.id))?.path).toBe('hi there 2.md'); // still in trash, renamed
    await svc.trashNote(b.id);
    const c = await svc.createNote('', 'Hi There');
    expect(c.path).toBe('Hi There.md');
    expect((await store.listTrash()).map((t) => t.title).sort()).toEqual(['hi there 2', 'hi there 3']);
  });

  it('frees trashed names for renames, moves and first-line titles too', async () => {
    const a = await svc.createNote('', 'Taken');
    await svc.trashNote(a.id);
    const b = await svc.createNote('', 'Other');
    expect((await svc.renameNote(b.id, 'Taken')).path).toBe('Taken.md');
    const c = await svc.createNote('Box', 'Taken');
    await svc.trashNote(c.id);
    const d = await svc.createNote('', 'Taken');
    expect(d.title).toBe('Taken 2'); // an active note still blocks
    const e = await svc.createNote('Box');
    expect((await svc.saveNote(e.id, 'Taken', { retitle: true })).path).toBe('Box/Taken.md');
  });

  it('restores under a new name when the old one was taken', async () => {
    const n = await svc.createNote('', 'Name');
    await svc.trashNote(n.id);
    await svc.createNote('', 'Name');
    const r = await svc.restoreNote(n.id);
    expect(r.path).toBe('Name 2.md');
    expect(r.deletedAt).toBeNull();
  });
});

describe('folders', () => {
  it('creates validated folders with a marker', async () => {
    const p = await svc.createFolder('', 'Ideas');
    expect(p).toBe('Ideas');
    expect((await store.getFolder('Ideas'))?.hasMarker).toBe(true);
    await expect(svc.createFolder('', 'ideas')).rejects.toMatchObject({ code: 'exists' });
    await expect(svc.createFolder('', 'a/b')).rejects.toMatchObject({ code: 'unsafe-character' });
    await expect(svc.createFolder('', 'end.')).rejects.toMatchObject({ code: 'trailing-dot' });
  });

  it('renames a folder and rewrites every descendant path in one go', async () => {
    await svc.createFolder('', 'Work');
    await svc.setFolderCollapsed('Work', true);
    const a = await svc.createNote('Work/Projects', 'LEZE');
    const b = await svc.createNote('Work', 'Todo');
    await svc.renameFolder('Work', 'Job');
    expect((await store.getNote(a.id))?.path).toBe('Job/Projects/LEZE.md');
    expect((await store.getNote(b.id))?.path).toBe('Job/Todo.md');
    expect(await store.getFolder('Work')).toBeNull();
    expect(await store.getFolder('Work/Projects')).toBeNull();
    expect((await store.getFolder('Job'))?.collapsed).toBe(true);
    expect(await store.getFolder('Job/Projects')).not.toBeNull();
  });

  it('allows a case-only folder rename', async () => {
    await svc.createFolder('', 'work');
    const n = await svc.createNote('work', 'x');
    await svc.renameFolder('work', 'Work');
    expect((await store.getNote(n.id))?.path).toBe('Work/x.md');
    expect((await store.listFolders()).map((f) => f.path)).toEqual(['Work']);
  });

  it('moves a folder and refuses to move it into itself', async () => {
    await svc.createFolder('', 'A');
    await svc.createFolder('A', 'B');
    const n = await svc.createNote('A/B', 'note');
    await expect(svc.moveFolder('A', 'A/B')).rejects.toMatchObject({ code: 'into-itself' });
    await svc.createFolder('', 'Archive');
    await svc.moveFolder('A', 'Archive');
    expect((await store.getNote(n.id))?.path).toBe('Archive/A/B/note.md');
  });

  it('rolls back a failed move completely', async () => {
    await svc.createFolder('', 'A');
    await svc.createFolder('', 'B');
    await svc.createNote('A', 'x');
    await expect(svc.renameFolder('A', 'b')).rejects.toBeInstanceOf(NoteError);
    expect(await store.listNotePaths()).toEqual(['A/x.md']);
  });

  it('deleting a folder sends its notes to trash', async () => {
    await svc.createNote('Old/Sub', 'one');
    await svc.createNote('Old', 'two');
    await svc.createNote('Keep', 'three');
    expect(await svc.deleteFolder('Old')).toBe(2);
    expect(await store.listNotePaths()).toEqual(['Keep/three.md']);
    expect(await store.getFolder('Old/Sub')).toBeNull();
    expect((await store.listTrash()).length).toBe(2);
  });
});
