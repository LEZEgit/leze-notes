import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decodeUtf8, encodeUtf8 } from '../../src/model/utf8';

describe('utf8', () => {
  it('matches the platform encoder/decoder on any string', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme' }), (s) => {
        const ref = new TextEncoder().encode(s);
        expect(encodeUtf8(s)).toEqual(ref);
        expect(decodeUtf8(ref)).toBe(new TextDecoder().decode(ref));
      }),
    );
  });

  it('drops a BOM and replaces invalid bytes', () => {
    expect(decodeUtf8(Uint8Array.from([0xef, 0xbb, 0xbf, 0x68, 0x69]))).toBe('hi');
    expect(decodeUtf8(Uint8Array.from([0x61, 0xff, 0x62]))).toBe('a�b');
    expect(decodeUtf8(Uint8Array.from([0xe2, 0x82]))).toBe('��');
  });

  it('decodes large inputs', () => {
    const s = 'é😀'.repeat(20000);
    expect(decodeUtf8(encodeUtf8(s))).toBe(s);
  });
});
