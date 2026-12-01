---
description: "Task list for LEZE Notes v1"
---

# Tasks: LEZE Notes v1 (iOS Markdown notes with user-owned sync)

**Input**: Design documents from `/specs/001-ios-markdown-notes/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Included for `packages/core` (sync, storage, model rules) because constitution principle V requires tests for logic that can lose data. UI is validated on the iPhone with the scenarios in [quickstart.md](quickstart.md) (V1–V11).

**Build order** (chosen by Anish, 2026-11-30): local app first, then sync (US1 → US3 → US4 → US2 → US6 → US5). The sync engine's pure logic and tests (Phase 5, marked [P]) can be built in parallel with Phases 3–4 because `packages/core` needs no phone.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1–US6 from spec.md)

## Path Conventions

pnpm monorepo per plan.md: `apps/mobile/` (Expo app), `packages/core/` (pure TS), `packages/editor/` (CodeMirror bundle).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Monorepo, tooling, CI

- [X] T001 Create pnpm workspace at repo root: `package.json` (private, scripts `test`, `lint`, `typecheck`), `pnpm-workspace.yaml` listing `apps/*` and `packages/*`, `.nvmrc` (Node 22), `.gitignore`
- [X] T002 [P] Create shared TypeScript config `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, ES2022) and ESLint + Prettier config in `eslint.config.js` and `.prettierrc`
- [X] T003 [P] Scaffold `packages/core/` with `package.json`, `tsconfig.json`, `src/index.ts`, Vitest config `vitest.config.ts`; add an ESLint rule forbidding imports of `react`, `react-native` and `expo*` in this package (constitution V)
- [X] T004 [P] Scaffold `packages/editor/` with Vite config `vite.config.ts` that builds a single self-contained `dist/editor.html` (inline JS/CSS) and a dev server page `index.html`
- [X] T005 Scaffold Expo SDK 58 app in `apps/mobile/` with Expo Router and TypeScript (`app.json` name "LEZE Notes", bundle id `com.leze.notes`, iOS only, `expo-sqlite` plugin with `enableFTS: true`); add workspace dependencies on `core` and `editor`; configure Metro for the monorepo in `apps/mobile/metro.config.js`
- [X] T006 [P] Add EAS config `apps/mobile/eas.json` with `development`, `preview` and `production` profiles (iOS, internal distribution for development)
- [ ] T007 [P] Add GitHub Actions workflow `.github/workflows/ci.yml` on ubuntu-latest: pnpm install, lint, typecheck, `packages/core` unit tests, `packages/editor` build; plus an integration job with a MinIO service container running `packages/core` integration tests *(partial 2026-12-01: lint, typecheck, unit tests, editor build and iOS bundle check run in CI; MinIO integration job comes with the sync engine)*
- [X] T008 [P] Add a script `packages/editor/scripts/copy-to-app.mjs` that copies `dist/editor.html` to `apps/mobile/assets/editor/editor.html`, run as a `prebuild` step of the app

**Checkpoint**: `pnpm install && pnpm test && pnpm --filter mobile start` works; app opens in Expo Go on the iPhone showing a placeholder screen.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Domain model, local store, navigation shell, editor host. Blocks all user stories.

- [X] T009 [P] Define domain types `Note`, `Folder`, `Attachment`, `SyncBase`, `Op`, `Settings` in `packages/core/src/model/types.ts` mirroring data-model.md (Note.*, Folder.*, Attachment.*, SyncBase.*, Op.*, Settings.*)
- [X] T010 [P] Implement path rules in `packages/core/src/model/paths.ts`: NFC normalization, segment validation per data-model.md `Folder.name`, `parentPath()`, `joinPath()`, case-insensitive collision key
- [X] T011 [P] Unit tests for path rules in `packages/core/tests/unit/paths.test.ts` (unsafe characters, trailing dots, NFC vs NFD, case collisions)
- [X] T012 [P] Implement title derivation in `packages/core/src/markdown/title.ts` per data-model.md `Note.title` validation rules (strip Markdown markers, replace unsafe chars, max 120, `Untitled YYYY-MM-DD HHmm` fallback) and collision suffixing (` 2`, ` 3`, case-insensitive)
- [X] T013 [P] Unit tests for title derivation in `packages/core/tests/unit/title.test.ts`
- [X] T014 Define the `LocalStore` interface (transactions, CRUD for notes/folders/attachments, sync base, op queue, settings) in `packages/core/src/local/LocalStore.ts`
- [X] T015 Create SQLite schema and migration runner in `apps/mobile/src/db/schema.ts` and `apps/mobile/src/db/migrate.ts`: tables `folder`, `note` (incl. `dirty`), `attachment`, `note_attachment`, `sync_base`, `op`, `settings`, `storage_target`, and FTS5 table `note_fts(title, body)` per data-model.md (Folder.path, Note.path UNIQUE, Note.folder_path FK, Attachment.path, SyncBase.path, Op.id)
- [X] T016 Implement `SqliteLocalStore` in `apps/mobile/src/db/SqliteLocalStore.ts` implementing `LocalStore`; every note save updates `note`, `note_fts` and `dirty` in one transaction (constitution I)
- [X] T017 [P] Create theme and typography tokens (light/dark, Dynamic Type scaling, spacing, SF-style font stack) in `apps/mobile/src/ui/theme.ts` and a `useTheme()` hook
- [X] T018 Create root layout `apps/mobile/app/_layout.tsx`: native stack, DB open + migrate on start, theme provider, placeholder hooks for lock gate and sync lifecycle
- [X] T019 [P] Implement CodeMirror 6 editor base in `packages/editor/src/editor.ts`: Markdown (GFM) language, history, soft wrap, light/dark theme matching `theme.ts`, font scale from bridge
- [X] T020 [P] Implement the editor side of the bridge in `packages/editor/src/bridge.ts` per contracts/editor-bridge.md (`load`, `setTheme`, `focus`/`blur`, `format`; emits `ready`, `changed` debounced 300 ms with `seq`, `flush` on blur/visibilitychange, `selection`)
- [X] T021 Implement `<MarkdownEditor/>` host in `apps/mobile/src/editor/MarkdownEditor.tsx`: loads `assets/editor/editor.html` in `react-native-webview`, typed message bridge, ignores `changed` for other `noteId` or lower `seq`, keyboard insets via `react-native-keyboard-controller` *(done 2026-12-01 with React Native `Keyboard` events instead of react-native-keyboard-controller, so the app also runs in Expo Go)*
- [ ] T022 **Spike (time-box 2 days)**: run the editor on the iPhone; check typing latency, selection handles, keyboard avoidance, scroll; record findings and any decision change in `specs/001-ios-markdown-notes/research.md` (R9)

**Checkpoint**: The app opens a hard-coded note in the editor on the iPhone; edits survive an app restart.

---

## Phase 3: User Story 1 - Journal on the phone, offline or online (Priority: P1) 🎯 MVP

**Goal**: Fast, safe writing on the phone, including a one-tap daily journal note. Local only.

**Independent Test**: quickstart.md V1 (airplane mode: Today → write → force quit → reopen; text intact).

- [X] T023 [P] [US1] Implement daily-note path logic in `packages/core/src/model/daily.ts`: `dailyNotePath(journalFolder, date, timeZone)` → `<journal>/YYYY/YYYY-MM-DD.md`, `isDailyPath()` for data-model.md `Note.is_daily`; uses Settings.journal_folder
- [X] T024 [P] [US1] Unit tests for daily-note logic in `packages/core/tests/unit/daily.test.ts` (time zones, year boundary, custom journal folder)
- [X] T025 [US1] Implement note service in `apps/mobile/src/state/notes.ts`: `createNote(folder)`, `saveNote(id, text)` (first save names the file via `title.ts`; later saves never rename, FR-005), `openOrCreateToday()`; sets data-model.md `Note.created_at`, `Note.modified_at`, `Note.dirty` *(done 2026-12-01: logic lives in `packages/core/src/notes/NoteService.ts` so it is unit-tested in Node; the title follows the first line until Enter is pressed, then is fixed)*
- [X] T026 [US1] Build editor screen `apps/mobile/app/note/[id].tsx`: full-screen `MarkdownEditor`, large title from file name, save on `changed`/`flush`, flush on `AppState` background (FR-003)
- [X] T027 [P] [US1] Add live-preview decorations in `packages/editor/src/livePreview.ts`: hide Markdown markers outside the cursor line, style headings, bold/italic, strikethrough, inline code, links, blockquotes; render task-list checkboxes as tappable toggles (FR-002)
- [X] T028 [P] [US1] Add keyboard accessory toolbar in `apps/mobile/src/editor/FormatToolbar.tsx` (bold, italic, heading, checklist, list, link, code) sending `format` messages
- [ ] T029 [US1] Add **Today** button to the home screen `apps/mobile/app/index.tsx` and a Home Screen quick action via `expo-quick-actions` in `apps/mobile/src/platform/quickActions.ts` (FR-014) *(partial 2026-12-01: Today button done; Home Screen quick action deferred until a dev build, since expo-quick-actions is not in Expo Go)*
- [X] T030 [US1] Add journal folder setting screen `apps/mobile/app/settings/journal.tsx` (Settings.journal_folder)
- [ ] T031 [US1] Measure cold start → typing and save latency on device; record results in `specs/001-ios-markdown-notes/quickstart.md` (SC-004 target < 1 s)

**Checkpoint**: V1 passes on the iPhone. The app is usable as an offline journal.

---

## Phase 4: User Story 3 - Organize with nested folders in a collapsible tree (Priority: P1)

**Goal**: Full-screen folder tree home, drill-down note lists, move, rename, delete with phone trash.

**Independent Test**: quickstart.md V3 and V9 (local part: delete → restore).

- [X] T032 [P] [US3] Implement folder tree builder in `packages/core/src/model/tree.ts`: build nested tree from folder paths, counts per folder, stable sort; marks empty folders needing a marker (data-model.md `Folder.has_marker`)
- [X] T033 [P] [US3] Unit tests for tree builder in `packages/core/tests/unit/tree.test.ts`
- [X] T034 [US3] Implement folder and move operations in `apps/mobile/src/state/folders.ts`: create (validated per data-model.md `Folder.name`), rename, move note, move folder (rewrites `Note.path`/`Note.folder_path` for all descendants in one transaction; records old→new paths for sync), persist `Folder.collapsed`
- [ ] T035 [US3] Build home screen folder tree in `apps/mobile/app/index.tsx`: expandable/collapsible rows with chevrons, indentation, note counts, swipe actions (rename, delete), "New folder" (FR-010, FR-011) *(partial 2026-12-01: tree, chevrons, counts, new folder done; folder actions are on long-press menus, swipe actions pending in T039)*
- [ ] T036 [US3] Build note list screen `apps/mobile/app/folder/[...path].tsx`: subfolders then notes, sort by modified/created/title (FR-012), pinned first (FR-013, data-model.md `Note.pinned`), swipe to pin/delete, preview snippet, new-note button *(partial 2026-12-01: list, sort, pin, snippets, new note done; note actions on long-press menu, swipe pending in T039)*
- [X] T037 [US3] Implement move/rename UI: folder picker sheet `apps/mobile/src/ui/FolderPicker.tsx`, rename dialog for notes and folders
- [X] T038 [US3] Implement trash in `apps/mobile/src/state/trash.ts` and screen `apps/mobile/app/trash.tsx`: delete sets data-model.md `Note.deleted_at`; restore; purge after 30 days on launch (FR-004)
- [ ] T039 [US3] Visual polish pass on tree and list (spacing, haptics on expand/collapse and swipe, large titles, empty states) verified on device against FR-050/FR-051

**Checkpoint**: V3 passes locally. US1 + US3 = a complete offline notes app.

---

## Phase 5: User Story 4 - Connect my own storage (Priority: P1)

**Goal**: R2 credentials, S3 client, sync engine (push/pull/conflicts/deletes), sync status.

**Independent Test**: quickstart.md V4, plus core unit and integration tests green.

### Tests for User Story 4 (constitution V) ⚠️ write first, ensure they fail

- [X] T040 [P] [US4] Encode the decision table from sync-model.md §3 as data and test every row in `packages/core/tests/unit/decide.test.ts`
- [X] T041 [P] [US4] Property test "no edit is ever lost" with fast-check over random interleavings of local edits, remote edits, deletes and interrupted runs, using an in-memory `StorageAdapter` and `LocalStore`, in `packages/core/tests/unit/noLostEdits.test.ts` (contracts/sync-engine.md invariants)
- [X] T042 [P] [US4] SigV4 signing test vectors (AWS published examples) in `packages/core/tests/unit/sigv4.test.ts`
- [ ] T043 [P] [US4] Integration tests for `S3StorageAdapter` against MinIO in `packages/core/tests/integration/s3Adapter.test.ts`: list pagination, put with `ifMatch`/`ifAbsent` → `PreconditionFailed`, check-then-delete, copy with fallback *(2026-12-01: same behaviours covered by unit tests with a fake fetch in `tests/unit/s3Adapter.test.ts`; MinIO run still to do)*
- [ ] T044 [P] [US4] Integration tests for the engine against MinIO in `packages/core/tests/integration/engine.test.ts`: push, pull, conflict copy naming, edit beats delete, resume after interruption

### Implementation for User Story 4

- [X] T045 [P] [US4] Implement in-memory `StorageAdapter` and `LocalStore` fakes in `packages/core/src/testing/` for tests *(done 2026-12-01: `MemoryLocalStore` and `MemoryStorageAdapter`)*
- [X] T046 [P] [US4] Implement `decide(local, base, remote)` pure function in `packages/core/src/sync/decide.ts` (uses data-model.md `SyncBase.base_etag`, `SyncBase.base_hash`, `Note.dirty`; never timestamps)
- [X] T047 [P] [US4] Implement SigV4 signer with `@noble/hashes` in `packages/core/src/storage/sigv4.ts`
- [X] T048 [US4] Implement `S3StorageAdapter` per contracts/storage-adapter.md in `packages/core/src/storage/S3StorageAdapter.ts` (R2 endpoint, region `auto`, path-style; `If-Match`/`If-None-Match: *`; 412 → `PreconditionFailed`; HEAD-then-DELETE; `cf-copy-destination-if-none-match` with get+put fallback; error classes `AuthError`/`TransientError`; minimal ListObjectsV2 XML parser)
- [ ] T049 [US4] Implement planner and op queue in `packages/core/src/sync/planner.ts` and `packages/core/src/sync/queue.ts`: ordering (attachments before notes, copies before deletes), data-model.md `Op.precondition`, `Op.depends_on`, `Op.attempts`, `Op.last_error`, retry with backoff *(2026-12-01: deferred. The engine executes straight from the plan; because every step is conditional and idempotent, an interrupted run re-plans and converges (checked by T041). The persistent queue is needed once multi-object steps like image moves arrive in US6)*
- [X] T050 [US4] Implement `SyncEngine` per contracts/sync-engine.md in `packages/core/src/sync/engine.ts`: list → plan → enqueue → execute; base advanced only after confirmation in the same transaction that clears `dirty`; re-plan on `PreconditionFailed`; conflict copy `<title> (conflict iPhone YYYY-MM-DD HHmm).md` with data-model.md `Note.conflict_of`; coalesced concurrent calls; status events *(done 2026-12-01 in core with unit tests; app wiring is T051–T054)*
- [X] T051 [US4] Implement credentials storage in `apps/mobile/src/platform/credentials.ts` with `expo-secure-store` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`) for data-model.md `StorageTarget.access_key_id`, `StorageTarget.secret_access_key`; non-secret fields in SQLite (FR-040) *(done 2026-12-01)*
- [X] T052 [US4] Build storage setup screen `apps/mobile/app/settings/storage.tsx`: account ID, bucket, access key, secret; validate with `probe()` (list + put/delete `.leze/probe`); clear error messages for wrong secret, missing bucket, no permission (US4 scenario 1) *(done 2026-12-01; also accepts the pasted S3 API URL; switching buckets clears sync records so nothing is mistaken for a remote delete)*
- [X] T053 [US4] Wire sync triggers in `apps/mobile/src/state/sync.ts`: launch, foreground, 3 s after last edit, 30 s polling while foreground, pull-to-refresh, background flush via `expo-background-task` (research R7) *(done 2026-12-01 in `src/state/sync.tsx`, except the background task: Expo Go can't run one, so the app syncs when it goes to the background instead; revisit with the dev build)*
- [X] T054 [US4] Add sync status indicator component `apps/mobile/src/ui/SyncStatus.tsx` (synced / pending / offline / error with reason and retry) on home and note list screens (FR-026) *(done 2026-12-01)*

**Checkpoint**: V4 passes; notes written on the phone appear as `.md` files in the R2 test bucket.

---

## Phase 6: User Story 2 - Read and edit notes written on the desktop (Priority: P1)

**Goal**: Notes created by Obsidian/VS Code via rclone appear, render well, and conflicts are visible and resolvable.

**Independent Test**: quickstart.md V2, V5, V6, V11.

- [ ] T055 [US2] Handle remote-only files in the engine's pull path in `packages/core/src/sync/engine.ts`: create folders for new prefixes, ignore non-note non-image files and dot-files except `.keep` (contracts/bucket-layout.md rules 6–7), tolerate BOM/CRLF, preserve bytes of front matter *(partly done 2026-12-01: folders from new prefixes, dot-files and non-notes ignored, `.keep` handled, BOM/CRLF tolerated)*
- [ ] T056 [P] [US2] Add rename detection heuristic in `packages/core/src/sync/moves.ts` (deleted path + new path with same content hash in one run → move, so an open note follows) with tests in `packages/core/tests/unit/moves.test.ts`
- [ ] T057 [P] [US2] Render GFM tables, fenced code with syntax highlighting, and relative `.md` links in `packages/editor/src/livePreview.ts`; `openLink` messages open linked notes (US2 scenario 2)
- [ ] T058 [US2] Build conflicts UI: badge on notes with a conflict copy, `apps/mobile/app/conflicts.tsx` list, side-by-side compare sheet with "keep this", "keep other", "edit" actions (FR-029)
- [X] T059 [US2] Update notes list and open editor when a sync changes the currently open note: reload text if not dirty; if dirty, the engine's conflict path applies (never overwrite unsaved text) in `apps/mobile/app/note/[id].tsx` *(done 2026-12-01 for the open editor: pending text is flushed first, and the editor's `replace` message is ignored while edits are unsent)*
- [ ] T060 [US2] Document rclone setup for desktop (mount and bisync examples for R2) in `docs/desktop-with-rclone.md`

**Checkpoint**: V2, V5, V6, V11 pass with Obsidian on desktop. LEZE can replace Joplin for text notes.

---

## Phase 7: User Story 6 - Add screenshots and photos to a note (Priority: P1)

**Goal**: Paste/pick/capture images, stored in `_attachments/`, synced, shown offline, working on desktop.

**Independent Test**: quickstart.md V8.

- [X] T061 [P] [US6] Implement image link parsing and rewriting in `packages/core/src/markdown/images.ts`: extract relative image paths from a body; rewrite links when a note moves (FR-064); unique name generator for data-model.md `Attachment.path` *(done 2026-12-01: images never move on the phone; when a note changes folder its links are rewritten to keep pointing at the same file)*
- [X] T062 [P] [US6] Unit tests for image link parsing/rewriting in `packages/core/tests/unit/images.test.ts` *(done 2026-12-01)*
- [X] T063 [US6] Implement attachment service in `apps/mobile/src/state/attachments.ts`: import from picker/camera/clipboard, resize/convert with `expo-image-manipulator` (max 2,500 px, JPEG for photos, PNG for screenshots, FR-062), write to app documents, record data-model.md `Attachment.local_uri`, `Attachment.bytes`; maintain `note_attachment` on save and `Attachment.last_referenced_at` *(done 2026-12-01; `note_attachment` maintained on save; `last_referenced_at` set on insert only)*
- [X] T064 [US6] Add image buttons (Photos, Camera) to `FormatToolbar.tsx` and paste handling via `pasteImage` + `expo-clipboard` `getImageAsync` (US6 scenarios 1–2) *(done 2026-12-01)*
- [X] T065 [P] [US6] Render inline images in `packages/editor/src/livePreview.ts` using local file URLs resolved from `baseDir`; placeholder for missing images *(done 2026-12-01; the WebView reads a local copy of the bucket under Documents/bucket)*
- [X] T066 [US6] Extend sync for attachments in `packages/core/src/sync/engine.ts`: binary put/get, images pushed before notes that reference them (`Op.depends_on`), download all images for offline (FR-063); move images with notes on in-app moves *(done 2026-12-01 without the op queue: images are immutable, so upload-if-absent runs before notes in each pass; every image is downloaded; the phone never deletes images from the bucket. Moving images with notes is replaced by link rewriting, see T061)*
- [ ] T067 [US6] Orphan cleanup in `apps/mobile/src/state/attachments.ts`: unreferenced > 30 days → trash (data-model.md `Attachment.deleted_at`)

**Checkpoint**: V8 passes; images show in Obsidian on desktop.

---

## Phase 8: User Story 5 - Find any note quickly (Priority: P2)

**Goal**: Offline full-text search, results as you type.

**Independent Test**: quickstart.md V7 (2,000 notes, < 200 ms).

- [ ] T068 [P] [US5] Add fixture generator for 2,000 realistic notes in `packages/core/tests/fixtures/generateNotes.ts` (also usable to seed the app in development builds)
- [X] T069 [US5] Implement search query in `apps/mobile/src/db/search.ts`: FTS5 prefix query, `bm25()` with title weighted higher, snippets with highlights, excludes trashed notes
- [ ] T070 [US5] Build search screen `apps/mobile/app/search.tsx` with a native search bar on the home screen, debounced as-you-type results, recent searches *(partial 2026-12-01: search screen with as-you-type results and highlights; recent searches pending)*
- [ ] T071 [US5] Measure search latency with the fixture set on device; record in quickstart.md (SC-005)

**Checkpoint**: V7 passes.

---

## Phase 9: Polish & Cross-Cutting Concerns

- [ ] T072 Implement optional app lock in `apps/mobile/src/platform/appLock.ts` and lock gate in `apps/mobile/app/_layout.tsx`: `expo-local-authentication` with passcode fallback, privacy cover on `inactive`, re-lock after 1 minute in background, toggle in `apps/mobile/app/settings/index.tsx` (FR-042, Settings.app_lock_enabled)
- [ ] T073 [P] Onboarding flow `apps/mobile/app/onboarding.tsx`: welcome, connect R2 (or skip and use offline), choose journal folder
- [ ] T074 [P] Accessibility pass: VoiceOver labels, Dynamic Type up to XXXL in tree/list/editor, contrast in dark mode (FR-050)
- [ ] T075 [P] App icon, splash screen and app name assets in `apps/mobile/assets/`
- [ ] T076 Verify no network calls other than the configured bucket (FR-041) by reviewing all `fetch` call sites; document in `docs/privacy.md`
- [ ] T077 Performance pass: large note (1 MB) editing, 5,000-note tree scroll at 60 fps, cold start; fix regressions
- [ ] T078 Build a TestFlight `preview` build with EAS and install it on the iPhone
- [ ] T079 Run all quickstart.md validation scenarios V1–V11 against the real bucket and record results in `specs/001-ios-markdown-notes/quickstart.md`
- [ ] T080 Update `README.md` with setup, development and architecture overview

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)** → **Foundational (Phase 2)** → user story phases.
- **US1 (Phase 3)** depends on Phase 2 only. **MVP.**
- **US3 (Phase 4)** depends on Phase 2; uses US1's note service for the note list.
- **US4 (Phase 5)**: core tasks T040–T050 depend only on Phase 1 + T009–T014 and can run **in parallel with Phases 3–4**. App wiring T051–T054 needs US1 and US3 in place.
- **US2 (Phase 6)** depends on US4.
- **US6 (Phase 7)**: local image insert (T061–T065) can start after US1; T066 depends on US4.
- **US5 (Phase 8)** depends on Phase 2 (FTS table) only; scheduled late because it's P2.
- **Polish (Phase 9)** after the stories you want in v1.

### Within Each User Story

- Core tests before core implementation (US4).
- Pure `packages/core` logic before app wiring.
- Data/state before screens; screens before polish.

### Parallel Opportunities

- Phase 1: T002, T003, T004, T006, T007, T008 in parallel after T001.
- Phase 2: T009–T013, T017, T019, T020 in parallel.
- Phase 5 core (T040–T047) alongside Phases 3–4 UI work.
- Within stories: all `packages/core` tasks marked [P] and `packages/editor` tasks marked [P].

## Parallel Example: User Story 4

```bash
# Tests first, all in parallel:
Task: "T040 decision table tests in packages/core/tests/unit/decide.test.ts"
Task: "T041 no-lost-edits property test in packages/core/tests/unit/noLostEdits.test.ts"
Task: "T042 SigV4 vectors in packages/core/tests/unit/sigv4.test.ts"
Task: "T043 S3 adapter integration tests in packages/core/tests/integration/s3Adapter.test.ts"

# Then independent implementation in parallel:
Task: "T046 decide() in packages/core/src/sync/decide.ts"
Task: "T047 SigV4 signer in packages/core/src/storage/sigv4.ts"
```

## Implementation Strategy

### MVP First (User Story 1)

1. Phase 1 + Phase 2 (incl. the editor spike T022).
2. Phase 3 (US1). **Stop and validate V1 on the iPhone.** You have an offline journal.

### Incremental Delivery (mapped to the six weeks)

| Week | Phases | Result |
|---|---|---|
| 1 | Setup, Foundational, editor spike; start US4 core tests | Editor on phone |
| 2 | US1, US3; US4 core logic in parallel | Offline notes app (MVP) |
| 3 | US4 app wiring; Apple Developer account + dev build | Phone ↔ R2 sync |
| 4 | US2, US6 | Replaces Joplin; start daily use (SC-001) |
| 5 | US5, app lock, onboarding; Google Drive only if ahead | Feature complete |
| 6 | Polish, TestFlight, V1–V11 | v1 done |
