/**
 * StorageAdapter for S3-compatible storage, configured for Cloudflare R2 (T048).
 * Path-style addressing, SigV4 on plain `fetch` (works in React Native and Node).
 */
import { encodeUtf8 } from '../model/utf8';
import {
  AuthError,
  NotFound,
  PreconditionFailed,
  TransientError,
  type Precondition,
  type RemoteEntry,
  type StorageAdapter,
  type Version,
} from './StorageAdapter';
import { EMPTY_SHA256, awsEncode, sha256Hex, signRequest, type Credentials } from './sigv4';

type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: Uint8Array },
) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}>;

export interface S3Config {
  /** e.g. `https://<account_id>.r2.cloudflarestorage.com` */
  endpoint: string;
  bucket: string;
  credentials: Credentials;
  /** R2 uses `auto`. */
  region?: string;
  fetch?: FetchLike;
  now?: () => Date;
}

export const r2Endpoint = (accountId: string) =>
  `https://${accountId.trim()}.r2.cloudflarestorage.com`;

export interface R2Account {
  accountId: string;
  endpoint: string;
  /** Present when a pasted URL ended in a bucket name. */
  bucket?: string;
}

/**
 * Reads what a person pastes into the "Account ID" field: the 32-character account ID, or the
 * S3 API URL Cloudflare shows on the bucket page (`https://<id>.r2.cloudflarestorage.com/<bucket>`,
 * including jurisdiction hosts like `<id>.eu.r2.cloudflarestorage.com`). Returns null otherwise.
 */
