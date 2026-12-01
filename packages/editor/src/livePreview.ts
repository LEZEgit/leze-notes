/**
 * Live preview (FR-002): Markdown formats inline as you type, Bear/Obsidian style. Syntax markers
 * are hidden on every line except the ones the cursor is on, so editing stays plain text.
 */
import { syntaxTree } from '@codemirror/language';
import type { EditorState, Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { toggleTaskText } from './format';

class CheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }
  override eq(other: CheckboxWidget): boolean {
    return other.checked === this.checked;
  }
  toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement('span');
    wrap.className = 'cm-lp-task';
    wrap.setAttribute('role', 'checkbox');
    wrap.setAttribute('aria-checked', String(this.checked));
    wrap.setAttribute('aria-label', this.checked ? 'Done' : 'To do');
    wrap.dataset.checked = String(this.checked);
    wrap.addEventListener('mousedown', (e) => e.preventDefault()); // keep keyboard closed
    wrap.addEventListener('click', (e) => {
      e.preventDefault();
      const pos = view.posAtDOM(wrap);
      const line = view.state.doc.lineAt(pos);
      const next = toggleTaskText(line.text);
      if (next !== null) view.dispatch({ changes: { from: line.from, to: line.to, insert: next } });
    });
    return wrap;
  }
  override ignoreEvent(): boolean {
    return false;
  }
}

class BulletWidget extends WidgetType {
  override eq(): boolean {
    return true;
  }
  toDOM(): HTMLElement {
    const s = document.createElement('span');
    s.className = 'cm-lp-bullet';
    s.textContent = '•';
    return s;
  }
}

/**
 * Folder URL that relative image links resolve against (the open note's folder in the app's
 * local copy of the bucket, ending in `/`). Set by the bridge on `load`.
 */
let imageBase = '';
export function setImageBase(dir: string): void {
  imageBase = dir && !dir.endsWith('/') ? dir + '/' : dir;
}

/** `_attachments/a b.jpg` → `<base>_attachments/a%20b.jpg`; absolute URLs pass through. */
export function resolveImageSrc(url: string, base = imageBase): string {
  const u = url.trim().replace(/^<|>$/g, '');
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return u;
  const enc = u
    .split('/')
    .map((seg) => {
      try {
        return encodeURIComponent(decodeURIComponent(seg));
      } catch {
        return encodeURIComponent(seg);
      }
    })
    .join('/');
  return base + enc;
}

class ImageWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly alt: string,
  ) {
    super();
  }
  override eq(other: ImageWidget): boolean {
    return other.src === this.src && other.alt === this.alt;
  }
  toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement('span');
    wrap.className = 'cm-lp-image';
    const img = document.createElement('img');
    img.alt = this.alt;
    img.src = this.src;
    img.addEventListener('load', () => view.requestMeasure());
    img.addEventListener('error', () => {
      wrap.textContent = '';
      wrap.className = 'cm-lp-image cm-lp-image-missing';
      wrap.textContent = this.alt
        ? `Image not available yet: ${this.alt}`
        : 'Image not available yet';
      view.requestMeasure();
    });
    wrap.appendChild(img);
    return wrap;
  }
  override get estimatedHeight(): number {
    return 200;
  }
}

const hide = Decoration.replace({});
const bullet = Decoration.replace({ widget: new BulletWidget() });
const mark = (cls: string) => Decoration.mark({ class: cls });
const line = (cls: string) => Decoration.line({ class: cls });

const HEADING = /^ATXHeading([1-6])$/;
const SETEXT = /^SetextHeading([12])$/;

/** Line numbers touched by any selection range. */
function activeLines(state: EditorState, focused: boolean): Set<number> {
  const set = new Set<number>();
  if (!focused) return set;
  for (const r of state.selection.ranges) {
    const a = state.doc.lineAt(r.from).number;
    const b = state.doc.lineAt(r.to).number;
    for (let n = a; n <= b; n++) set.add(n);
  }
  return set;
}

