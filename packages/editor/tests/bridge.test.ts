import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorBridge } from '../src/bridge';
import type { EditorToApp } from '../src/protocol';

let sent: EditorToApp[];
let bridge: EditorBridge;

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  document.body.innerHTML = '<div id="e"></div>';
  bridge = new EditorBridge(document.getElementById('e')!, { post: (m) => sent.push(m) });
});
afterEach(() => vi.useRealTimers());

const type = (text: string) => {
  const v = bridge.editor.view;
  v.dispatch({ changes: { from: v.state.doc.length, insert: text } });
};
const of = (t: EditorToApp['type']) => sent.filter((m) => m.type === t);

describe('EditorBridge', () => {
  it('announces ready', () => {
    expect(sent[0]).toEqual({ type: 'ready', version: '1' });
  });

  it('loads a note and debounces changes with increasing seq', () => {
    bridge.handle({
      type: 'load',
      noteId: 7,
      text: 'Hi',
      baseDir: '',
      theme: 'light',
      fontScale: 1,
    });
    expect(bridge.editor.view.state.doc.toString()).toBe('Hi');
    type(' a');
    type('b');
    expect(of('changed')).toHaveLength(0);
    vi.advanceTimersByTime(300);
    expect(of('changed')).toEqual([{ type: 'changed', noteId: 7, seq: 2, text: 'Hi ab' }]);
  });

  it('flushes pending text when switching notes', () => {
    bridge.handle({ type: 'load', noteId: 1, text: '', baseDir: '', theme: 'light', fontScale: 1 });
    type('unsaved');
    bridge.handle({
      type: 'load',
      noteId: 2,
      text: 'other',
      baseDir: '',
      theme: 'dark',
      fontScale: 1.2,
    });
    expect(of('flush')).toEqual([{ type: 'flush', noteId: 1, seq: 1, text: 'unsaved' }]);
    vi.advanceTimersByTime(1000);
    expect(of('changed')).toHaveLength(0);
  });

  it('flushes on request even without changes', () => {
    bridge.handle({
      type: 'load',
      noteId: 3,
      text: 'x',
      baseDir: '',
      theme: 'light',
      fontScale: 1,
    });
    bridge.handle({ type: 'requestFlush' });
    expect(of('flush')).toEqual([{ type: 'flush', noteId: 3, seq: 0, text: 'x' }]);
  });

  it('does not report loading as a change', () => {
    bridge.handle({
      type: 'load',
      noteId: 4,
      text: 'x',
      baseDir: '',
      theme: 'light',
      fontScale: 1,
    });
    vi.advanceTimersByTime(1000);
    expect(of('changed')).toHaveLength(0);
  });

  it('applies format and insertImage messages', () => {
    bridge.handle({
      type: 'load',
      noteId: 5,
      text: 'milk',
      baseDir: '',
      theme: 'light',
      fontScale: 1,
    });
    bridge.handle({ type: 'format', op: 'checkbox' });
    expect(bridge.editor.view.state.doc.toString()).toBe('- [ ] milk');
    bridge.handle({ type: 'insertImage', relPath: '_attachments/a.jpg', alt: '' });
    expect(bridge.editor.view.state.doc.toString()).toContain('![](_attachments/a.jpg)');
  });

  it('ignores malformed messages', () => {
    expect(() => bridge.handle('not json')).not.toThrow();
  });

  it('applies a remote replace without reporting it, keeping the cursor', () => {
    bridge.handle({
      type: 'load',
      noteId: 8,
      text: 'one\ntwo',
      baseDir: '',
      theme: 'light',
      fontScale: 1,
    });
    const v = bridge.editor.view;
    v.dispatch({ selection: { anchor: v.state.doc.length } });
    bridge.handle({ type: 'replace', noteId: 8, text: 'zero\none\ntwo' });
    expect(v.state.doc.toString()).toBe('zero\none\ntwo');
    expect(v.state.selection.main.head).toBe(v.state.doc.length);
    vi.advanceTimersByTime(1000);
    expect(of('changed')).toHaveLength(0);
  });

  it('ignores a replace while edits are unsent, or for another note', () => {
    bridge.handle({
      type: 'load',
      noteId: 9,
      text: 'a',
      baseDir: '',
      theme: 'light',
      fontScale: 1,
    });
    bridge.handle({ type: 'replace', noteId: 10, text: 'other' });
    expect(bridge.editor.view.state.doc.toString()).toBe('a');
    type('b');
    bridge.handle({ type: 'replace', noteId: 9, text: 'remote' });
    expect(bridge.editor.view.state.doc.toString()).toBe('ab');
  });
});
