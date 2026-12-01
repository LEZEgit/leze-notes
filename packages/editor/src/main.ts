import { EditorBridge } from './bridge';

declare global {
  interface Window {
    /** Called by the app via `injectJavaScript`. */
    leze?: { receive(msg: string): void; bridge: EditorBridge };
  }
}

const root = document.getElementById('editor');
if (!root) throw new Error('#editor missing');
const bridge = new EditorBridge(root);
window.leze = { receive: (msg) => bridge.handle(msg), bridge };

// react-native-webview delivers `postMessage` from the app as a `message` event on window (iOS)
// or document (Android).
const onMessage = (e: Event) => {
  const data = (e as MessageEvent).data;
  if (typeof data === 'string') bridge.handle(data);
};
window.addEventListener('message', onMessage);
document.addEventListener('message', onMessage);

window.addEventListener('error', (e) => {
  const rn = (window as { ReactNativeWebView?: { postMessage(s: string): void } }).ReactNativeWebView;
  rn?.postMessage(JSON.stringify({ type: 'log', level: 'error', message: String(e.message) }));
});

// Desktop dev page: load a sample note so the editor can be tried without the app.
if (!(window as { ReactNativeWebView?: unknown }).ReactNativeWebView && import.meta.env.DEV) {
  const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  void import('./sample').then(({ SAMPLE }) =>
    bridge.handle({ type: 'load', noteId: 1, text: SAMPLE, baseDir: '', theme: dark ? 'dark' : 'light', fontScale: 1 }),
  );
}
