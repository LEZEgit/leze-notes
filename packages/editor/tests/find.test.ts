import { describe, expect, it, vi } from 'vitest';
import { EditorBridge } from '../src/bridge';
import { findMatches, foldWithMap } from '../src/find';

describe('findMatches', () => {
  it('matches words as prefixes, ignoring case and accents', () => {
    const t = 'Palace and palaces. Café at the CAFE. apalace';
    const m = findMatches(t, 'pala cafe');
    expect(m.map((r) => t.slice(r.from, r.to))).toEqual(['Pala', 'pala', 'Café', 'CAFE']);
  });

  it('maps positions back through accents and emoji', () => {
    const t = '😀 Café ok';
    const [r] = findMatches(t, 'cafe');
    expect(t.slice(r!.from, r!.to)).toBe(t.slice(3, 8)); // 'Cafe' plus the combining accent
    expect(foldWithMap('É').folded).toBe('e');
  });

  it('returns nothing for empty queries', () => {
    expect(findMatches('abc', '  ')).toEqual([]);
  });
});

describe('opening from search', () => {
  it('highlights matches and clears them on edit', () => {
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => cb());
    document.body.innerHTML = '<div id="e"></div>';
    const b = new EditorBridge(document.getElementById('e')!, { post: () => undefined });
    b.handle({ type: 'load', noteId: 1, text: 'one\ntwo palace\nthree palace', baseDir: '', theme: 'light', fontScale: 1, find: 'pal' });
    const dom = b.editor.view.contentDOM;
    expect(dom.querySelectorAll('.cm-search-hit').length).toBe(2);
    expect(dom.querySelectorAll('.cm-search-hit-first').length).toBe(1);
    b.editor.view.dispatch({ changes: { from: 0, insert: 'x' } });
    expect(dom.querySelectorAll('.cm-search-hit').length).toBe(0);
    vi.unstubAllGlobals();
  });
});