export function parseR2Account(input: string): R2Account | null {
  const s = input.trim();
  const url = /^https?:\/\/([^/?#]+)(\/[^?#]*)?/i.exec(s);
  if (url) {
    const host = url[1]!.toLowerCase();
    const m = /^([0-9a-f]{32})\.(?:[a-z0-9-]+\.)?r2\.cloudflarestorage\.com$/.exec(host);
    if (!m) return null;
    const bucket = (url[2] ?? '').split('/').filter(Boolean)[0];
    return {
      accountId: m[1]!,
      endpoint: `https://${host}`,
      ...(bucket ? { bucket: decodeURIComponent(bucket) } : {}),
    };
  }
  if (/^[0-9a-f]{32}$/i.test(s))
    return { accountId: s.toLowerCase(), endpoint: r2Endpoint(s.toLowerCase()) };
  return null;
}

export const PROBE_PATH = '.leze/probe';

interface Req {
  query?: Record<string, string>;
  headers?: Record<string, string>;
  body?: Uint8Array;
}

export class S3StorageAdapter implements StorageAdapter {
  private readonly endpoint: string;
  private readonly region: string;
  private readonly fetchFn: FetchLike;
  private readonly now: () => Date;

  constructor(private readonly cfg: S3Config) {
    this.endpoint = cfg.endpoint.replace(/\/+$/, '');
    this.region = cfg.region ?? 'auto';
    this.fetchFn = cfg.fetch ?? (globalThis as unknown as { fetch: FetchLike }).fetch;
    this.now = cfg.now ?? (() => new Date());
  }

  private objectUrl(path: string, query?: Record<string, string>): string {
    const key = path === '' ? '' : '/' + awsEncode(path, true);
    const qs = query
      ? '?' +
        Object.entries(query)
          .map(([k, v]) => (v === '' ? awsEncode(k) : `${awsEncode(k)}=${awsEncode(v)}`))
          .join('&')
      : '';
    return `${this.endpoint}/${awsEncode(this.cfg.bucket)}${key}${qs}`;
  }

  private async request(method: string, path: string, req: Req = {}) {
    const url = this.objectUrl(path, req.query);
    const headers = signRequest({
      method,
      url,
      headers: req.headers ?? {},
      payloadHash: req.body ? sha256Hex(req.body) : EMPTY_SHA256,
      region: this.region,
      service: 's3',
      credentials: this.cfg.credentials,
      date: this.now(),
    });
    delete headers.host; // fetch sets it
    let res: Awaited<ReturnType<FetchLike>>;
    try {
      res = await this.fetchFn(url, { method, headers, body: req.body });
    } catch (e) {
      throw new TransientError(`Network error: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (res.status >= 200 && res.status < 300) return res;
    const text = method === 'HEAD' ? '' : await res.text().catch(() => '');
    const code = /<Code>([^<]*)<\/Code>/.exec(text)?.[1] ?? '';
    const message = /<Message>([^<]*)<\/Message>/.exec(text)?.[1] ?? '';
    const detail = `${method} ${path || '/'}: ${res.status}${code ? ` ${code}` : ''}${message ? ` (${message})` : ''}`;
    if (res.status === 412) throw new PreconditionFailed(detail);
    if (res.status === 401 || res.status === 403) throw new AuthError(detail);
    if (res.status === 404) {
      if (code === 'NoSuchBucket') throw new AuthError(`Bucket “${this.cfg.bucket}” not found.`);
      throw new NotFound(detail);
    }
    if (res.status === 429 || res.status >= 500) throw new TransientError(detail);
    throw new Error(detail);
  }

  async list(): Promise<RemoteEntry[]> {
    const out: RemoteEntry[] = [];
    let token: string | undefined;
    do {
      const query: Record<string, string> = { 'list-type': '2', 'max-keys': '1000' };
      if (token) query['continuation-token'] = token;
      const res = await this.request('GET', '', { query });
      const page = parseListObjectsV2(await res.text());
      out.push(...page.entries);
      token = page.nextToken;
    } while (token);
    return out;
  }

  async get(path: string) {
    const res = await this.request('GET', path);
    return {
      body: new Uint8Array(await res.arrayBuffer()),
      version: res.headers.get('etag') ?? '',
    };
  }

  async head(path: string): Promise<RemoteEntry | null> {
    try {
      const res = await this.request('HEAD', path);
      return {
        path,
        version: res.headers.get('etag') ?? '',
        size: Number(res.headers.get('content-length') ?? 0),
      };
    } catch (e) {
      if (e instanceof NotFound) return null;
      throw e;
    }
  }

  async put(
    path: string,
    body: Uint8Array,
    cond: Precondition,
    contentType: string,
  ): Promise<Version> {
    const headers: Record<string, string> = { 'content-type': contentType };
    if (cond.kind === 'ifMatch') headers['if-match'] = cond.version;
    if (cond.kind === 'ifAbsent') headers['if-none-match'] = '*';
    const res = await this.request('PUT', path, { headers, body });
    return res.headers.get('etag') ?? '';
  }

  /** R2 has no conditional DELETE: check with HEAD first (research R6). A missing object is fine. */
  async delete(path: string, cond: Precondition): Promise<void> {
    if (cond.kind === 'ifMatch') {
      const cur = await this.head(path);
      if (!cur) return;
      if (cur.version !== cond.version)
        throw new PreconditionFailed(`DELETE ${path}: changed remotely`);
    }
    try {
      await this.request('DELETE', path);
    } catch (e) {
      if (!(e instanceof NotFound)) throw e;
    }
  }

  async copy(from: string, to: string, cond: Precondition): Promise<Version> {
    if (cond.kind === 'none' || cond.kind === 'ifAbsent') {
      const headers: Record<string, string> = {
        'x-amz-copy-source': `/${awsEncode(this.cfg.bucket)}/${awsEncode(from, true)}`,
      };
      if (cond.kind === 'ifAbsent') headers['cf-copy-destination-if-none-match'] = '*';
      try {
        const res = await this.request('PUT', to, { headers });
        const etag = /<ETag>([^<]*)<\/ETag>/.exec(await res.text())?.[1];
        return etag ? decodeXml(etag) : ((await this.head(to))?.version ?? '');
      } catch (e) {
        if (
          e instanceof PreconditionFailed ||
          e instanceof AuthError ||
          e instanceof TransientError ||
          e instanceof NotFound
        ) {
          throw e;
        }
        // The R2 destination-condition header is in beta; fall back to get + conditional put.
      }
    }
    const src = await this.get(from);
    return this.put(to, src.body, cond, contentTypeFor(to));
  }

  /** Lists, writes and deletes a probe object: proves the keys, bucket and permissions work. */
  async probe(): Promise<void> {
    await this.request('GET', '', { query: { 'list-type': '2', 'max-keys': '1' } });
    await this.put(PROBE_PATH, encodeUtf8('ok'), { kind: 'none' }, 'text/plain');
    await this.delete(PROBE_PATH, { kind: 'none' });
  }
}

export function contentTypeFor(path: string): string {
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase();
  switch (ext) {
    case 'md':
      return 'text/markdown; charset=utf-8';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    default:
      return 'application/octet-stream';
  }
}

export function decodeXml(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&');
}

/** Minimal ListObjectsV2 parser (no XML library needed for this fixed shape). */
export function parseListObjectsV2(xml: string): { entries: RemoteEntry[]; nextToken?: string } {
  const entries: RemoteEntry[] = [];
  for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
    const block = m[1] ?? '';
    const tag = (t: string) => new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(block)?.[1];
    const key = tag('Key');
    if (key === undefined) continue;
    entries.push({
      path: decodeXml(key).normalize('NFC'),
      version: decodeXml(tag('ETag') ?? ''),
      size: Number(tag('Size') ?? 0),
    });
  }
  const truncated = /<IsTruncated>true<\/IsTruncated>/.test(xml);
  const token = /<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml)?.[1];
  return { entries, nextToken: truncated && token ? decodeXml(token) : undefined };
}
