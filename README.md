# LEZE Notes

An offline-first, beautifully simple Markdown notes app for iPhone that syncs to storage you own (Cloudflare R2 first, Google Drive later). Notes are plain `.md` files in real folders, so they stay readable by any other tool.

Built with spec-driven development using [GitHub Spec Kit](https://github.com/github/spec-kit).

- Constitution: [`.specify/memory/constitution.md`](.specify/memory/constitution.md)
- v1 spec: [`specs/001-ios-markdown-notes/spec.md`](specs/001-ios-markdown-notes/spec.md)
- Sync design: [`specs/001-ios-markdown-notes/sync-model.md`](specs/001-ios-markdown-notes/sync-model.md)
- Stack decision: [`specs/001-ios-markdown-notes/stack-options.md`](specs/001-ios-markdown-notes/stack-options.md)
- Ideas for later: [`parking-lot.md`](parking-lot.md)

Status: building v1 (six-week time box starting 2026-11-30). The offline app works locally: folder tree, notes, live-preview editor, Today journal note, trash and search. Sync to R2 is next.

## Project layout

```text
apps/mobile/       Expo app (Expo Router screens in app/, SQLite store in src/db/)
packages/core/     Pure TypeScript logic: paths, titles, daily notes, folder tree, note service (later: sync)
packages/editor/   CodeMirror 6 live-preview editor, built into one HTML file for the WebView
specs/             Spec Kit documents (spec, plan, tasks)
```

`packages/core` has no React or Expo imports (enforced by ESLint) so everything that can lose data is tested in Node.

## Development

Requires Node 22 and pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm test        # core, editor and SQLite store tests
pnpm lint
pnpm typecheck
pnpm start       # builds the editor, then starts Expo; scan the QR code with the iPhone camera
```

The app runs in **Expo Go** on the iPhone (no Apple Developer account needed). If the phone and computer are on different networks, use `pnpm --filter mobile exec expo start --tunnel`.

To try the editor alone in a desktop browser: `pnpm --filter @leze/editor dev`.

Dev builds and TestFlight use EAS (`apps/mobile/eas.json`).
