/**
 * AWS Signature Version 4 for S3-compatible APIs (R2), using @noble/hashes so it runs in Hermes
 * and Node without native crypto.
 */
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

export interface Credentials {
  accessKeyId: string;
  secretAccessKey: string;
}

export interface SignInput {
  method: string;
  /** Full URL including query string. */
  url: string;
  headers: Record<string, string>;
  /** Hex SHA-256 of the body, or `UNSIGNED-PAYLOAD`. */
  payloadHash: string;
  region: string;
  service: string;
  credentials: Credentials;
  date: Date;
}

export const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

export const sha256Hex = (data: Uint8Array | string): string =>
  bytesToHex(sha256(typeof data === 'string' ? utf8ToBytes(data) : data));

/** RFC 3986 encoding as AWS wants it. `/` is kept in paths. */
export function awsEncode(s: string, keepSlash = false): string {
  const e = encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return keepSlash ? e.replace(/%2F/g, '/') : e;
}

/**
 * Minimal URL split. React Native's built-in URL does not implement `host`/`pathname`, so it is
 * not used here.
 */
export function parseUrl(u: string): { host: string; pathname: string; search: string } {
  const m = /^[a-z]+:\/\/([^/?#]+)([^?#]*)(\?[^#]*)?/i.exec(u);
  if (!m) throw new Error(`Invalid URL: ${u}`);
  return { host: m[1]!, pathname: m[2] || '/', search: m[3] ?? '' };
}

const amzDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function canonicalQuery(search: string): string {
  if (!search || search === '?') return '';
  const pairs = search
    .replace(/^\?/, '')
    .split('&')
    .filter(Boolean)
    .map((p) => {
      const i = p.indexOf('=');
      const k = decodeURIComponent((i < 0 ? p : p.slice(0, i)).replace(/\+/g, ' '));
      const v = i < 0 ? '' : decodeURIComponent(p.slice(i + 1).replace(/\+/g, ' '));
      return [awsEncode(k), awsEncode(v)] as const;
    });
  pairs.sort(([a, av], [b, bv]) => (a < b ? -1 : a > b ? 1 : av < bv ? -1 : av > bv ? 1 : 0));
  return pairs.map(([k, v]) => `${k}=${v}`).join('&');
}

/** Returns the headers to send: the input headers plus host, x-amz-date, x-amz-content-sha256, authorization. */
export function signRequest(input: SignInput): Record<string, string> {
  const url = parseUrl(input.url);
  const datetime = amzDate(input.date);
  const day = datetime.slice(0, 8);
  const headers: Record<string, string> = {
    ...input.headers,
    host: url.host,
    'x-amz-date': datetime,
    'x-amz-content-sha256': input.payloadHash,
  };
  const lower = Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v.trim().replace(/\s+/g, ' ')] as const);
  lower.sort(([a], [b]) => (a < b ? -1 : 1));
  const signedHeaders = lower.map(([k]) => k).join(';');
  const canonicalHeaders = lower.map(([k, v]) => `${k}:${v}\n`).join('');
  // URL already holds the encoded path; S3 does not normalize or double-encode it.
  const canonicalPath = url.pathname || '/';
  const canonicalRequest = [
    input.method.toUpperCase(),
    canonicalPath,
    canonicalQuery(url.search),
    canonicalHeaders,
    signedHeaders,
    input.payloadHash,
  ].join('\n');
  const scope = `${day}/${input.region}/${input.service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', datetime, scope, sha256Hex(canonicalRequest)].join('\n');
  const enc = utf8ToBytes;
  const kDate = hmac(sha256, enc('AWS4' + input.credentials.secretAccessKey), enc(day));
  const kRegion = hmac(sha256, kDate, enc(input.region));
  const kService = hmac(sha256, kRegion, enc(input.service));
  const kSigning = hmac(sha256, kService, enc('aws4_request'));
  const signature = bytesToHex(hmac(sha256, kSigning, enc(stringToSign)));
  return {
    ...headers,
    authorization: `AWS4-HMAC-SHA256 Credential=${input.credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}
