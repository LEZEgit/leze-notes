/**
 * UTF-8 encode/decode without relying on TextDecoder, which Hermes (React Native) may not provide.
 */

export function encodeUtf8(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    let c = ch.codePointAt(0)!;
    if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd; // lone surrogate
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else
      out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

/** Decodes UTF-8, replacing invalid sequences with U+FFFD. A leading BOM is dropped. */
export function decodeUtf8(b: Uint8Array): string {
  let i = b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 3 : 0;
  const parts: string[] = [];
  let chunk: number[] = [];
  const flush = () => {
    parts.push(String.fromCodePoint(...chunk));
    chunk = [];
  };
  while (i < b.length) {
    const x = b[i]!;
    let cp = 0xfffd;
    let need = 0;
    if (x < 0x80) cp = x;
    else if (x >= 0xc2 && x < 0xe0) {
      need = 1;
      cp = x & 31;
    } else if (x >= 0xe0 && x < 0xf0) {
      need = 2;
      cp = x & 15;
    } else if (x >= 0xf0 && x < 0xf5) {
      need = 3;
      cp = x & 7;
    }
    let ok = true;
    for (let k = 1; k <= need; k++) {
      const y = b[i + k];
      if (y === undefined || (y & 0xc0) !== 0x80) {
        ok = false;
        break;
      }
      cp = (cp << 6) | (y & 63);
    }
    const tooSmall = (need === 2 && cp < 0x800) || (need === 3 && (cp < 0x10000 || cp > 0x10ffff));
    const surrogate = cp >= 0xd800 && cp <= 0xdfff;
    if (!ok || tooSmall || surrogate) {
      chunk.push(0xfffd);
      i += 1;
    } else {
      chunk.push(cp);
      i += need + 1;
    }
    if (chunk.length >= 8192) flush();
  }
  flush();
  return parts.join('');
}
