import { describe, expect, it } from 'vitest';
import {
  imagePathsIn,
  isImagePath,
  newAttachmentPath,
  relativeLink,
  resolveRef,
  rewriteImageLinks,
} from '../../src/markdown/images';
import { NoteService } from '../../src/notes/NoteService';
import { MemoryLocalStore } from '../../src/testing/MemoryLocalStore';

describe('image links', () => {
  it('resolves relative links, rejecting URLs and escapes above the root', () => {
    expect(resolveRef('Work', '_attachments/a%20b.jpg')).toBe('Work/_attachments/a b.jpg');
    expect(resolveRef('Work/Deep', '../_attachments/x.png')).toBe('Work/_attachments/x.png');
    expect(resolveRef('', './_attachments/x.png')).toBe('_attachments/x.png');
    expect(resolveRef('Work', '<_attachments/a b.jpg>')).toBe('Work/_attachments/a b.jpg');
    expect(resolveRef('Work', 'https://x.test/a.png')).toBeNull();
    expect(resolveRef('Work', '/abs.png')).toBeNull();
    expect(resolveRef('', '../up.png')).toBeNull();
  });

  it('lists the local images a note uses', () => {
    const body =
      'Hi\n![](_attachments/a.jpg)\n![cat](https://x.test/c.png)\n[doc](x.md)\n![](_attachments/a.jpg "t")\n![x](../b.PNG)';
    expect(imagePathsIn(body, 'Work/Sub')).toEqual(['Work/Sub/_attachments/a.jpg', 'Work/b.PNG']);
    expect(isImagePath('a/b.webp')).toBe(true);
    expect(isImagePath('a/b.pdf')).toBe(false);
  });

  it('builds relative links between folders', () => {
    expect(relativeLink('Work', 'Work/_attachments/a.jpg')).toBe('_attachments/a.jpg');
    expect(relativeLink('Archive', 'Work/_attachments/a b.jpg')).toBe(
      '../Work/_attachments/a%20b.jpg',
    );
    expect(relativeLink('', 'Work/_attachments/a.jpg')).toBe('Work/_attachments/a.jpg');
    expect(relativeLink('A/B', '_attachments/a.jpg')).toBe('../../_attachments/a.jpg');
  });

  it('rewrites only image links when a note moves, and round-trips', () => {
    const body =
      '![p](_attachments/a.jpg "cap") and [link](_attachments/a.jpg) ![w](https://x.test/w.png)';
    const moved = rewriteImageLinks(body, 'Work', 'Archive/2026');
    expect(moved).toBe(
      '![p](../../Work/_attachments/a.jpg "cap") and [link](_attachments/a.jpg) ![w](https://x.test/w.png)',
    );
    expect(rewriteImageLinks(moved, 'Archive/2026', 'Work')).toBe(body);
  });

  it('names new attachments with a timestamp and random suffix', () => {
    const p = newAttachmentPath('Journal/2026', 'JPG', new Date('2026-11-30T14:12:33Z'), {
      timeZone: 'UTC',
      random: () => 'a1b2c3',
    });
    expect(p).toBe('Journal/2026/_attachments/20261130-141233-a1b2c3.jpg');
  });
});

describe('NoteService and images', () => {
  const now = () => new Date('2026-12-01T09:00:00Z');

  it('keeps images working when a note or its folder moves (FR-064)', async () => {
    const store = new MemoryLocalStore();
    const notes = new NoteService(store, { now, timeZone: 'UTC' });
    const n = await notes.createNote('Work', 'Trip\n![](_attachments/a.jpg)');
    await notes.moveNote(n.id, 'Archive');
    expect((await store.getNote(n.id))?.body).toBe('Trip\n![](../Work/_attachments/a.jpg)');
    await notes.createFolder('', 'Old');
    const m = await notes.createNote('Old', 'Pic\n![](_attachments/b.png)');
    await notes.renameFolder('Old', 'New');
    expect((await store.getNote(m.id))?.body).toBe('Pic\n![](../Old/_attachments/b.png)');
  });

  it('records which images a note uses on save', async () => {
    const store = new MemoryLocalStore();
    const notes = new NoteService(store, { now, timeZone: 'UTC' });
    const n = await notes.createNote('Work', 'x');
    await notes.saveNote(n.id, 'x\n![](_attachments/a.jpg)');
    expect(
      (store as unknown as { s: { noteAttachments: Map<number, string[]> } }).s.noteAttachments.get(
        n.id,
      ),
    ).toEqual(['Work/_attachments/a.jpg']);
  });
});
