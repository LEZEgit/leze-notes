import { beforeEach, describe, expect, it } from 'vitest';
import { NoteService } from '../../src/notes/NoteService';
import { SyncEngine, classifyKey, type AttachmentFiles } from '../../src/sync/engine';
import { MemoryLocalStore } from '../../src/testing/MemoryLocalStore';
import { MemoryStorageAdapter } from '../../src/testing/MemoryStorageAdapter';

/** In-memory stand-in for the app's image folder. */
class MemoryFiles implements AttachmentFiles {
  readonly files = new Map<string, Uint8Array>();
  async write(path: string, bytes: Uint8Array) {
    this.files.set(`mem://${path}`, bytes.slice());
    return `mem://${path}`;
  }
  async read(uri: string) {
    const b = this.files.get(uri);
    if (!b) throw new Error('missing ' + uri);
    return b;
  }
  async remove(uri: string) {
    this.files.delete(uri);
  }
}

const now = () => new Date('2026-12-01T09:05:00Z');
let store: MemoryLocalStore;
let remote: MemoryStorageAdapter;
let files: MemoryFiles;
let engine: SyncEngine;
let notes: NoteService;

beforeEach(() => {
  store = new MemoryLocalStore();
  remote = new MemoryStorageAdapter();
  files = new MemoryFiles();
  engine = new SyncEngine(store, remote, { now, timeZone: 'UTC', files });
  notes = new NoteService(store, { now, timeZone: 'UTC' });
});

const IMG = 'Work/_attachments/20261201-090500-abcdef.jpg';
const bytes = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);

describe('image sync', () => {
  it('classifies image keys as attachments', () => {
    expect(classifyKey(IMG)).toBe('attachment');
    expect(classifyKey('a/b.pdf')).toBe('ignore');
    expect(classifyKey('.leze/x.png')).toBe('ignore');
  });

  it('uploads a new image before the note that links it', async () => {
    const uri = await files.write(IMG, bytes);
    await store.upsertAttachment({
      path: IMG,
      localUri: uri,
      bytes: bytes.length,
      lastReferencedAt: 1,
      deletedAt: null,
    });
    await notes.createNote('Work', `Trip\n![](_attachments/20261201-090500-abcdef.jpg)`);
    const order: string[] = [];
    const put = remote.put.bind(remote);
    remote.put = async (p, b, c, t) => {
      order.push(p);
      return put(p, b, c, t);
    };
    await engine.sync();
    expect(order).toEqual([IMG, 'Work/Trip.md']);
    expect(remote.objects.get(IMG)?.body).toEqual(bytes);
    expect(await store.getBase(IMG)).toMatchObject({ kind: 'attachment' });
    // Nothing more to do on the next run.
    order.length = 0;
    const r = await engine.sync();
    expect(order).toEqual([]);
    expect(r.pushed + r.pulled).toBe(0);
  });

  it('downloads every image for offline use and drops ones deleted on the desktop', async () => {
    remote.objects.set(IMG, { body: bytes, version: 'v1' });
    remote.write('Work/Trip.md', '![](_attachments/20261201-090500-abcdef.jpg)');
    await engine.sync();
    const a = await store.getAttachment(IMG);
    expect(a?.localUri).toBe(`mem://${IMG}`);
    expect(await files.read(a!.localUri!)).toEqual(bytes);

    remote.objects.set(IMG, { body: new Uint8Array([9]), version: 'v2' }); // replaced on desktop
    await engine.sync();
    expect(await files.read(`mem://${IMG}`)).toEqual(new Uint8Array([9]));

    remote.objects.delete(IMG);
    await engine.sync();
    expect(await store.getAttachment(IMG)).toBeNull();
    expect(files.files.size).toBe(0);
  });

  it('never deletes images from the bucket and skips images without a file service', async () => {
    remote.objects.set(IMG, { body: bytes, version: 'v1' });
    const plain = new SyncEngine(store, remote, { now, timeZone: 'UTC' });
    await plain.sync();
    expect(await store.getAttachment(IMG)).toBeNull();
    expect(remote.objects.has(IMG)).toBe(true);
  });
});
