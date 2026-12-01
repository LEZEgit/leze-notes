import { NoteService } from '@leze/core';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '../src/db/Database';
import { migrate } from '../src/db/migrate';
import { MIGRATIONS } from '../src/db/schema';
import { searchNotes, toFtsQuery } from '../src/db/search';
import { createSqliteLocalStore } from '../src/db/SqliteLocalStore';
import { openNodeDatabase } from './nodeDatabase';

let db: Database;
let svc: NoteService;
let store: ReturnType<typeof createSqliteLocalStore>;
let clock: Date;

beforeEach(async () => {
  db = openNodeDatabase();
  await migrate(db);
  store = createSqliteLocalStore(db);
  clock = new Date('2026-11-30T14:12:00Z');
  svc = new NoteService(store, { now: () => clock, timeZone: 'UTC' });
});

describe('migrations', () => {
  it('are idempotent and set user_version', async () => {
    expect(await migrate(db)).toBe(MIGRATIONS.length);
    const v = await db.get<{ user_version: number }>('PRAGMA user_version');
    expect(v?.user_version).toBe(MIGRATIONS.length);
  });
});

describe('SqliteLocalStore', () => {
  it('creates, saves, renames and lists notes', async () => {
    const n = await svc.createNote('Work/Projects', '# LEZE\nSync design');
    expect(n.path).toBe('Work/Projects/LEZE.md');
    expect((await store.listFolders()).map((f) => f.path)).toEqual(['Work', 'Work/Projects']);
    await svc.saveNote(n.id, '# LEZE\nSync design and editor');
    const list = await store.listNotes({ folderPath: 'Work/Projects', sort: 'modified' });
    expect(list).toHaveLength(1);
    expect(list[0]?.snippet).toBe('Sync design and editor');
    await svc.renameNote(n.id, 'LEZE plan');
    expect((await store.getNote(n.id))?.path).toBe('Work/Projects/LEZE plan.md');
  });

  it('enforces unique paths', async () => {
    await store.insertNote({ path: 'a.md', body: '', createdAt: 0, modifiedAt: 0, isDaily: false });
    await expect(
      store.insertNote({ path: 'a.md', body: '', createdAt: 0, modifiedAt: 0, isDaily: false }),
    ).rejects.toThrow(/UNIQUE/);
  });

  it('rolls back a failed transaction entirely', async () => {
    await expect(
      store.transaction(async (tx) => {
        await tx.insertNote({ path: 'x.md', body: 'x', createdAt: 0, modifiedAt: 0, isDaily: false });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await store.listNotePaths()).toEqual([]);
    expect(await searchNotes(db, 'x')).toEqual([]);
  });

  it('keeps settings typed', async () => {
    expect((await store.getSettings()).journalFolder).toBe('Journal');
    await store.updateSettings({ journalFolder: 'Diary', appLockEnabled: true });
    const s = await store.getSettings();
    expect(s.journalFolder).toBe('Diary');
    expect(s.appLockEnabled).toBe(true);
  });

  it('handles folder renames, trash and purge', async () => {
    const a = await svc.createNote('Old/Sub', 'one');
    await svc.renameFolder('Old', 'New');
    expect((await store.getNote(a.id))?.path).toBe('New/Sub/one.md');
    expect(await store.getFolder('Old')).toBeNull();
    await svc.trashNote(a.id);
    expect((await store.listTrash()).map((t) => t.id)).toEqual([a.id]);
    clock = new Date(clock.getTime() + 31 * 86_400_000);
    expect(await svc.purgeExpiredTrash()).toBe(1);
  });

  it('stores sync base, ops and the storage target', async () => {
    await store.putBase({ path: 'a.md', kind: 'note', baseEtag: '"e1"', baseHash: 'h', syncedAt: 1 });
    await store.putBase({ path: 'a.md', kind: 'note', baseEtag: '"e2"', baseHash: 'h2', syncedAt: 2 });
    expect((await store.getBase('a.md'))?.baseEtag).toBe('"e2"');
    const id = await store.enqueueOp({ type: 'put', path: 'a.md', destPath: null, precondition: 'if-match:"e2"', dependsOn: null });
    await store.updateOp(id, { attempts: 1, lastError: 'offline' });
    expect((await store.listOps())[0]).toMatchObject({ attempts: 1, lastError: 'offline' });
    await store.setStorageTarget({ kind: 'r2', endpoint: 'https://x', bucket: 'notes', accountId: 'acc' });
    expect((await store.getStorageTarget())?.bucket).toBe('notes');
  });
});

describe('search', () => {
  it('finds notes by prefix, ranks title matches first and skips trash', async () => {
    const a = await svc.createNote('', '# Groceries\nmilk and eggs');
    await svc.createNote('', '# Ideas\nbuy groceries for the party');
    const c = await svc.createNote('', '# Old\ngroceries list');
    await svc.trashNote(c.id);
    const hits = await searchNotes(db, 'groc');
    expect(hits.map((h) => h.title)).toEqual(['Groceries', 'Ideas']);
    expect(hits[0]?.id).toBe(a.id);
    expect(hits[1]?.snippet).toContain('\u0001groceries\u0002');
  });

  it('updates the index on save and restore', async () => {
    const n = await svc.createNote('', 'alpha');
    await svc.saveNote(n.id, 'alpha\nbeta');
    expect(await searchNotes(db, 'beta')).toHaveLength(1);
    await svc.trashNote(n.id);
    expect(await searchNotes(db, 'beta')).toHaveLength(0);
    await svc.restoreNote(n.id);
    expect(await searchNotes(db, 'beta')).toHaveLength(1);
  });

  it('matches accents loosely and escapes quotes', async () => {
    await svc.createNote('', 'Café notes');
    expect(await searchNotes(db, 'cafe')).toHaveLength(1);
    expect(toFtsQuery('say "hi"')).toBe('"say"* "hi"*');
    expect(toFtsQuery('   ')).toBeNull();
  });
});
