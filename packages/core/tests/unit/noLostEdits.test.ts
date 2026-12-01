/**
 * Property test (T041): over random interleavings of local edits, remote edits, deletes and
 * interrupted syncs, no local edit is ever lost, and two clean syncs converge.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { TransientError } from '../../src/storage/StorageAdapter';
import { SyncEngine } from '../../src/sync/engine';
import { MemoryLocalStore } from '../../src/testing/MemoryLocalStore';
import { MemoryStorageAdapter } from '../../src/testing/MemoryStorageAdapter';

const PATHS = ['a.md', 'Work/b.md', 'Work/c.md'];

type Step =
  | { t: 'localEdit'; p: number }
  | { t: 'localDelete'; p: number }
  | { t: 'localRestore'; p: number }
  | { t: 'remoteEdit'; p: number }
  | { t: 'remoteDelete'; p: number }
  | { t: 'sync'; failAt: number | null };

const step: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ t: fc.constant('localEdit' as const), p: fc.nat(PATHS.length - 1) }),
  fc.record({ t: fc.constant('localDelete' as const), p: fc.nat(PATHS.length - 1) }),
  fc.record({ t: fc.constant('localRestore' as const), p: fc.nat(PATHS.length - 1) }),
  fc.record({ t: fc.constant('remoteEdit' as const), p: fc.nat(PATHS.length - 1) }),
  fc.record({ t: fc.constant('remoteDelete' as const), p: fc.nat(PATHS.length - 1) }),
  fc.record({ t: fc.constant('sync' as const), failAt: fc.option(fc.nat(8), { nil: null }) }),
);

/** Fails the n-th storage call of a run, to simulate the app being killed or going offline. */
function withFailure(remote: MemoryStorageAdapter, failAt: number | null) {
  if (failAt === null) return () => undefined;
  let calls = 0;
  const methods = ['list', 'get', 'head', 'put', 'delete', 'copy'] as const;
  const originals = methods.map((m) => remote[m]);
  methods.forEach((m, i) => {
    const orig = originals[i]!.bind(remote) as (...a: unknown[]) => Promise<unknown>;
    (remote as unknown as Record<string, unknown>)[m] = async (...args: unknown[]) => {
      if (calls++ === failAt) throw new TransientError('killed');
      return orig(...args);
    };
  });
  return () => methods.forEach((m, i) => ((remote as unknown as Record<string, unknown>)[m] = originals[i]));
}

describe('no local edit is ever lost', () => {
  it('holds over random interleavings', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 40 }), async (steps) => {
        const store = new MemoryLocalStore();
        const remote = new MemoryStorageAdapter();
        const engine = new SyncEngine(store, remote, { now: () => new Date('2026-12-01T09:00:00Z'), timeZone: 'UTC' });
        // Only the engine can lose text (the user overwriting their own text is not a loss). So
        // before every sync we note the unsynced texts, and after it we check each one survived.
        const unsynced = async () => new Set((await store.listAllNotes()).filter((x) => x.dirty).map((x) => x.body));
        const assertSurvived = async (texts: Set<string>) => {
          const localTexts = new Set((await store.listAllNotes()).map((x) => x.body));
          const remoteTexts = new Set([...remote.objects.keys()].map((k) => remote.text(k)!));
          for (const text of texts) {
            // On the phone (note, conflict copy or trash), in the bucket, or accepted by the bucket.
            expect(localTexts.has(text) || remoteTexts.has(text) || delivered.has(text)).toBe(true);
          }
        };
        const delivered = new Set<string>(); // texts the bucket accepted from us
        const realPut = remote.put.bind(remote);
        remote.put = async (p, b, c, t) => {
          const v = await realPut(p, b, c, t);
          delivered.add(new TextDecoder().decode(b));
          return v;
        };
        let n = 0;

        for (const s of steps) {
          const path = 'p' in s ? PATHS[s.p]! : '';
          const note = path ? await store.getNoteByPath(path) : null;
          switch (s.t) {
            case 'localEdit': {
              const text = `local-${++n}`;
              if (note && note.deletedAt === null) await store.updateNoteBody(note.id, text, n);
              else if (!note) await store.insertNote({ path, body: text, createdAt: n, modifiedAt: n, isDaily: false });
              break;
            }
            case 'localDelete':
              if (note && note.deletedAt === null) await store.setDeleted(note.id, n);
              break;
            case 'localRestore':
              if (note && note.deletedAt !== null) {
                await store.setDeleted(note.id, null);
                await store.setDirty(note.id, true);
              }
              break;
            case 'remoteEdit':
              remote.write(path, `remote-${++n}`);
              break;
            case 'remoteDelete':
              remote.objects.delete(path);
              break;
            case 'sync': {
              const before = await unsynced();
              const restore = withFailure(remote, s.failAt);
              await engine.sync();
              restore();
              await assertSurvived(before);
              break;
            }
          }
        }

        const before = await unsynced();
        await engine.sync();
        await engine.sync();
        await assertSurvived(before);

        const all = await store.listAllNotes();
        // Converged: every active note matches the bucket and is clean.
        for (const x of all.filter((x) => x.deletedAt === null)) {
          expect(x.dirty).toBe(false);
          expect(remote.text(x.path)).toBe(x.body);
        }
        // And every note in the bucket is on the phone.
        for (const k of remote.objects.keys()) {
          expect(all.some((x) => x.path === k && x.deletedAt === null)).toBe(true);
        }
      }),
      { numRuns: 500 },
    );
  });
});
