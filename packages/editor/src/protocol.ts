/**
 * Messages between the app and the editor WebView (contracts/editor-bridge.md).
 * Imported by the app as types only.
 */

export type Theme = 'light' | 'dark';

export type FormatOp = 'bold' | 'italic' | 'heading' | 'checkbox' | 'list' | 'link' | 'code';

export type AppToEditor =
  | {
      type: 'load';
      noteId: number;
      text: string;
      baseDir: string;
      theme: Theme;
      fontScale: number;
      /** Put the cursor at the end and focus (new notes, Today). */
      focus?: boolean;
      /** Opened from search: highlight these words and scroll to the first match. */
      find?: string;
    }
  | { type: 'insertImage'; relPath: string; alt: string }
  | { type: 'setTheme'; theme: Theme; fontScale: number }
  | { type: 'focus' }
  | { type: 'blur' }
  | { type: 'format'; op: FormatOp }
  | { type: 'requestFlush' }
  /**
   * The open note changed on another device and was pulled. Applied as a minimal change that keeps
   * the cursor where it is, and only if the editor has no unsent edits (they win, and sync turns
   * them into a conflict copy if needed).
   */
  | { type: 'replace'; noteId: number; text: string };

export type EditorToApp =
  | { type: 'ready'; version: string }
  | { type: 'changed'; noteId: number; seq: number; text: string }
  | { type: 'flush'; noteId: number; seq: number; text: string }
  | { type: 'openLink'; href: string }
  | { type: 'pasteImage' }
  | { type: 'selection'; empty: boolean; formats: FormatOp[] }
  | { type: 'log'; level: 'info' | 'error'; message: string };

export const EDITOR_PROTOCOL_VERSION = '1';

/** Debounce for `changed` messages (plan.md: local save within 1 s, debounced 300 ms). */
export const CHANGE_DEBOUNCE_MS = 300;
