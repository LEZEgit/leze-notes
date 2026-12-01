/**
 * Host for the CodeMirror editor running in a WebView (T021, contracts/editor-bridge.md).
 *
 * The app never trusts editor text for a different note than the one loaded, and ignores `changed`
 * messages whose `seq` is not newer than the last one handled.
 */
import type { AppToEditor, EditorToApp, FormatOp } from '@leze/editor/src/protocol';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  type ComponentType,
  type Ref,
} from 'react';
import { StyleSheet } from 'react-native';
import {
  WebView as RNWebView,
  type WebViewMessageEvent,
  type WebViewProps,
} from 'react-native-webview';
import { EDITOR_HTML } from '../../assets/editor/editorHtml.generated';
import { filesRootUri } from '../platform/attachmentFiles';
import { useTheme } from '../ui/theme';

// react-native-webview's class typing resolves its props to `never` under current TypeScript
// (`WebViewProps & undefined`). Re-type the parts we use.
interface WebViewHandle {
  injectJavaScript(script: string): void;
  reload(): void;
}
/** The WebView may read the local copy of the bucket, so note images load offline. */
const fileRoot = filesRootUri();

const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebViewHandle> }>;

export interface MarkdownEditorHandle {
  format(op: FormatOp): void;
  focus(): void;
  blur(): void;
  insertImage(relPath: string, alt?: string): void;
  /** Asks the editor to send its current text now. Resolves when it arrives (or after a timeout). */
  flush(timeoutMs?: number): Promise<void>;
  /** Shows text pulled from another device, keeping the cursor (ignored if edits are unsent). */
  replace(text: string): void;
}

export interface MarkdownEditorProps {
  noteId: number;
  text: string;
  /** Directory that relative image links resolve against (file:// URL). */
  baseDir?: string;
  autoFocus?: boolean;
  /** Opened from search: highlight these words and scroll to the first match. */
  find?: string;
  /** Called for every accepted `changed` or `flush` message, in order. */
  onText: (text: string, kind: 'changed' | 'flush') => void;
  onSelection?: (formats: FormatOp[]) => void;
  onOpenLink?: (href: string) => void;
  onPasteImage?: () => void;
}

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(
  function MarkdownEditor(props, ref) {
    const {
      noteId,
      text,
      baseDir = '',
      autoFocus,
      find,
      onText,
      onSelection,
      onOpenLink,
      onPasteImage,
    } = props;
    const theme = useTheme();
    const web = useRef<WebViewHandle>(null);
    const ready = useRef(false);
    const lastSeq = useRef(0);
    const flushWaiters = useRef<(() => void)[]>([]);
    const loadedFor = useRef<number | null>(null);

    const send = useCallback((msg: AppToEditor) => {
      const payload = JSON.stringify(JSON.stringify(msg));
      web.current?.injectJavaScript(`window.leze && window.leze.receive(${payload}); true;`);
    }, []);

    const load = useCallback(() => {
      lastSeq.current = 0;
      loadedFor.current = noteId;
      send({
        type: 'load',
        noteId,
        text,
        baseDir,
        theme: theme.dark ? 'dark' : 'light',
        fontScale: theme.fontScale,
        focus: autoFocus,
        find,
      });
      // Only when the note changes; text updates while editing must not reload the document.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [noteId, send]);

    useEffect(() => {
      if (ready.current && loadedFor.current !== noteId) load();
    }, [noteId, load]);

    useEffect(() => {
      if (ready.current)
        send({
          type: 'setTheme',
          theme: theme.dark ? 'dark' : 'light',
          fontScale: theme.fontScale,
        });
    }, [theme.dark, theme.fontScale, send]);

    useImperativeHandle(
      ref,
      () => ({
        format: (op) => send({ type: 'format', op }),
        focus: () => send({ type: 'focus' }),
        blur: () => send({ type: 'blur' }),
        insertImage: (relPath, alt = '') => send({ type: 'insertImage', relPath, alt }),
        replace: (text) => {
          if (loadedFor.current !== null)
            send({ type: 'replace', noteId: loadedFor.current, text });
        },
        flush: (timeoutMs = 600) =>
          new Promise<void>((resolve) => {
            if (!ready.current) return resolve();
            const timer = setTimeout(done, timeoutMs);
            function done() {
              clearTimeout(timer);
              flushWaiters.current = flushWaiters.current.filter((w) => w !== done);
              resolve();
            }
            flushWaiters.current.push(done);
            send({ type: 'requestFlush' });
          }),
      }),
      [send],
    );

    const onMessage = useCallback(
      (e: WebViewMessageEvent) => {
        let msg: EditorToApp;
        try {
          msg = JSON.parse(e.nativeEvent.data) as EditorToApp;
        } catch {
          return;
        }
        switch (msg.type) {
          case 'ready':
            ready.current = true;
            load();
            break;
          case 'changed':
          case 'flush':
            if (
              msg.noteId === noteId &&
              (msg.seq > lastSeq.current || (msg.type === 'flush' && msg.seq === lastSeq.current))
            ) {
              const isNew = msg.seq > lastSeq.current;
              lastSeq.current = msg.seq;
              if (isNew) onText(msg.text, msg.type);
            }
            if (msg.type === 'flush') flushWaiters.current.slice().forEach((w) => w());
            break;
          case 'selection':
            onSelection?.(msg.formats);
            break;
          case 'openLink':
            onOpenLink?.(msg.href);
            break;
          case 'pasteImage':
            onPasteImage?.();
            break;
          case 'log':
            if (msg.level === 'error') console.warn('[editor]', msg.message);
            break;
        }
      },
      [noteId, load, onText, onSelection, onOpenLink, onPasteImage],
    );

    return (
      <WebView
        ref={web}
        originWhitelist={['*']}
        source={{ html: EDITOR_HTML, baseUrl: fileRoot }}
        onMessage={onMessage}
        style={[styles.web, { backgroundColor: theme.colors.editorBg }]}
        containerStyle={{ backgroundColor: theme.colors.editorBg }}
        keyboardDisplayRequiresUserAction={false}
        hideKeyboardAccessoryView
        allowFileAccess
        allowFileAccessFromFileURLs
        allowingReadAccessToURL={fileRoot}
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        dataDetectorTypes="none"
        // CodeMirror scrolls its own content; letting the WebView's outer scroll view move too makes
        // iOS shift the page under the keyboard and hide the cursor.
        bounces={false}
        scrollEnabled={false}
        textInteractionEnabled
        webviewDebuggingEnabled={__DEV__}
        onContentProcessDidTerminate={() => {
          // iOS can kill the web process under memory pressure: reload and resend the note.
          ready.current = false;
          web.current?.reload();
        }}
      />
    );
  },
);

const styles = StyleSheet.create({ web: { flex: 1 } });
