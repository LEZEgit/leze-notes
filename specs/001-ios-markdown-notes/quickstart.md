# Quickstart & validation: LEZE Notes v1

How to run the project and prove each user story works end to end. Details live in [data-model.md](data-model.md) and [contracts/](contracts/).

## Prerequisites

- iPhone with **Expo Go** installed (weeks 1–2), later the LEZE development build (EAS, needs Apple Developer Program).
- A computer (Windows/Linux/macOS) with Node 22 LTS and pnpm, or Claude's cloud environment with a tunnel.
- Docker (for MinIO integration tests).
- A Cloudflare R2 bucket for testing (separate from your real notes bucket) and an R2 API token scoped to it (Object Read & Write).
- Optional desktop check: Obsidian or VS Code + rclone configured for the test bucket.

## Run

```bash
pnpm install
pnpm --filter core test               # unit tests incl. sync decision table
pnpm --filter core test:integration   # needs Docker: starts MinIO
pnpm --filter editor dev              # editor alone in a desktop browser
pnpm --filter mobile start            # scan the QR code with the iPhone camera (add --tunnel if not on same Wi-Fi)
```

## Validation scenarios (on the iPhone)

| # | Story | Steps | Expected |
|---|---|---|---|
| V1 | US1 Journal offline | Airplane mode → tap **Today** → write → force quit → reopen | Text intact; note at `Journal/2026/2026-11-30.md` after reconnect |
| V2 | US2 Desktop notes | Create `Work/Test.md` with headings, table, checkboxes via Obsidian/rclone → open app | Appears within ~1 min, rendered correctly in the right folder |
| V3 | US3 Folders | Create 3-level tree, collapse a branch, restart app, move a note | Collapse state kept; move visible in bucket |
| V4 | US4 Storage | Fresh install → enter wrong secret, then correct one | Clear error, then sync starts; secret not visible anywhere after entry |
| V5 | Conflict | Edit note offline on phone; edit same note on desktop; reconnect | Original = desktop version; sibling `(conflict iPhone …)` with phone text; badge shown |
| V6 | Delete vs edit | Delete note on desktop while phone edits it offline; reconnect | Note survives with phone edits, re-uploaded |
| V7 | US5 Search | Import ~2,000 sample notes (script in `packages/core/tests/fixtures`) → search a body word | Results as you type, < 200 ms |
| V8 | US6 Images | Paste a screenshot, add a camera photo offline → reconnect → open note in Obsidian | Both images show; photo ≤ 2,500 px |
| V9 | Trash | Delete a note → restore from trash | File removed from bucket, then re-created on restore |
| V10 | App lock | Enable lock → background 2 min → reopen; check app switcher | Face ID prompt; content hidden in switcher |
| V11 | Interrupted sync | Start syncing 200 notes, kill app mid-way, reopen | Sync resumes; no duplicates or partial files |

All of V1–V11 passing on the real bucket, plus 2 weeks of daily use without lost edits, meets SC-001/SC-002.
