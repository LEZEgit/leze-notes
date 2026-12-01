import { describe, expect, it } from 'vitest';
import { EMPTY_SHA256, awsEncode, canonicalQuery, sha256Hex, signRequest } from '../../src/storage/sigv4';

// Examples from the AWS S3 SigV4 documentation ("Signature Calculations for the Authorization
// Header: Transferring Payload in a Single Chunk").
const credentials = {
  accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
};
const date = new Date('2013-05-24T00:00:00Z');

describe('signRequest', () => {
  it('GET Object with Range', () => {
    const h = signRequest({
      method: 'GET',
      url: 'https://examplebucket.s3.amazonaws.com/test.txt',
      headers: { range: 'bytes=0-9' },
      payloadHash: EMPTY_SHA256,
      region: 'us-east-1',
      service: 's3',
      credentials,
      date,
    });
    expect(h.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, ' +
        'SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, ' +
        'Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
  });

  it('GET Bucket (list objects) with sorted query', () => {
    const h = signRequest({
      method: 'GET',
      url: 'https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J',
      headers: {},
      payloadHash: EMPTY_SHA256,
      region: 'us-east-1',
      service: 's3',
      credentials,
      date,
    });
    expect(h.authorization).toContain(
      'Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7',
    );
  });

  it('PUT Object with body hash', () => {
    const body = 'Welcome to Amazon S3.';
    const h = signRequest({
      method: 'PUT',
      url: 'https://examplebucket.s3.amazonaws.com/test%24file.text',
      headers: { date: 'Fri, 24 May 2013 00:00:00 GMT', 'x-amz-storage-class': 'REDUCED_REDUNDANCY' },
      payloadHash: sha256Hex(body),
      region: 'us-east-1',
      service: 's3',
      credentials,
      date,
    });
    expect(h.authorization).toContain(
      'Signature=98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd',
    );
  });
});

describe('awsEncode', () => {
  it('encodes reserved characters and keeps / in paths when asked', () => {
    expect(awsEncode("a b!'()*")).toBe('a%20b%21%27%28%29%2A');
    expect(awsEncode('Journal/2026/x y.md', true)).toBe('Journal/2026/x%20y.md');
    expect(awsEncode('Café')).toBe('Caf%C3%A9');
  });
});

describe('canonicalQuery', () => {
  it('sorts keys, encodes values and gives bare keys an empty value', () => {
    expect(canonicalQuery('?lifecycle')).toBe('lifecycle=');
    expect(canonicalQuery('?prefix=J&max-keys=2')).toBe('max-keys=2&prefix=J');
    expect(canonicalQuery('?list-type=2&continuation-token=a%2Bb%3D')).toBe('continuation-token=a%2Bb%3D&list-type=2');
    expect(canonicalQuery('')).toBe('');
  });
});
