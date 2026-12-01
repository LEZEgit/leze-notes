/**
 * SQLite schema (data-model.md). One database holds note text, the folder tree, the FTS5 search
 * index, sync state, the op queue and settings (research R3).
 *
 * Migrations are append-only: never edit a released migration, add a new one.
 */
export const MIGRATIONS: readonly string[] = [
  // 1: initial schema
  `
  CREATE TABLE folder (
    path        TEXT PRIMARY KEY NOT NULL,
    parent_path TEXT NOT NULL,
    name        TEXT NOT NULL,
    collapsed   INTEGER NOT NULL DEFAULT 0,
    has_marker  INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE note (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    path        TEXT NOT NULL UNIQUE,
    folder_path TEXT NOT NULL,
    title       TEXT NOT NULL,
    body        TEXT NOT NULL DEFAULT '',
    created_at  INTEGER NOT NULL,
    modified_at INTEGER NOT NULL,
    pinned      INTEGER NOT NULL DEFAULT 0,
    is_daily    INTEGER NOT NULL DEFAULT 0,
    conflict_of TEXT,
    deleted_at  INTEGER,
    dirty       INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX note_folder ON note(folder_path) WHERE deleted_at IS NULL;
  CREATE INDEX note_deleted ON note(deleted_at) WHERE deleted_at IS NOT NULL;
  CREATE INDEX note_dirty ON note(dirty) WHERE dirty = 1;

  -- Full-text index kept in step with note by triggers, so every write to note updates the index
  -- in the same transaction (constitution I). Trashed notes are removed from the index.
  CREATE VIRTUAL TABLE note_fts USING fts5(
    title, body,
    content='note', content_rowid='id',
    tokenize='unicode61 remove_diacritics 2'
  );
  CREATE TRIGGER note_ai AFTER INSERT ON note WHEN new.deleted_at IS NULL BEGIN
    INSERT INTO note_fts(rowid, title, body) VALUES (new.id, new.title, new.body);
  END;
  CREATE TRIGGER note_ad AFTER DELETE ON note WHEN old.deleted_at IS NULL BEGIN
    INSERT INTO note_fts(note_fts, rowid, title, body) VALUES ('delete', old.id, old.title, old.body);
  END;
  CREATE TRIGGER note_au AFTER UPDATE OF title, body, deleted_at ON note BEGIN
    INSERT INTO note_fts(note_fts, rowid, title, body)
      SELECT 'delete', old.id, old.title, old.body WHERE old.deleted_at IS NULL;
    INSERT INTO note_fts(rowid, title, body)
      SELECT new.id, new.title, new.body WHERE new.deleted_at IS NULL;
  END;

  CREATE TABLE attachment (
    path               TEXT PRIMARY KEY NOT NULL,
    local_uri          TEXT,
    bytes              INTEGER NOT NULL DEFAULT 0,
    last_referenced_at INTEGER,
    deleted_at         INTEGER
  );

  CREATE TABLE note_attachment (
    note_id         INTEGER NOT NULL REFERENCES note(id) ON DELETE CASCADE,
    attachment_path TEXT NOT NULL,
    PRIMARY KEY (note_id, attachment_path)
  );

  CREATE TABLE sync_base (
    path      TEXT PRIMARY KEY NOT NULL,
    kind      TEXT NOT NULL CHECK (kind IN ('note', 'attachment', 'marker')),
    base_etag TEXT NOT NULL,
    base_hash TEXT NOT NULL,
    synced_at INTEGER NOT NULL
  );

  CREATE TABLE op (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    type         TEXT NOT NULL CHECK (type IN ('put', 'delete', 'copy', 'get')),
    path         TEXT NOT NULL,
    dest_path    TEXT,
    precondition TEXT NOT NULL DEFAULT 'none',
    depends_on   INTEGER,
    attempts     INTEGER NOT NULL DEFAULT 0,
    last_error   TEXT
  );

  CREATE TABLE settings (
    key   TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );

  CREATE TABLE storage_target (
    id         INTEGER PRIMARY KEY CHECK (id = 1),
    kind       TEXT NOT NULL,
    endpoint   TEXT NOT NULL,
    bucket     TEXT NOT NULL,
    account_id TEXT NOT NULL
  );
  `,
];
