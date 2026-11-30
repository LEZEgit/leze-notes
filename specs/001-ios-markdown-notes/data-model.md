# Data Model: LEZE Notes v1

Phase 1 output. Local storage is one SQLite database (research R3). Remote storage is plain files ([contracts/bucket-layout.md](contracts/bucket-layout.md)). Paths are always bucket-relative, `/`-separated, NFC-normalized, without a leading slash.

## Entities

### Folder
| Field | Type | Rules |
|---|---|---|
| `path` | TEXT PK | e.g. `Journal/2026`. Root is `""` (implicit, not stored). |
| `parent_path` | TEXT | Derived: path minus last segment. |
| `name` | TEXT | Last segment; 1–255 bytes; no `/`, `\`, `:`, control chars, leading/trailing spaces or trailing dots. |
| `collapsed` | INTEGER (bool) | UI state for the tree (FR-011). Local only. |
| `has_marker` | INTEGER (bool) | Whether `<path>/.keep` exists or must be created (empty folder). |

Folders are implied by note paths; a row exists for every prefix of every note path, plus folders the user created empty.

### Note
| Field | Type | Rules |
|---|---|---|
| `id` | INTEGER PK | Local row id, never leaves the device. |
| `path` | TEXT UNIQUE | `<folder>/<title>.md`. Identity in the bucket. |
| `folder_path` | TEXT FK → Folder | |
| `title` | TEXT | File name without `.md` (FR-005). |
| `body` | TEXT | Full Markdown, UTF-8. |
| `created_at` / `modified_at` | INTEGER (ms) | Local display/sort only; never used to resolve conflicts. |
| `pinned` | INTEGER (bool) | Local only (FR-013). |
| `is_daily` | INTEGER (bool) | Derived: path matches `<journal folder>/YYYY/YYYY-MM-DD.md`. |
| `conflict_of` | TEXT NULL | For a conflict copy: the path of the original note. |
| `deleted_at` | INTEGER NULL | Set when moved to trash (see state machine). |

**Validation**: title derived from the first line on first save only (strip leading `#`, `>`, list markers, emphasis; collapse whitespace; replace unsafe chars with `-`; max 120 chars; empty → `Untitled YYYY-MM-DD HHmm`). Same-folder collision → append ` 2`, ` 3`… Case-insensitive collision check (iOS and Windows file systems).

### Attachment
| Field | Type | Rules |
|---|---|---|
| `path` | TEXT PK | `<folder>/_attachments/YYYYMMDD-HHmmss-xxxxxx.<jpg|png|gif|webp>` |
| `local_uri` | TEXT | File in the app document directory; NULL until downloaded. |
| `bytes` | INTEGER | |
| `last_referenced_at` | INTEGER NULL | Updated when any note body links it; NULL → orphan. |
| `deleted_at` | INTEGER NULL | Orphan > 30 days → trash. |

Relationship: Note ↔ Attachment is many-to-many, derived by parsing `![...](relative/path)` in note bodies (table `note_attachment(note_id, attachment_path)`, rebuilt on save).

### SyncBase (per remote object)
| Field | Type | Meaning |
|---|---|---|
| `path` | TEXT PK | Note, attachment or folder marker path. |
| `kind` | TEXT | `note` · `attachment` · `marker` |
| `base_etag` | TEXT | Remote ETag at last successful sync. |
| `base_hash` | TEXT | SHA-256 of content at last successful sync. |
| `synced_at` | INTEGER | |

Notes also carry a `dirty` flag (set on every local save, cleared when a push is confirmed) so "local changed" doesn't require hashing every note on each sync.

### Op (sync queue)
| Field | Type | Meaning |
|---|---|---|
| `id` | INTEGER PK | FIFO order. |
| `type` | TEXT | `put` · `delete` · `copy` · `get` |
| `path` / `dest_path` | TEXT | |
| `precondition` | TEXT | `if-match:<etag>` · `if-none-match:*` · `check-etag:<etag>` (delete) |
| `depends_on` | INTEGER NULL | e.g. note `put` depends on its attachments' `put` (images first). |
| `attempts` / `last_error` | INTEGER / TEXT | Retry with backoff; surfaced in sync status. |

All ops are idempotent (research R6, sync-model §5).

### StorageTarget
| Field | Where | Notes |
|---|---|---|
| `kind` | SQLite | `r2` (v1), `gdrive` (later) |
| `endpoint`, `bucket`, `account_id` | SQLite | Not secret. |
| `access_key_id`, `secret_access_key` | **Keychain only** | FR-040. |

### Settings
`journal_folder` (default `Journal`), `app_lock_enabled`, `sort_order`, `last_sync_at`, `last_sync_error`.

## State transitions

### Note lifecycle
```
            create (first save names file)
   (none) ───────────────────────────────► ACTIVE ◄──────────────┐
                                            │  ▲                 │ restore (re-creates
                      edit (dirty=1) ───────┘  │ push confirmed  │  file in bucket)
                                            │  (dirty=0)         │
                user deletes / remote gone  ▼                    │
                                          TRASHED ───────────────┘
                                            │ 30 days
                                            ▼
                                          PURGED (row and local data removed)
```
A remote delete of a note with local unsynced edits does **not** trash it: edit wins, it is re-uploaded (sync-model §3).

### Conflict
```
both sides changed ──► original keeps REMOTE content
                       + new ACTIVE note "<Title> (conflict iPhone YYYY-MM-DD HHmm).md"
                         with conflict_of = original path, pushed with If-None-Match:*
user resolves ───────► user edits/merges, then deletes the copy (normal delete)
```

### Sync status (UI, FR-026)
`synced` (queue empty, last sync OK) · `pending` (ops queued or running) · `offline` (no network; queue retained) · `error` (auth/permission/other, with reason and retry).
