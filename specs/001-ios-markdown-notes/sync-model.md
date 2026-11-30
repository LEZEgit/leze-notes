# LEZE Notes v1: sync model (design notes)

Input for `/speckit.plan`. This is the **how**, so it stays out of `spec.md`.
Decisions so far: plain `.md` files in real folders (Q1), R2 first (Q2), keep both on conflict (Q4), no encryption (Q7).

## 1. The big picture

```
 iPhone                                            Cloudflare R2 bucket
 ┌─────────────────────────────┐                   ┌──────────────────────────┐
 │ Editor / UI                 │                   │ Journal/2026/Day one.md  │
 │   │ writes                  │   sync engine     │ Work/Projects/LEZE.md    │
 │   ▼                         │  (pull + push)    │ .leze/  (app-only, opt.) │
 │ Local files (app sandbox) ◄─┼──────────────────►│                          │
 │ Local DB: index, search,    │   HTTPS, S3 API   └────────────▲─────────────┘
 │   sync base state, op queue │                                │ rclone mount / bisync
 └─────────────────────────────┘                     Desktop: Obsidian, VS Code...
```

**Rule 1: the UI only ever talks to local storage.** Sync is a separate background process that reconciles local and remote. This makes "offline-first" a structural property rather than a feature: there is no code path where typing waits on the network.

## 2. What the device remembers: the "base"

