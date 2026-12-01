import { describe, expect, it } from 'vitest';
import {
  S3StorageAdapter,
  parseListObjectsV2,
  r2Endpoint,
} from '../../src/storage/S3StorageAdapter';
import { AuthError, NotFound, PreconditionFailed, TransientError } from '../../src/storage/StorageAdapter';

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: Uint8Array;
}

function fakeFetch(responses: { status: number; body?: string; headers?: Record<string, string> }[]) {
  const calls: Call[] = [];
  const fetch = async (url: string, init: { method: string; headers: Record<string, string>; body?: Uint8Array }) => {
    calls.push({ url, ...init });
    const r = responses.shift() ?? { status: 200 };
    const h = Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    return {
      status: r.status,
      headers: { get: (n: string) => h[n.toLowerCase()] ?? null },
      text: async () => r.body ?? '',
      arrayBuffer: async () => new TextEncoder().encode(r.body ?? '').buffer as ArrayBuffer,
    };
  };
  return { fetch, calls };
}

const make = (f: ReturnType<typeof fakeFetch>) =>
  new S3StorageAdapter({
    endpoint: r2Endpoint('acc123'),
    bucket: 'notes',
    credentials: { accessKeyId: 'AK', secretAccessKey: 'SK' },
    fetch: f.fetch,
    now: () => new Date('2026-12-01T10:00:00Z'),
  });

const listXml = (keys: [string, string][], next?: string) =>
  `<?xml version="1.0"?><ListBucketResult>${keys
    .map(([k, e]) => `<Contents><Key>${k}</Key><ETag>&quot;${e}&quot;</ETag><Size>3</Size></Contents>`)
    .join('')}<IsTruncated>${next ? 'true' : 'false'}</IsTruncated>${
    next ? `<NextContinuationToken>${next}</NextContinuationToken>` : ''
  }</ListBucketResult>`;

