/**
 * Search highlights: when a note is opened from search, every match of the query is marked and
 * the first one is scrolled into view. Matching mirrors the SQLite FTS index: case- and
 * accent-insensitive, each word matched as a prefix of a word.
 */
import { StateEffect, StateField, type EditorState, type Range } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';

/** Lower-cases and strips accents, keeping a map from folded index to original index. */
export function foldWithMap(text: string): { folded: string; map: number[] } {
  let folded = '';
  const map: number[] = [];
  let i = 0;
  for (const ch of text) {
    const f = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    for (let k = 0; k < f.length; k++) {
      folded += f[k];
      map.push(i);
    }
    i += ch.length;
  }
  map.push(i);
  return { folded, map };
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}_]/u.test(c);

/** Ranges in `text` where a query word starts a word. Sorted, non-overlapping. */
export function findMatches(text: string, query: string): { from: number; to: number }[] {
  const words = query
    .split(/\s+/)
    .map((w) => fold(w.replace(/"/g, '')))
    .filter(Boolean);
  if (!words.length) return [];
  const { folded, map } = foldWithMap(text);
  const out: { from: number; to: number }[] = [];
  for (const w of words) {
    let at = folded.indexOf(w);
    while (at >= 0) {
      if (!isWordChar(folded[at - 1])) out.push({ from: map[at]!, to: map[at + w.length]! });
      at = folded.indexOf(w, at + 1);
    }
  }
  out.sort((a, b) => a.from - b.from || b.to - a.to);
  const merged: { from: number; to: number }[] = [];
  for (const r of out) {
    const last = merged[merged.length - 1];
    if (last && r.from < last.to) last.to = Math.max(last.to, r.to);
    else merged.push({ ...r });
  }
  return merged;
}

const setFind = StateEffect.define<{ from: number; to: number }[]>();
const hit = Decoration.mark({ class: 'cm-search-hit' });
const firstHit = Decoration.mark({ class: 'cm-search-hit cm-search-hit-first' });

export const searchHighlights = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects) {
      if (e.is(setFind)) {
        const ranges: Range<Decoration>[] = e.value.map((r, i) => (i === 0 ? firstHit : hit).range(r.from, r.to));
        return Decoration.set(ranges);
      }
    }
    // Highlights go away as soon as the user edits.
    return tr.docChanged ? Decoration.none : deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** Marks matches of `query` and scrolls the first one to the middle of the screen. Returns the count. */
export function showMatches(view: EditorView, query: string): number {
  const matches = findMatches(view.state.doc.toString(), query);
  const first = matches[0];
  view.dispatch({
    effects: [
      setFind.of(matches),
      ...(first ? [EditorView.scrollIntoView(first.from, { y: 'center' })] : []),
    ],
  });
  return matches.length;
}

export const hasHighlights = (state: EditorState) => state.field(searchHighlights, false)?.size ?? 0;