export function buildDecorations(view: EditorView): DecorationSet {
  const { state } = view;
  const active = activeLines(state, view.hasFocus);
  const isActive = (pos: number) => active.has(state.doc.lineAt(pos).number);
  const decos: Range<Decoration>[] = [];
  const addLines = (from: number, to: number, cls: string) => {
    for (let pos = from; pos <= to;) {
      const l = state.doc.lineAt(pos);
      decos.push(line(cls).range(l.from));
      pos = l.to + 1;
    }
  };

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter: (node) => {
        const name = node.name;
        let m: RegExpExecArray | null;

        if ((m = HEADING.exec(name))) {
          decos.push(line(`cm-lp-h cm-lp-h${m[1]}`).range(state.doc.lineAt(node.from).from));
          return;
        }
        if ((m = SETEXT.exec(name))) {
          addLines(node.from, node.to, `cm-lp-h cm-lp-h${m[1]}`);
          return;
        }

        switch (name) {
          case 'HeaderMark': {
            if (isActive(node.from)) return;
            const parent = node.node.parent?.name ?? '';
            if (SETEXT.test(parent)) {
              decos.push(line('cm-lp-setext-underline').range(state.doc.lineAt(node.from).from));
              return;
            }
            const end = state.sliceDoc(node.to, node.to + 1) === ' ' ? node.to + 1 : node.to;
            if (end > node.from) decos.push(hide.range(node.from, end));
            return;
          }
          case 'StrongEmphasis':
            decos.push(mark('cm-lp-strong').range(node.from, node.to));
            return;
          case 'Emphasis':
            decos.push(mark('cm-lp-em').range(node.from, node.to));
            return;
          case 'Strikethrough':
            decos.push(mark('cm-lp-strike').range(node.from, node.to));
            return;
          case 'InlineCode':
            decos.push(mark('cm-lp-code').range(node.from, node.to));
            return;
          case 'EmphasisMark':
          case 'StrikethroughMark':
            if (!isActive(node.from)) decos.push(hide.range(node.from, node.to));
            return;
          case 'CodeMark':
            if (node.node.parent?.name === 'InlineCode' && !isActive(node.from)) {
              decos.push(hide.range(node.from, node.to));
            }
            return;
          case 'Link': {
            const urlNode = node.node.getChild('URL');
            const href = urlNode ? state.sliceDoc(urlNode.from, urlNode.to) : '';
            decos.push(
              Decoration.mark({ class: 'cm-lp-link', attributes: { 'data-href': href } }).range(
                node.from,
                node.to,
              ),
            );
            if (isActive(node.from)) return false;
            // Hide `[`, `](url)` but keep the link text.
            const marks = node.node.getChildren('LinkMark');
            const first = marks[0];
            const second = marks[1];
            if (first) decos.push(hide.range(first.from, first.to));
            if (second && second.from < node.to) decos.push(hide.range(second.from, node.to));
            return false;
          }
          case 'Image': {
            const urlNode = node.node.getChild('URL');
            if (!urlNode) return false;
            const url = state.sliceDoc(urlNode.from, urlNode.to);
            const marks = node.node.getChildren('LinkMark');
            const alt = marks[0] && marks[1] ? state.sliceDoc(marks[0].to, marks[1].from) : '';
            const widget = new ImageWidget(resolveImageSrc(url), alt);
            // Editing the line shows the Markdown with the picture below it; otherwise just the picture.
            if (isActive(node.from))
              decos.push(Decoration.widget({ widget, side: 1 }).range(node.to));
            else decos.push(Decoration.replace({ widget }).range(node.from, node.to));
            return false;
          }
          case 'Blockquote':
            addLines(node.from, node.to, 'cm-lp-quote');
            return;
          case 'QuoteMark': {
            if (isActive(node.from)) return;
            const end = state.sliceDoc(node.to, node.to + 1) === ' ' ? node.to + 1 : node.to;
            decos.push(hide.range(node.from, end));
            return;
          }
          case 'ListMark': {
            const item = node.node.parent;
            const list = item?.parent;
            const task = item?.getChild('Task');
            if (task) {
              // `- [ ] x`: hide the bullet; the checkbox replaces `[ ]`.
              const end = state.sliceDoc(node.to, node.to + 1) === ' ' ? node.to + 1 : node.to;
              if (!isActive(node.from)) decos.push(hide.range(node.from, end));
              return;
            }
            if (list?.name === 'BulletList' && !isActive(node.from)) {
              decos.push(bullet.range(node.from, node.to));
            }
            return;
          }
          case 'TaskMarker': {
            const checked = /x/i.test(state.sliceDoc(node.from, node.to));
            const sel = state.selection.main;
            const cursorInside =
              view.hasFocus && sel.from <= node.to && sel.to >= node.from && isActive(node.from);
            if (!cursorInside || !sel.empty) {
              decos.push(
                Decoration.replace({ widget: new CheckboxWidget(checked) }).range(
                  node.from,
                  node.to,
                ),
              );
            }
            if (checked) {
              const l = state.doc.lineAt(node.from);
              if (node.to + 1 < l.to) decos.push(mark('cm-lp-done').range(node.to + 1, l.to));
            }
            return;
          }
          case 'HorizontalRule':
            decos.push(line('cm-lp-hr').range(state.doc.lineAt(node.from).from));
            if (!isActive(node.from)) decos.push(hide.range(node.from, node.to));
            return;
          case 'FencedCode':
            addLines(node.from, node.to, 'cm-lp-codeblock');
            return;
          case 'CodeInfo':
            decos.push(mark('cm-lp-codeinfo').range(node.from, node.to));
            return;
          case 'URL':
            // Bare autolinks / URLs outside Link nodes.
            if (node.node.parent?.name !== 'Link') {
              decos.push(
                Decoration.mark({
                  class: 'cm-lp-link',
                  attributes: { 'data-href': state.sliceDoc(node.from, node.to) },
                }).range(node.from, node.to),
              );
            }
            return;
        }
        return;
      },
    });
  }
  return Decoration.set(decos, true);
}

export const livePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildDecorations(view);
    }
    update(u: ViewUpdate) {
      if (
        u.docChanged ||
        u.viewportChanged ||
        u.selectionSet ||
        u.focusChanged ||
        syntaxTree(u.startState) !== syntaxTree(u.state)
      ) {
        this.decorations = buildDecorations(u.view);
      }
    }
  },
  { decorations: (v) => v.decorations },
);
