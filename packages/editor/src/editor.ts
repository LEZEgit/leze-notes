/**
 * CodeMirror 6 editor base (T019): GFM Markdown, history, soft wrap, live preview, theme.
 */
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { indentUnit } from '@codemirror/language';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap, drawSelection } from '@codemirror/view';
import { searchHighlights } from './find';
import { livePreview } from './livePreview';
import type { Theme } from './protocol';
import { editorTheme } from './theme';

export interface EditorOptions {
  parent: HTMLElement;
  doc?: string;
  theme?: Theme;
  fontScale?: number;
  /** Called after every document change (not debounced). */
  onDocChanged?: (view: EditorView) => void;
  onSelectionChanged?: (view: EditorView) => void;
  onLinkTap?: (href: string) => void;
}

export interface EditorHandle {
  view: EditorView;
  setDoc(text: string): void;
  setTheme(theme: Theme, fontScale: number): void;
}

export function baseExtensions(): Extension[] {
  return [
    history(),
    drawSelection(),
    EditorView.lineWrapping,
    indentUnit.of('  '),
    markdown({ base: markdownLanguage, addKeymap: true }),
    keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
    livePreview,
    searchHighlights,
    // A little breathing room between the cursor and the bottom edge (the app ends the WebView
    // above the keyboard and its formatting bar).
    EditorView.scrollMargins.of(() => ({ top: 16, bottom: 40 })),
    EditorView.contentAttributes.of({
      autocapitalize: 'sentences',
      autocorrect: 'on',
      spellcheck: 'true',
      'aria-label': 'Note text',
    }),
  ];
}

export function createEditor(opts: EditorOptions): EditorHandle {
  const themeCompartment = new Compartment();
  let theme: Theme = opts.theme ?? 'light';
  let fontScale = opts.fontScale ?? 1;
  // Line of the cursor before the current tap, so tapping a link on another line opens it while
  // tapping a link on the line being edited just moves the cursor.
  let lineBeforeTap = -1;
  const makeState = (doc: string) =>
    EditorState.create({
      doc,
      extensions: [
        baseExtensions(),
        themeCompartment.of(editorTheme(theme, fontScale)),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) opts.onDocChanged?.(u.view);
          if (u.selectionSet || u.docChanged) opts.onSelectionChanged?.(u.view);
        }),
        EditorView.domEventHandlers({
          mousedown: (_e, v) => {
            lineBeforeTap = v.hasFocus ? v.state.doc.lineAt(v.state.selection.main.head).number : -1;
            return false;
          },
          click: (e, v) => {
            const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('.cm-lp-link');
            const href = el?.dataset.href;
            const tappedLine = el ? v.state.doc.lineAt(v.posAtDOM(el)).number : -1;
            if (href && opts.onLinkTap && tappedLine !== lineBeforeTap) {
              e.preventDefault();
              opts.onLinkTap(href);
              return true;
            }
            return false;
          },
        }),
      ],
    });

  const view = new EditorView({ state: makeState(opts.doc ?? ''), parent: opts.parent });

  return {
    view,
    // A fresh state per note so undo history never crosses notes.
    setDoc: (text) => view.setState(makeState(text)),
    setTheme: (t, f) => {
      theme = t;
      fontScale = f;
      view.dispatch({ effects: themeCompartment.reconfigure(editorTheme(t, f)) });
    },
  };
}
