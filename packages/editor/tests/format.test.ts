import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import {
  activeFormats,
  cycleCheckbox,
  cycleHeading,
  formatSpec,
  toggleBullet,
  toggleTaskText,
} from '../src/format';
import type { FormatOp } from '../src/protocol';

function apply(doc: string, from: number, to: number, op: FormatOp) {
  const state = EditorState.create({ doc, selection: EditorSelection.single(from, to) });
  const next = state.update(formatSpec(state, op)).state;
  return { doc: next.doc.toString(), sel: [next.selection.main.from, next.selection.main.to] };
}

describe('inline formats', () => {
  it('wraps and unwraps bold', () => {
    const wrapped = apply('hello world', 0, 5, 'bold');
    expect(wrapped.doc).toBe('**hello** world');
    expect(wrapped.sel).toEqual([2, 7]);
    expect(apply('**hello** world', 2, 7, 'bold').doc).toBe('hello world');
    expect(apply('**hello** world', 0, 9, 'bold').doc).toBe('hello world');
  });

  it('inserts an empty pair at the cursor', () => {
    const r = apply('ab', 1, 1, 'italic');
    expect(r.doc).toBe('a**b');
    expect(r.sel).toEqual([2, 2]);
  });

  it('inline code', () => {
    expect(apply('x = 1', 0, 5, 'code').doc).toBe('`x = 1`');
  });

  it('links: text becomes [text](), a URL becomes [](url)', () => {
    const t = apply('see docs', 4, 8, 'link');
    expect(t.doc).toBe('see [docs]()');
    expect(t.sel).toEqual([11, 11]);
    const u = apply('https://x.y', 0, 11, 'link');
    expect(u.doc).toBe('[](https://x.y)');
    expect(u.sel).toEqual([1, 1]);
  });
});

describe('line formats', () => {
  it('cycles headings', () => {
    expect(cycleHeading('Title')).toBe('# Title');
    expect(cycleHeading('# Title')).toBe('## Title');
    expect(cycleHeading('### Title')).toBe('Title');
  });

  it('cycles checkboxes', () => {
    expect(cycleCheckbox('milk')).toBe('- [ ] milk');
    expect(cycleCheckbox('- milk')).toBe('- [ ] milk');
    expect(cycleCheckbox('- [ ] milk')).toBe('- [x] milk');
    expect(cycleCheckbox('  - [x] milk')).toBe('  milk');
  });

  it('toggles bullets', () => {
    expect(toggleBullet('a')).toBe('- a');
    expect(toggleBullet('- a')).toBe('a');
    expect(toggleBullet('- [ ] a')).toBe('a');
  });

  it('toggles task state', () => {
    expect(toggleTaskText('- [ ] a')).toBe('- [x] a');
    expect(toggleTaskText('* [X] a')).toBe('* [ ] a');
    expect(toggleTaskText('a')).toBeNull();
  });

  it('applies to every selected line', () => {
    expect(apply('a\nb\nc', 0, 3, 'list').doc).toBe('- a\n- b\nc');
  });

  it('reports active formats', () => {
    const s = EditorState.create({ doc: '## H\n- [ ] t', selection: { anchor: 0 } });
    expect(activeFormats(s)).toEqual(['heading']);
    const t = EditorState.create({ doc: '## H\n- [ ] t', selection: { anchor: 7 } });
    expect(activeFormats(t)).toEqual(['checkbox']);
  });
});
