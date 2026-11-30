# Implementation Plan: LEZE Notes v1 (iOS Markdown notes with user-owned sync)

**Branch**: `001-ios-markdown-notes` | **Date**: 2026-11-30 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-ios-markdown-notes/spec.md`

## Summary

An iPhone-first, offline-first Markdown notes app that stores notes as plain `.md` files in real folders in the user's Cloudflare R2 bucket. The app is built with Expo (React Native, TypeScript) because there is no Mac; builds and signing happen on EAS. The UI only talks to a local SQLite database; a separate sync engine reconciles it with R2 using a three-way comparison (local vs base vs remote) and conditional writes (ETags), keeping both versions on conflict. The live-preview editor is CodeMirror 6 running in a WebView. Sync logic and the editor live in shared TypeScript packages so a future desktop app can reuse them.

## Technical Context

**Language/Version**: TypeScript 5.x (strict), React Native via Expo SDK 58 (latest stable on 2026-11-30), Hermes JS engine

**Primary Dependencies**: Expo Router, expo-sqlite, expo-file-system, expo-secure-store, expo-local-authentication, expo-image-picker, expo-clipboard, expo-image-manipulator, expo-quick-actions (Home Screen "Today" shortcut), react-native-webview, CodeMirror 6 (+ live-preview decorations), @noble/hashes (SHA-256/HMAC for SigV4 and content hashes), Zustand (UI state)

**Storage**: On device: SQLite (note text, folder tree, FTS5 index, sync base state, op queue, trash) + image files in the app's document directory. Remote: Cloudflare R2 (S3 API), plain files ([contracts/bucket-layout.md](contracts/bucket-layout.md)).

**Testing**: Vitest for `packages/core` (pure TS, table-driven sync tests) and `packages/editor` (Markdown helpers); integration tests of the S3 client and sync engine against MinIO in Docker and an optional scratch R2 bucket; Jest + React Native Testing Library for app logic; manual UI validation on a real iPhone via Expo Go / dev build ([quickstart.md](quickstart.md)); editor visual checks in a desktop browser (Playwright).

**Target Platform**: iOS 17+ on iPhone (portrait first). Dev builds and TestFlight via EAS Build. No Mac.

**Project Type**: Mobile app (monorepo: one app + shared packages)

**Performance Goals**: Cold start to typing in a new note < 1 s (SC-004); local save within 1 s of last keystroke (debounced 300 ms); search over 2,000 notes < 200 ms (SC-005); 60 fps scrolling in the tree and note list; editor input latency imperceptible on a 1 MB note.

**Constraints**: Offline-capable for every read/write path; no LEZE server; no telemetry; credentials only in Keychain; every native module must build on EAS; R2 free tier (sync polling ≤ ~1 request/30 s while foreground).

**Scale/Scope**: 1 user, 1 phone; up to ~5,000 notes and ~2 GB of images; ~10 screens (tree, note list, editor, search, trash, conflicts, settings, storage setup, lock screen, onboarding).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | How this plan complies | Status |
|---|---|---|
| I. Never lose a word | Every edit is written to SQLite in one transaction (text + FTS + "dirty" flag). Sync base updated only after R2 confirms. Conditional PUT/DELETE prevents lost updates; conflicts produce a sibling copy; edit beats delete. Deletes go to a 30-day phone trash. | ✅ |
| II. Offline-first | UI reads/writes SQLite only; sync engine runs separately, triggered by app lifecycle, debounce, polling and pull-to-refresh. | ✅ |
| III. User owns data, open formats | Bucket holds plain UTF-8 `.md` and image files with relative links; no metadata injected into notes; no server; credentials in Keychain via expo-secure-store. | ✅ |
| IV. Polish is a feature | Native stack navigation (Expo Router native-stack), SF Symbols, haptics, Dynamic Type, Dark Mode; real-iPhone validation each week; editor typography tuned in CodeMirror theme. | ✅ |
| V. Test the logic that can lose data | `packages/core` is pure TS with no React/Expo imports; decision table covered by table-driven tests; integration tests against MinIO. | ✅ |
| VI. Small and simple | One app + two packages; no server, no CRDTs, no state-sync framework; Drive deferred behind the `StorageAdapter` interface. | ✅ |
| Tech constraint: no Mac / EAS | Only Expo SDK modules + react-native-webview (all EAS-buildable, most usable in Expo Go). | ✅ |

**Post-design re-check (after Phase 1)**: ✅ No violations. The data model keeps all user-visible state in one SQLite DB (I, II); contracts keep core free of UI dependencies (V); bucket layout adds only optional `.keep` markers and `_attachments/` folders, both plain files (III).

## Project Structure

### Documentation (this feature)

```text
specs/001-ios-markdown-notes/
├── spec.md              # Feature spec (clarified)
├── sync-model.md        # Design notes: sync algorithm (input to research)
├── stack-options.md     # Design notes: stack decision (input to research)
├── plan.md              # This file
├── research.md          # Phase 0: decisions, rationale, alternatives
├── data-model.md        # Phase 1: SQLite schema, entities, state transitions
├── quickstart.md        # Phase 1: how to run and validate end to end
├── contracts/
│   ├── bucket-layout.md      # On-bucket file format (the contract with desktop tools)
│   ├── storage-adapter.md    # Interface every storage backend implements (R2 now, Drive later)
│   ├── sync-engine.md        # Sync engine API, decision table, op queue semantics
│   └── editor-bridge.md      # Messages between the app and the CodeMirror WebView
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

