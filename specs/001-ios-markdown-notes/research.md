# Research: LEZE Notes v1

Phase 0 output of `/speckit-plan`. Each entry: **Decision**, **Rationale**, **Alternatives considered**. Background: [sync-model.md](sync-model.md), [stack-options.md](stack-options.md).

## R1. Repository layout

- **Decision**: pnpm-workspace monorepo: `apps/mobile` (Expo), `packages/core` (pure TS sync/storage/model), `packages/editor` (CodeMirror bundle). *Chosen by Anish, 2026-11-30.*
- **Rationale**: Keeps data-loss-critical logic free of UI code (constitution V), testable in Node, and reusable by the future desktop app.
- **Alternatives**: Single Expo app (simpler day 1, harder to extract later); separate repos (versioning overhead for one person).

## R2. App framework

- **Decision**: Expo SDK 58 + Expo Router (native stack), TypeScript strict, EAS Build for dev builds and TestFlight. Start in Expo Go; move to a development build once a module outside Expo Go is needed (likely `expo-quick-actions`) or by week 3.
- **Rationale**: No Mac available; live reload on a real iPhone gives the fast loop that polish needs. See stack-options.md.
- **Alternatives**: SwiftUI via cloud macOS CI (20–45 min per UI tweak), Tauri mobile and Flutter (both need Xcode for iOS builds).

## R3. Local storage