describe('S3StorageAdapter', () => {
  it('signs path-style requests for R2 with region auto', async () => {
    const f = fakeFetch([{ status: 200, body: 'hi', headers: { etag: '"e1"' } }]);
    const r = await make(f).get('Journal/2026/2026-12-01.md');
    expect(r.version).toBe('"e1"');
    expect(new TextDecoder().decode(r.body)).toBe('hi');
    const c = f.calls[0]!;
    expect(c.url).toBe('https://acc123.r2.cloudflarestorage.com/notes/Journal/2026/2026-12-01.md');
    expect(c.headers.authorization).toMatch(/Credential=AK\/20261201\/auto\/s3\/aws4_request/);
    expect(c.headers.host).toBeUndefined();
  });

  it('encodes spaces and unicode in keys', async () => {
    const f = fakeFetch([{ status: 200, headers: { etag: '"e"' } }]);
    await make(f).put('Ideas/Café notes.md', new Uint8Array([1]), { kind: 'none' }, 'text/markdown');
    expect(f.calls[0]!.url).toBe('https://acc123.r2.cloudflarestorage.com/notes/Ideas/Caf%C3%A9%20notes.md');
  });

  it('lists all pages and decodes XML', async () => {
    const f = fakeFetch([
      { status: 200, body: listXml([['a.md', 'e1'], ['b &amp; c.md', 'e2']], 'tok+1') },
      { status: 200, body: listXml([['d.md', 'e3']]) },
    ]);
    const all = await make(f).list();
    expect(all.map((e) => e.path)).toEqual(['a.md', 'b & c.md', 'd.md']);
    expect(all[0]!.version).toBe('"e1"');
    expect(f.calls[1]!.url).toContain('continuation-token=tok%2B1');
  });

  it('sends conditional headers and maps 412 to PreconditionFailed', async () => {
    const f = fakeFetch([{ status: 412, body: '<Error><Code>PreconditionFailed</Code></Error>' }, { status: 200, headers: { etag: '"n"' } }]);
    const s = make(f);
    await expect(s.put('a.md', new Uint8Array(), { kind: 'ifMatch', version: '"e1"' }, 'text/markdown')).rejects.toBeInstanceOf(PreconditionFailed);
    expect(f.calls[0]!.headers['if-match']).toBe('"e1"');
    await s.put('b.md', new Uint8Array(), { kind: 'ifAbsent' }, 'text/markdown');
    expect(f.calls[1]!.headers['if-none-match']).toBe('*');
  });

  it('maps auth, missing bucket and server errors', async () => {
    await expect(make(fakeFetch([{ status: 403, body: '<Error><Code>AccessDenied</Code></Error>' }])).list()).rejects.toBeInstanceOf(AuthError);
    await expect(make(fakeFetch([{ status: 404, body: '<Error><Code>NoSuchBucket</Code></Error>' }])).list()).rejects.toThrow(/Bucket “notes” not found/);
    await expect(make(fakeFetch([{ status: 503 }])).list()).rejects.toBeInstanceOf(TransientError);
    await expect(make(fakeFetch([{ status: 404, body: '<Error><Code>NoSuchKey</Code></Error>' }])).get('x.md')).rejects.toBeInstanceOf(NotFound);
    const net = new S3StorageAdapter({ endpoint: 'https://x', bucket: 'b', credentials: { accessKeyId: 'a', secretAccessKey: 's' }, fetch: async () => { throw new Error('offline'); } });
    await expect(net.list()).rejects.toBeInstanceOf(TransientError);
  });

  it('deletes with HEAD-then-DELETE and refuses when the object changed', async () => {
    const ok = fakeFetch([{ status: 200, headers: { etag: '"e1"' } }, { status: 204 }]);
    await make(ok).delete('a.md', { kind: 'ifMatch', version: '"e1"' });
    expect(ok.calls.map((c) => c.method)).toEqual(['HEAD', 'DELETE']);

    const changed = fakeFetch([{ status: 200, headers: { etag: '"e2"' } }]);
    await expect(make(changed).delete('a.md', { kind: 'ifMatch', version: '"e1"' })).rejects.toBeInstanceOf(PreconditionFailed);
    expect(changed.calls).toHaveLength(1);

    const gone = fakeFetch([{ status: 404 }]);
    await make(gone).delete('a.md', { kind: 'ifMatch', version: '"e1"' });
    expect(gone.calls).toHaveLength(1);
  });

  it('copies with the R2 destination condition and falls back to get + put', async () => {
    const f = fakeFetch([{ status: 200, body: '<CopyObjectResult><ETag>&quot;c1&quot;</ETag></CopyObjectResult>' }]);
    expect(await make(f).copy('a.md', 'b.md', { kind: 'ifAbsent' })).toBe('"c1"');
    expect(f.calls[0]!.headers['x-amz-copy-source']).toBe('/notes/a.md');
    expect(f.calls[0]!.headers['cf-copy-destination-if-none-match']).toBe('*');

    const fb = fakeFetch([
      { status: 400, body: '<Error><Code>InvalidArgument</Code></Error>' },
      { status: 200, body: 'text', headers: { etag: '"s"' } },
      { status: 200, headers: { etag: '"c2"' } },
    ]);
    expect(await make(fb).copy('a.md', 'b.md', { kind: 'ifAbsent' })).toBe('"c2"');
    expect(fb.calls.map((c) => c.method)).toEqual(['PUT', 'GET', 'PUT']);
    expect(fb.calls[2]!.headers['if-none-match']).toBe('*');
  });

  it('probe lists, writes and deletes .leze/probe', async () => {
    const f = fakeFetch([{ status: 200, body: listXml([]) }, { status: 200, headers: { etag: '"p"' } }, { status: 204 }]);
    await make(f).probe();
    expect(f.calls.map((c) => `${c.method} ${c.url.replace('https://acc123.r2.cloudflarestorage.com/notes', '')}`)).toEqual([
      'GET ?list-type=2&max-keys=1',
      'PUT /.leze/probe',
      'DELETE /.leze/probe',
    ]);
  });
});

describe('parseListObjectsV2', () => {
  it('normalizes keys to NFC', () => {
    const r = parseListObjectsV2(listXml([['Café.md', 'e']]));
    expect(r.entries[0]!.path).toBe('Café.md');
    expect(r.nextToken).toBeUndefined();
  });
});
