import { describe, expect, it } from 'vitest';
import { parseR2Account } from '../../src';

const ID = '0123456789abcdef0123456789abcdef';

describe('parseR2Account', () => {
  it('accepts a bare account ID, trimming and lower-casing it', () => {
    expect(parseR2Account(`  ${ID.toUpperCase()} `)).toEqual({
      accountId: ID,
      endpoint: `https://${ID}.r2.cloudflarestorage.com`,
    });
  });
  it('accepts the S3 API URL with a bucket', () => {
    expect(parseR2Account(`https://${ID}.r2.cloudflarestorage.com/my-notes`)).toEqual({
      accountId: ID,
      endpoint: `https://${ID}.r2.cloudflarestorage.com`,
      bucket: 'my-notes',
    });
  });
  it('keeps a jurisdiction host', () => {
    expect(parseR2Account(`https://${ID}.eu.r2.cloudflarestorage.com/`)).toEqual({
      accountId: ID,
      endpoint: `https://${ID}.eu.r2.cloudflarestorage.com`,
    });
  });
  it('rejects anything else', () => {
    expect(parseR2Account('')).toBeNull();
    expect(parseR2Account('abc')).toBeNull();
    expect(parseR2Account('https://example.com/bucket')).toBeNull();
    expect(parseR2Account(`https://${ID}.r2.dev`)).toBeNull();
  });
});