- **Decision**: All note text, folders, FTS index, sync base state, op queue and trash in one SQLite database (`expo-sqlite`); images as files in the app document directory, tracked in SQLite. *(Pending Anish's answer on the local-storage card.)*
- **Rationale**: One transaction updates text, search index and sync state together, so a crash can't leave them disagreeing (constitution I). Plain files already exist in R2 for interoperability.
- **Alternatives**: Mirror `.md` files on the phone with SQLite as index (two stores that can drift); exposing files in the iOS Files app (outside edits need file watching and new conflict paths).

## R4. Full-text search

- **Decision**: SQLite FTS5 virtual table over title + body, kept in step by the same transaction as each save; prefix queries for search-as-you-type; `bm25()` ranking with title weighted higher.
- **Rationale**: Verified: `expo-sqlite`'s config plugin option `enableFTS` defaults to `true` and enables FTS3/4/5 on iOS; the module is included in Expo Go. Meets SC-005 (< 200 ms over 2,000 notes) comfortably.
- **Alternatives**: In-memory JS index such as MiniSearch (rebuild cost at launch, memory); `LIKE '%term%'` (slow and no ranking).

## R5. R2 / S3 client

- **Decision**: Hand-written minimal S3 client in `packages/core/storage`: AWS SigV4 signing with `@noble/hashes` (SHA-256, HMAC) on `fetch`; operations `ListObjectsV2` (paginated), `GetObject`, `HeadObject`, `PutObject` (with `If-Match` / `If-None-Match: *`), `DeleteObject`, `CopyObject`. XML list responses parsed with a tiny dependency-free parser.
- **Rationale**: Only six calls are needed; the official AWS SDK v3 is large and leans on Node/browser APIs that need polyfills under Hermes. Writing SigV4 is also a good learning exercise and is fully testable against MinIO.
- **Alternatives**: `@aws-sdk/client-s3` (heavy, polyfills); `aws4fetch` (relies on WebCrypto `SubtleCrypto`, missing in Hermes).

## R6. Concurrency control on R2

- **Decision**: Pushes use conditional `PutObject`: `If-Match: <base_etag>` for updates, `If-None-Match: *` for new files; HTTP 412 means "remote changed", which the engine turns into the conflict path. Deletes use **check-then-delete**: `HeadObject`, compare ETag with base, then `DeleteObject`. Renames in the app: `CopyObject` to the new key with `cf-copy-destination-if-none-match: *`, then check-then-delete the old key.
- **Rationale**: Verified against Cloudflare's R2 docs (2026-11-30): PutObject supports `If-Match`/`If-None-Match` and returns 412 PreconditionFailed; **DeleteObject has no conditional headers**; CopyObject destination conditions exist as an R2-specific beta. The check-then-delete race window is milliseconds, and the phone keeps the deleted version in its trash for 30 days, so the worst case is losing a desktop edit made in that exact window. Accepted and documented.
- **Alternatives**: Last-writer-wins by timestamp (loses data; clocks drift); a lock object in the bucket (complex, stale locks); CRDTs (out of scope, conflicts with plain files).
- **Follow-up**: If the copy destination conditions misbehave (beta), fall back to `PutObject` of the downloaded content with `If-None-Match: *`.

## R7. Sync scheduling on iOS

- **Decision**: Sync runs on launch, on foreground, ~3 s after typing stops, every 30 s while foregrounded, on pull-to-refresh, and as a short background task on backgrounding (`expo-background-task` best effort). No push.
- **Rationale**: iOS restricts background execution; R2 can't push without a server (parking lot). Cost stays well inside R2's free tier.
- **Alternatives**: R2 event notifications → Worker → APNs (needs a server); polling in background (iOS won't allow it reliably).

## R8. Change detection without per-object metadata

- **Decision**: Remote change = ETag differs from `base_etag`. Local change = SHA-256 of current text differs from `base_hash` (cached as a `dirty` flag set on every save). Full bucket listing per sync (1 request per 1,000 keys).
- **Rationale**: ETags are cheap and authoritative; listing 2,000–5,000 keys is 2–5 requests. A change-log object in the bucket would break when desktop tools edit files directly.
- **Alternatives**: Bucket change log written by the app (desktop tools don't update it); `If-Modified-Since` per object (one request per note).

## R9. Editor

- **Decision**: CodeMirror 6 with `@codemirror/lang-markdown` (GFM) and custom live-preview decorations (hide syntax markers outside the cursor line, render headings/emphasis/links/checkboxes/inline images), bundled by Vite into one HTML file loaded by `react-native-webview`. App ↔ editor talk through a typed message bridge ([contracts/editor-bridge.md](contracts/editor-bridge.md)). Week-1 spike validates typing feel, selection handles and keyboard avoidance on the iPhone.
- **Rationale**: The most proven live-preview Markdown editor (Obsidian's approach); testable in a desktop browser by Claude; reusable on desktop.
- **Alternatives**: TenTap/TipTap (rich-text model; round-tripping Markdown is lossy); native `TextInput` with styled spans (no mature live-preview implementation in RN).
- **Risk**: WebView keyboard/selection quirks. Mitigation: keep the editor full-screen, handle keyboard insets via `react-native-keyboard-controller`, test on device in week 1.

## R10. Images

- **Decision**: Pick via `expo-image-picker`; paste via `expo-clipboard` (`getImageAsync`); resize with `expo-image-manipulator` to max 2,500 px long edge, JPEG q≈0.8 for photos and PNG kept for screenshots under 2 MB; name `YYYYMMDD-HHmmss-<6 random>.<ext>`; store in `<note folder>/_attachments/`. The editor shows images through a local file URL supplied by the app.
- **Rationale**: Unique names mean images never conflict; standard relative links work in Obsidian/VS Code/Typora; HEIC converted for cross-platform display (FR-062).
- **Alternatives**: Global `/attachments` folder (relative paths break when notes move); base64 inline (bloats notes, breaks other tools).

## R11. App lock

- **Decision**: `expo-local-authentication` (Face ID with passcode fallback); a privacy cover rendered when `AppState` becomes `inactive`; re-lock after 1 minute in background.
- **Rationale**: Meets FR-042 with Expo modules; Expo Go supports it for testing (Face ID needs a dev build for the usage description string).
- **Alternatives**: Custom PIN (worse UX, more security surface).

## R12. Credentials and setup

- **Decision**: User pastes R2 account ID, bucket name, access key ID and secret (an R2 API token scoped to one bucket with Object Read & Write). Stored in `expo-secure-store` (Keychain, `WHEN_UNLOCKED_THIS_DEVICE_ONLY`). Setup validates by a `ListObjectsV2` with `max-keys=1` and a `PutObject`/`DeleteObject` of `.leze/probe`.
- **Rationale**: FR-040, FR-041; scoped tokens limit the blast radius if the phone is compromised.
- **Alternatives**: Account-wide API keys (too broad).

## R13. Testing strategy

- **Decision**: Vitest for `packages/core` and `packages/editor`; the sync decision table encoded as a data table and every row tested; property-style tests for "no edit is ever lost" across random interleavings of local/remote edits (fast-check); integration tests against MinIO (Docker) in CI; GitHub Actions on Linux. Manual device checklist per user story in quickstart.md.
- **Rationale**: Constitution V; MinIO supports conditional writes like R2; all automated tests run on Linux without a Mac.
- **Alternatives**: Detox/Maestro end-to-end tests on a simulator (needs macOS runners; deferred).
