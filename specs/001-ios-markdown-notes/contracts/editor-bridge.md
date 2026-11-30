# Contract: app ↔ editor bridge

The editor (CodeMirror 6, `packages/editor`) runs in a WebView. Messages are JSON over `postMessage` / `window.ReactNativeWebView.postMessage`. Every message has `type` and, where noted, `seq` (monotonic, for ordering).

## App → editor

| type | payload | Meaning |
|---|---|---|
| `load` | `{ noteId, text, baseDir, theme, fontScale }` | Replace document. `baseDir` resolves relative image links to local file URLs. |
| `insertImage` | `{ relPath, alt }` | Insert `![alt](relPath)` at the cursor. |
| `setTheme` | `{ theme: 'light' \| 'dark', fontScale }` | Follow system appearance / Dynamic Type. |
| `focus` / `blur` | — | Keyboard control. |
| `format` | `{ op: 'bold' \| 'italic' \| 'heading' \| 'checkbox' \| 'list' \| 'link' \| 'code' }` | Toolbar actions above the keyboard. |

## Editor → app

| type | payload | Meaning |
|---|---|---|
| `ready` | `{ version }` | Bundle loaded. |
| `changed` | `{ noteId, seq, text }` | Debounced 300 ms after typing; app saves to SQLite. Last `seq` wins. |
| `flush` | `{ noteId, seq, text }` | Sent on blur/visibility change; app saves immediately (FR-003). |
| `openLink` | `{ href }` | Relative `.md` link → open that note; http(s) → in-app browser. |
| `pasteImage` | — | User pasted while clipboard holds an image; app handles via `expo-clipboard`. |
| `selection` | `{ empty, formats[] }` | Enable/disable toolbar states. |

**Rule**: the app never trusts editor text for a different `noteId` than the one loaded, and ignores `changed` with `seq` lower than the last saved.