```text
apps/
└── mobile/                      # Expo app (Expo Router)
    ├── app/                     # Screens (file-based routes)
    │   ├── _layout.tsx          # Root stack, lock gate, sync lifecycle hooks
    │   ├── index.tsx            # Home: folder tree + "Today"
    │   ├── folder/[...path].tsx # Note list for a folder
    │   ├── note/[id].tsx        # Editor screen
    │   ├── search.tsx
    │   ├── trash.tsx
    │   ├── conflicts.tsx
    │   └── settings/            # Storage setup, journal folder, app lock
    ├── src/
    │   ├── db/                  # expo-sqlite adapter implementing core's LocalStore
    │   ├── platform/            # Keychain, Face ID, image picker, clipboard, quick actions
    │   ├── editor/              # <MarkdownEditor/> WebView host + bridge
    │   ├── state/               # Zustand stores (UI only)
    │   └── ui/                  # Shared components, theme, typography
    ├── assets/editor/           # Built CodeMirror bundle (from packages/editor)
    └── tests/
packages/
├── core/                        # Pure TypeScript, no React/Expo imports
│   ├── src/
│   │   ├── model/               # Note, Folder, Attachment types; path & filename rules
│   │   ├── sync/                # Decision table, planner, op queue, engine
│   │   ├── storage/             # StorageAdapter interface + R2/S3 adapter (SigV4 on fetch)
│   │   ├── local/               # LocalStore interface (implemented by apps/mobile/src/db)
│   │   └── markdown/            # Title-from-first-line, image link parsing/rewriting
│   └── tests/
│       ├── unit/                # Table-driven sync decision tests, filename rules
│       └── integration/         # S3 client + engine against MinIO / scratch R2
└── editor/                      # CodeMirror 6 live-preview bundle (built to one HTML file)
    ├── src/
    └── tests/                   # Browser tests (Playwright)
```

**Structure Decision**: pnpm-workspace monorepo with one app (`apps/mobile`) and two packages. `packages/core` holds every piece of logic that can lose data and has no UI or Expo dependencies, so it is testable in Node and reusable by a future desktop app. `packages/editor` builds CodeMirror into a single self-contained HTML file that the app loads into a WebView (and a desktop app could load directly). Chosen by Anish on 2026-11-30 over a single Expo app and separate repos (see research.md R1).

## Complexity Tracking

No constitution violations to justify.
