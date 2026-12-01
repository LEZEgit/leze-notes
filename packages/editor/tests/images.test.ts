import { describe, expect, it } from 'vitest';
import { EditorBridge } from '../src/bridge';
import { resolveImageSrc } from '../src/livePreview';

// jsdom has no layout; CodeMirror measures after a widget changes height.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

describe('images', () => {
  it('resolves relative links against the note folder, encoding each segment once', () => {
    const base = 'file:///docs/files/Work%20Stuff/';
    expect(resolveImageSrc('_attachments/a b.jpg', base)).toBe(
      'file:///docs/files/Work%20Stuff/_attachments/a%20b.jpg',
    );
    expect(resolveImageSrc('_attachments/a%20b.jpg', base)).toBe(
      'file:///docs/files/Work%20Stuff/_attachments/a%20b.jpg',
    );
    expect(resolveImageSrc('https://x.test/p.png', base)).toBe('https://x.test/p.png');
  });

  it('renders an image widget and inserts images on their own line', () => {
    document.body.innerHTML = '<div id="e"></div>';
    const bridge = new EditorBridge(document.getElementById('e')!, { post: () => undefined });
    bridge.handle({
      type: 'load',
      noteId: 1,
      text: 'milk',
      baseDir: 'file:///d/Work',
      theme: 'light',
      fontScale: 1,
    });
    const v = bridge.editor.view;
    v.dispatch({ selection: { anchor: 4 } });
    bridge.handle({ type: 'insertImage', relPath: '_attachments/x.jpg', alt: '' });
    expect(v.state.doc.toString()).toBe('milk\n![](_attachments/x.jpg)\n');
    v.contentDOM.blur();
    const img = document.querySelector('.cm-lp-image img') as HTMLImageElement | null;
    expect(img?.getAttribute('src')).toBe('file:///d/Work/_attachments/x.jpg');
  });
});
