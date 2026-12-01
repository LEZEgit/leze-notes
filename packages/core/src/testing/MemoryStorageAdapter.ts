/**
 * In-memory StorageAdapter for tests (T045). Honors preconditions like R2, including the
 * non-atomic HEAD-then-DELETE (tests can inject a write between the two via `beforeDelete`).
 */
import {
  NotFound,
  PreconditionFailed,
  type Precondition,
  type RemoteEntry,
  type StorageAdapter,
} from '../storage/StorageAdapter';

export class MemoryStorageAdapter implements StorageAdapter {
  readonly objects = new Map<string, { body: Uint8Array; version: string }>();
  private counter = 0;
  /** Called between the HEAD check and the DELETE (to simulate the race window). */
  beforeDelete?: (path: string) => void;
  /** Throw this from the next call, once (to simulate network failures). */
  failNext?: Error;

  private check() {
    if (this.failNext) {
      const e = this.failNext;
      this.failNext = undefined;
      throw e;
    }
  }

  private nextVersion() {
    return `"v${++this.counter}"`;
  }

  /** Writes directly, as another device (desktop) would. Returns the new version. */
  write(path: string, text: string): string {
    const version = this.nextVersion();
    this.objects.set(path, { body: new TextEncoder().encode(text), version });
    return version;
  }

  text(path: string): string | undefined {
    const o = this.objects.get(path);
    return o ? new TextDecoder().decode(o.body) : undefined;
  }

  private assert(path: string, cond: Precondition) {
    const cur = this.objects.get(path);
    if (cond.kind === 'ifMatch' && cur?.version !== cond.version) throw new PreconditionFailed(path);
    if (cond.kind === 'ifAbsent' && cur) throw new PreconditionFailed(path);
  }

  async list(): Promise<RemoteEntry[]> {
    this.check();
    return [...this.objects].map(([path, o]) => ({ path, version: o.version, size: o.body.length }));
  }
  async get(path: string) {
    this.check();
    const o = this.objects.get(path);
    if (!o) throw new NotFound(path);
    return { body: o.body.slice(), version: o.version };
  }
  async head(path: string) {
    this.check();
    const o = this.objects.get(path);
    return o ? { path, version: o.version, size: o.body.length } : null;
  }
  async put(path: string, body: Uint8Array, cond: Precondition, _contentType?: string) {
    this.check();
    this.assert(path, cond);
    const version = this.nextVersion();
    this.objects.set(path, { body: body.slice(), version });
    return version;
  }
  async delete(path: string, cond: Precondition) {
    this.check();
    if (cond.kind === 'ifMatch') {
      const cur = this.objects.get(path);
      if (!cur) return;
      if (cur.version !== cond.version) throw new PreconditionFailed(path);
    }
    this.beforeDelete?.(path);
    this.objects.delete(path);
  }
  async copy(from: string, to: string, cond: Precondition) {
    this.check();
    const src = this.objects.get(from);
    if (!src) throw new NotFound(from);
    this.assert(to, cond);
    const version = this.nextVersion();
    this.objects.set(to, { body: src.body.slice(), version });
    return version;
  }
  async probe() {
    this.check();
  }
}