Comparing local with remote tells you they *differ*, but not *who changed what*. For that you need a third point: what both looked like at the last successful sync. This is the classic **three-way comparison** (the same idea as `git merge`'s merge base).

Per note, the local DB stores:

| Field | Meaning |
|---|---|
| `path` | e.g. `Journal/2026/Day one.md` |
| `base_etag` | the remote object's ETag at last sync |
| `base_hash` | hash of the content at last sync |
| `local_hash` | hash of the current local content |

The ETag is a fingerprint R2 returns for every object; it changes whenever the object's content changes.

## 3. The decision table (heart of the design)

On each sync: list the bucket (one `ListObjectsV2` call per 1,000 files gives path + ETag for everything), then for each path:

| Local vs base | Remote vs base | Action |
|---|---|---|
| same | same | nothing |
| **changed** | same | **push**: upload, but only if the remote is still `base_etag` (conditional `PUT` with `If-Match`) |
| same | **changed** | **pull**: download and overwrite local |
| **changed** | **changed** | **conflict**: keep remote as the note, save local as `Title (conflict iPhone 2026-11-30 1412).md`, push that copy too |
| new locally | absent | push (with `If-None-Match: *` so we never overwrite a file someone else just created) |
| absent | new remotely | pull |
| **deleted** locally | same | delete remote (after a `HEAD` confirms it is still `base_etag`; R2 has no conditional DELETE) |
| deleted locally | **changed** | **edit wins over delete**: restore it locally from remote |
| same | **deleted** remotely | delete locally (move to local trash) |
| **changed** | deleted remotely | **edit wins over delete**: re-upload |

Why the conditional writes matter: between "list" and "upload", the desktop could write the same file. Without `If-Match`, that write would be silently overwritten (a classic **lost update**, caused by a race between reading and writing). With it, R2 rejects our upload, and we treat the row as a conflict. It's optimistic concurrency control: no locks, just "write only if nothing changed since I looked".

*Verified 2026-11-30 against Cloudflare's docs:* R2 `PutObject` supports `If-Match` and `If-None-Match` (including `*`) and returns `412 PreconditionFailed` when the condition fails. **`DeleteObject` has no conditional form**, so deletes use a check-then-delete (`HEAD`, compare ETag, then `DELETE`) with a tiny race window; see research.md R6. `CopyObject` supports destination conditions through R2-specific `cf-copy-destination-if-*` headers (beta).

**Never use timestamps to decide who wins.** Phone and desktop clocks drift, and "last writer wins" is just a polite name for losing data. ETags and hashes are facts; clocks are opinions.

## 4. Renames, moves and folders

- S3/R2 has **no folders and no rename**. A "folder" is just a shared path prefix, and a rename is a copy plus a delete.
- Because notes have no embedded ID (FR-025), **path = identity**. A rename made on desktop shows up as "old path deleted, new path created". Thanks to the table above, that comes out right (the old note goes to trash, the new one appears), just not elegantly.
- *Nice-to-have:* if a deleted path and a new path have the same content hash in the same sync, treat it as a move (keeps the note open in the UI, avoids flicker).
- Renames made **in the app** become: copy to new path, then delete old path (both conditional).
- **Empty folders** don't exist in S3. To keep an empty folder the user created, write a zero-byte marker, e.g. `Ideas/.keep`. Hide these in the UI.
- Moving a folder with 300 notes is 600 requests, not one. That's fine at personal scale, but it must be resumable (see §5).

**Trade-off we accepted:** embedding an `id:` in YAML front matter would make renames trivial and robust, but it puts app data inside your notes, and duplicating a file in Finder would duplicate the ID. Plain files won.

## 5. Crash safety and interruptions

- Every R2 write is atomic per object: readers see the whole old file or the whole new file, never half.
- There are no multi-object transactions, so the engine keeps an **operation queue** in the local DB ("upload X", "delete Y"). Each operation is safe to repeat (it's *idempotent*, thanks to conditional writes and hashes). If iOS kills the app mid-sync, the next launch simply resumes the queue.
- Local writes: write to a temp file, then atomically rename it over the original. A crash mid-save never leaves a truncated note.
- The base is updated **only after** the remote confirms. Getting this order wrong is the most common sync bug.

## 6. When does sync run? (iOS constraints)

iOS does not let apps run freely in the background, and R2 can't push notifications to the phone without a server.

- On app launch and on returning to the foreground.
- A few seconds after typing stops (debounced push).
- Every ~30 to 60 s while the app is open (polling).
- Pull-to-refresh.
- On backgrounding: request a short background task to flush pending pushes.
- Best effort only: `BGAppRefreshTask` (iOS decides when, often hours later).

**Cost check:** a full list of 2,000 notes is 2 requests. Polling every 30 s for 2 hours a day is about 500 requests/day, well inside R2's free tier (1M Class A operations a month).

## 7. Known limits we're choosing to live with in v1

- Conflicts are resolved by hand (Q4). The UI should make them obvious and easy: a badge, plus a side-by-side view.
- Desktop-side conflicts are rclone's job, not LEZE's. `rclone bisync` has its own conflict handling, and with a mount the desktop is effectively always online.
- Case-only renames (`note.md` to `Note.md`) and Unicode normalization differences between macOS and Linux can create "twin" files. Normalize names to NFC and compare case-insensitively when detecting collisions.

## 8. System design concepts this exercises

Three-way merge base · optimistic concurrency (ETags, conditional writes) · idempotent operations and a durable queue · eventual consistency · tombstones vs path-based deletes · why wall clocks can't order events · offline-first ("local is the source of truth for the UI").

## 9. Attachments (images)

- Stored as ordinary objects, e.g. `Journal/2026/_attachments/20261130-141233-a1b2.jpg`, linked from the note as `![](_attachments/20261130-141233-a1b2.jpg)`.
- **Images are immutable**: created once, never edited. That makes them the easy case for sync: no edit conflicts are possible, only "exists or not". Unique names (timestamp + random suffix) rule out two devices creating the same path.
- Upload order matters: **push the image before the note that references it**, so the desktop never sees a note with a broken link. The op queue enforces this ordering.
- Moving a note in the app moves its images too, so the relative link stays valid. If another tool moves a note without its images, the app shows a placeholder and keeps the link.
- Orphans (images no note references) get cleaned up lazily: after 30 days unreferenced, they move to trash. Never delete immediately, because the referencing note may simply not have synced yet.
- Size: images dominate storage and bandwidth (one screenshot weighs more than hundreds of notes). R2 has free egress, so downloads cost nothing; the phone's storage is the real limit. v1 downloads everything (offline guarantee, FR-063); "download on demand" goes to the parking lot if it becomes a problem.
