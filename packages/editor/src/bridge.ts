/**
 * Editor side of the app ↔ editor bridge (T020, contracts/editor-bridge.md).
 *
 * The app owns persistence. The editor reports text with a monotonically increasing `seq`, so the
 * app can ignore stale messages, and flushes immediately when it loses focus or the page is hidden
 * (FR-003: never lose a word).
 */
import { EditorSelection, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { createEditor, type EditorHandle } from './editor';
import { showMatches } from './find';
import { setImageBase } from './livePreview';
import { activeFormats, formatSpec } from './format';
import {
  CHANGE_DEBOUNCE_MS,
  EDITOR_PROTOCOL_VERSION,
  type AppToEditor,
  type EditorToApp,
} from './protocol';

export interface BridgeHost {
  post(msg: EditorToApp): void;
}

/** Posts to React Native's WebView, or logs to the console in a desktop browser (dev page). */
export function defaultHost(): BridgeHost {
  const rn = (globalThis as { ReactNativeWebView?: { postMessage(s: string): void } })
    .ReactNativeWebView;
  return {
    post: (msg) => {
      if (rn) rn.postMessage(JSON.stringify(msg));
      else if (msg.type !== 'selection') console.debug('[editor→app]', msg);
    },
  };
}

export class EditorBridge {
  readonly editor: EditorHandle;
  private noteId: number | null = null;
  private seq = 0;
  private lastSentSeq = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private baseDir = '';
  private applyingRemote = false;

  constructor(
    parent: HTMLElement,
    private readonly host: BridgeHost = defaultHost(),
  ) {
    this.editor = createEditor({
      parent,
      onDocChanged: () => this.onDocChanged(),
      onSelectionChanged: (v) => this.onSelection(v),
      onLinkTap: (href) => this.host.post({ type: 'openLink', href }),
    });

    const dom = this.editor.view.contentDOM;
    dom.addEventListener('blur', () => this.flush());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.flush();
    });
    window.addEventListener('pagehide', () => this.flush());
    // The app shrinks the WebView when the keyboard opens: bring the cursor back into view.
    const keepCursorVisible = () => {
      const v = this.editor.view;
      if (v.hasFocus)
        v.dispatch({
          effects: EditorView.scrollIntoView(v.state.selection.main.head, {
            y: 'nearest',
            yMargin: 40,
          }),
        });
    };
    window.addEventListener('resize', keepCursorVisible);
    window.visualViewport?.addEventListener('resize', keepCursorVisible);
    dom.addEventListener('paste', (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items ?? []);
      const hasText = items.some((i) => i.type === 'text/plain');
      if (!hasText && items.some((i) => i.type.startsWith('image/'))) {
        e.preventDefault();
        this.host.post({ type: 'pasteImage' });
      }
    });

    this.host.post({ type: 'ready', version: EDITOR_PROTOCOL_VERSION });
  }

  get currentBaseDir(): string {
    return this.baseDir;
  }

  /** Entry point for messages from the app (string from WebView or parsed object). */
  handle(raw: string | AppToEditor): void {
    let msg: AppToEditor;
    try {
      msg = typeof raw === 'string' ? (JSON.parse(raw) as AppToEditor) : raw;
    } catch {
      return;
    }
    const view = this.editor.view;
    switch (msg.type) {
      case 'load': {
        // Never let edits of the previous note get lost when switching.
        this.flush();
        this.noteId = msg.noteId;
        this.baseDir = msg.baseDir;
        setImageBase(msg.baseDir);
        this.seq = 0;
        this.lastSentSeq = 0;
        this.editor.setTheme(msg.theme, msg.fontScale);
        this.editor.setDoc(msg.text);
        if (msg.find) {
          // Let layout settle so scrolling to the match lands in the right place.
          const find = msg.find;
          requestAnimationFrame(() => showMatches(view, find));
        } else if (msg.focus) {
          const end = view.state.doc.length;
          view.dispatch({ selection: EditorSelection.cursor(end), scrollIntoView: true });
          view.focus();
        }
        break;
      }
      case 'setTheme':
        this.editor.setTheme(msg.theme, msg.fontScale);
        break;
      case 'focus':
        view.focus();
        break;
      case 'blur':
        view.contentDOM.blur();
        break;
      case 'format':
        view.dispatch(view.state.update(formatSpec(view.state, msg.op), { scrollIntoView: true }));
        view.focus();
        break;
      case 'insertImage': {
        // Images go on a line of their own, so they render as a block in every Markdown app.
        const { from, to } = view.state.selection.main;
        const lineStart = view.state.doc.lineAt(from).from === from;
        const text = `${lineStart ? '' : '\n'}![${msg.alt}](${msg.relPath.replace(/ /g, '%20')})\n`;
        view.dispatch({
          changes: { from, to, insert: text },
          selection: EditorSelection.cursor(from + text.length),
          scrollIntoView: true,
        });
        break;
      }
      case 'requestFlush':
        this.flush(true);
        break;
      case 'replace': {
        if (msg.noteId !== this.noteId || this.seq > this.lastSentSeq) break;
        const cur = view.state.doc.toString();
        if (cur === msg.text) break;
        // Change only the differing middle, so the cursor maps through it naturally.
        let start = 0;
        const max = Math.min(cur.length, msg.text.length);
        while (start < max && cur.charCodeAt(start) === msg.text.charCodeAt(start)) start++;
        let end = 0;
        while (
          end < max - start &&
          cur.charCodeAt(cur.length - 1 - end) === msg.text.charCodeAt(msg.text.length - 1 - end)
        )
          end++;
        this.applyingRemote = true;
        try {
          view.dispatch({
            changes: {
              from: start,
              to: cur.length - end,
              insert: msg.text.slice(start, msg.text.length - end),
            },
            annotations: Transaction.addToHistory.of(false),
          });
        } finally {
          this.applyingRemote = false;
        }
        break;
      }
    }
  }

  private onDocChanged(): void {
    if (this.noteId === null || this.applyingRemote) return;
    this.seq++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.send('changed'), CHANGE_DEBOUNCE_MS);
  }

  /** Sends pending text right away. `force` sends even if nothing changed since the last send. */
  flush(force = false): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.noteId === null) return;
    if (force || this.seq > this.lastSentSeq) this.send('flush');
  }

  private send(type: 'changed' | 'flush'): void {
    if (this.noteId === null) return;
    this.timer = null;
    this.lastSentSeq = this.seq;
    this.host.post({
      type,
      noteId: this.noteId,
      seq: this.seq,
      text: this.editor.view.state.doc.toString(),
    });
  }

  private onSelection(view: EditorView): void {
    this.host.post({
      type: 'selection',
      empty: view.state.selection.main.empty,
      formats: activeFormats(view.state),
    });
  }
}
