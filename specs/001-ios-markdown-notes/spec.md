# Feature Specification: LEZE Notes v1 (iOS Markdown notes with user-owned sync)

**Feature Branch**: `001-ios-markdown-notes`
**Created**: 2026-11-30
**Status**: Clarified (2026-11-30). Items marked *(proposed)* are drafting defaults.
**Input**: "An iOS Markdown editor app (mobile first) that syncs to my Cloudflare bucket or Google Drive storage and replaces Joplin for me. I often use my iPhone as a journal and for reading notes taken on the desktop."

> Spec Kit convention: this file says **what** and **why**, never **how**. No frameworks, languages or APIs here. The stack and sync algorithm go in `plan.md` later.

---

## Clarifications

### Session 2026-11-30

- Q: How should a note's title relate to its file name? → A: The first line names the file once, at creation; later edits never rename it. Renaming is an explicit action.
- Q: How should folders work on the iPhone screen? → A: A full-screen expandable folder tree (collapsible branches) as the home screen; tap a folder to drill into its notes, swipe back. No slide-out drawer in v1.
- Q: Should the app have a quick "today's journal entry" action? → A: Yes, one note per day: one tap opens or creates today's note (default `Journal/YYYY/YYYY-MM-DD.md`, folder configurable); further entries that day go in the same note.
- Q: Where should deleted notes go so you can recover them? → A: Trash only on the phone: deleted notes are kept locally for 30 days and the file is removed from the bucket right away; no trash folder in the bucket.
- Q: Should the app lock behind Face ID? → A: Optional whole-app Face ID lock, off by default, with device passcode fallback; content hidden in the app switcher when enabled.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Journal on the phone, offline or online (Priority: P1)

As the owner, I open the app, create a note in my journal folder, and write in Markdown, whether or not I have a connection. Nothing I type is ever lost.

**Why this priority**: Journaling on the iPhone is the main daily use. If writing is not fast and safe, nothing else matters.

**Independent Test**: In airplane mode, tap "Today", write an entry, create and edit other notes, force quit the app, reopen. All text is there.

**Acceptance Scenarios**:
1. **Given** no network, **When** I create a note and type, **Then** it is saved locally within 1 second of my last keystroke.
2. **Given** I force quit mid-edit, **When** I reopen, **Then** the note shows everything I typed.
3. **Given** I open the app cold, **When** I tap "new note", **Then** I can type within 1 second *(proposed)*.

---

### User Story 2 - Read and edit notes written on the desktop (Priority: P1)

As the owner, I write notes on my desktop, and on my iPhone I see them, rendered nicely, organized in the same folders.

**Why this priority**: The second main use, and the reason sync exists.

**Independent Test**: Add a note on the desktop side, open the app on the phone, find and read it with formatting rendered.

**Acceptance Scenarios**:
1. **Given** a note was added from the desktop, **When** I open the app with a connection, **Then** it appears within 10 seconds without me doing anything *(proposed)*.
2. **Given** a note with headings, lists, checkboxes, code blocks, tables and links, **When** I view it, **Then** it renders correctly.
3. **Given** v1 has no LEZE desktop app, **Then** "the desktop side" is any editor (e.g. Obsidian, VS Code) working on the same plain `.md` files in the bucket, for example through an rclone mount or rclone bisync.
4. **Given** a file was added to the bucket by another tool, **When** the app syncs, **Then** it appears as a normal note in the matching folder.

---

### User Story 3 - Organize with nested folders in a collapsible tree (Priority: P1)

As the owner, I organize notes in folders nested to any depth, browse them in a folder tree whose branches I can collapse, and read notes full-screen.

**Why this priority**: Explicit pain point with Joplin and a stated priority.

**Independent Test**: Create a 3-level folder tree, move notes between levels, collapse and expand branches, drill in and swipe back.

**Acceptance Scenarios**:
1. **Given** a folder, **When** I create a subfolder inside it, **Then** it appears nested, with no depth limit.
2. **Given** a nested tree, **When** I collapse a branch, **Then** it stays collapsed next time I open the app.
3. **Given** I'm reading a note, **Then** it fills the screen; the folder tree is one swipe-back away.
4. **Given** a note or folder, **When** I move it to another folder, **Then** the move syncs like any other edit.

---

### User Story 4 - Connect my own storage (Priority: P1)

As the owner, I point the app at my Cloudflare R2 bucket and my notes sync there. (Google Drive comes after R2; see FR-022.) No LEZE server, no account.

**Why this priority**: User-owned, free storage is the reason for leaving Apple Notes/iCloud.

**Independent Test**: Fresh install, enter bucket credentials, notes appear; edits show up in the bucket.

**Acceptance Scenarios**:
1. **Given** a fresh install, **When** I enter endpoint, bucket and keys, **Then** the app validates them and tells me clearly if something is wrong.
2. **Given** valid credentials, **Then** they are stored only in the iOS Keychain.
3. **Given** sync is set up, **Then** I can see at a glance whether everything is synced, pending, or failing (and why).

---

### User Story 5 - Find any note quickly (Priority: P2)

As the owner, I search across all note titles and contents and get results as I type, offline.

**Why this priority**: Important once there are hundreds of notes, but the app is usable without it in week one.

**Independent Test**: With 1,000+ notes, search a word from the body of an old note; it appears in results quickly.

---

### User Story 6 - Add screenshots and photos to a note (Priority: P1)

As the owner, I paste a screenshot or pick a photo while writing, and it appears inline in the note, on the phone and on the desktop.

**Why this priority**: Screenshots are in many of my notes today; a notes app without them can't replace Joplin.

**Independent Test**: Paste a screenshot into a note offline, reconnect, open the same note in Obsidian on desktop: the image shows.

**Acceptance Scenarios**:
1. **Given** a screenshot on the clipboard, **When** I paste in a note, **Then** the image is inserted inline at the cursor.
2. **Given** I tap "add photo", **When** I pick from Photos or take a picture, **Then** it's inserted inline.
3. **Given** a note with images, **When** I open it in another Markdown editor on desktop, **Then** the images display (standard Markdown image links, relative paths).
4. **Given** a note with images added from desktop, **When** the phone syncs, **Then** the images display, also offline afterwards.
5. **Given** I delete the image link from a note, **Then** the orphaned image file is eventually cleaned up (moved to trash after 30 days unreferenced) *(proposed)*.

---

### Edge Cases

- The same note is edited on the phone (offline) and on the desktop before the phone reconnects. Both versions are kept: the remote one stays as the note, the local one is saved next to it as `Title (conflict iPhone 2026-11-30 1412).md`, and the app shows a conflict badge until the user resolves it.
- A file in the bucket is not valid UTF-8 or is not Markdown (e.g. `.pdf`). Image files are synced as attachments (FR-060); other file types are ignored (left untouched in the bucket, not downloaded).
- A file name contains characters iOS or other platforms can't store (`/`, `:`, trailing dots).
- A note is deleted on one device and edited on another.
- A folder is renamed or moved on one device while a note inside it is edited on another.
- Sync is interrupted halfway (app backgrounded, network drops). No partial or corrupt notes.
- Credentials expire or are revoked. Local editing keeps working; sync shows a clear error.
- The bucket is empty, or already contains files the app did not create.
- Today's journal note is created on the phone (offline) and also on the desktop before sync: both files have the same path, so this is handled as a normal conflict (both versions kept, FR-029).
- Two notes with the same title in the same folder: the newer file name gets a numeric suffix (`Title 2.md`).
- Very large notes (e.g. 1 MB of text) and very large libraries (e.g. 5,000 notes).
- A note links an image that doesn't exist (yet) in the bucket: show a placeholder, keep the link.
- A note is moved to another folder: its images must keep working (move them along, or rewrite relative links).
- Very large photos (e.g. 12 MB HEIC): see FR-062.

---

## Requirements *(mandatory)*

### Functional Requirements

**Editing**
- **FR-001**: Users MUST be able to create, edit, rename, and delete notes written in Markdown.
- **FR-005**: A note's title is its file name (without `.md`). When a new note is first saved, its file name is taken from its first line (stripped of Markdown markers, unsafe characters replaced; "Untitled" plus a timestamp if empty). Later edits to the first line MUST NOT rename the file; the user renames a note explicitly.
- **FR-002**: The editor MUST format Markdown live and inline as the user types (Bear/Obsidian live-preview style, no separate preview mode), and render CommonMark plus GitHub-flavored extensions (tables, task lists, strikethrough, fenced code).
- **FR-003**: Notes MUST save locally automatically; there is no save button.
- **FR-004**: Deleted notes MUST go to a trash kept on the phone for 30 days, from which they can be restored (restoring re-creates the file in the bucket). Deleting removes the file from the bucket immediately; there is no trash folder in the bucket. Notes deleted elsewhere (e.g. on desktop) that the phone had synced also land in the phone's trash.

**Organization**
- **FR-010**: Users MUST be able to create folders nested to unlimited depth, and move notes and folders between them.
- **FR-011**: On iPhone, the home screen MUST be a full-screen folder tree with branches that expand and collapse; collapse state persists. Tapping a folder drills into its note list, tapping a note opens it full-screen, and swipe-back returns. No slide-out sidebar drawer in v1 (the hideable sidebar applies to future iPad/desktop layouts).
- **FR-012**: Users MUST be able to sort notes by modified date (default), created date, or title *(proposed)*.
- **FR-013**: Users MUST be able to pin notes to the top of a folder *(proposed; cheap, and Apple Notes has it)*.
- **FR-014**: The app MUST offer a one-tap "Today" action (on the home screen, and as a Home Screen quick action) that opens today's journal note, creating it if missing at `<journal folder>/YYYY/YYYY-MM-DD.md` (journal folder configurable, default `Journal`). Daily notes are named by date, not by first line (exception to FR-005). The date follows the phone's local time zone.

**Sync**
- **FR-020**: The app MUST work fully offline; sync is a background activity, never a precondition for reading or writing.
- **FR-021**: The app MUST sync to a user-provided S3-compatible bucket (Cloudflare R2 as the reference target).
- **FR-022**: Google Drive sync is a stretch goal for v1 (weeks 5 and 6 if time allows). The storage layer MUST be designed so a second backend can be added without changing how notes are stored.
- **FR-023**: Sync MUST NOT silently discard any edit. When edits conflict, both versions MUST survive and the user MUST be told.
- **FR-024**: Sync MUST be safe to interrupt at any point.
- **FR-025**: Notes MUST be stored in the bucket as plain UTF-8 `.md` files, one file per note, with the folder tree mirrored as real paths (`Journal/2026/Nov/Day one.md`). Files MUST stay usable by any other Markdown tool; the app MUST NOT require extra metadata inside notes.
- **FR-028**: App-private data in the bucket (if any) MUST live under a single hidden prefix (`.leze/`) that other tools can ignore.
- **FR-029**: When the same note changed on both sides since the last sync, the app MUST keep both versions as separate files and let the user merge by hand (no automatic merge in v1).
- **FR-026**: Sync status (synced / pending / error with reason) MUST be visible in the UI.
- **FR-027**: Notes are NOT encrypted by the app in v1; the bucket holds plain files (access is protected by the bucket's credentials). E2E encryption goes to the parking lot.

**Attachments**
- **FR-060**: Users MUST be able to add images (paste, Photos picker, camera) to notes; they are stored as separate files in the bucket and referenced with standard Markdown image links using relative paths.
- **FR-061**: Images MUST be stored in a `_attachments/` folder next to the note that uses them *(proposed convention; works in Obsidian, VS Code, Typora)*, with unique file names so two devices never collide.
- **FR-062**: Photos MUST be stored at reasonable size (e.g. converted to JPEG/PNG, long edge capped around 2,500 px) *(proposed)* so they display on every platform and don't bloat the bucket.
- **FR-063**: Images MUST be available offline once synced.
- **FR-064**: Moving a note MUST keep its images working.

**Search**
- **FR-030**: Users MUST be able to search titles and bodies of all notes, offline.

**Security & privacy**
- **FR-040**: Storage credentials MUST be kept in the iOS Keychain.
- **FR-041**: The app MUST NOT send note content or telemetry anywhere other than the user's storage.
- **FR-042**: Users MUST be able to turn on an optional app lock (off by default). When on, the app requires Face ID (falling back to the device passcode) on launch and when returning after 1 minute *(proposed)* in the background, and hides note content in the app switcher.

**Look & feel**
- **FR-050**: The UI MUST follow iOS conventions (navigation, gestures, Dynamic Type, Dark Mode) at the polish level of Apple Notes.
- **FR-051**: Reading a note MUST be distraction-free: typography first, minimal chrome.

### Key Entities

- **Note**: a Markdown document. Its title is its file name (FR-005). Has a body, created/modified times, and a parent folder. It is identified by its path in the bucket; renames and moves made in the app are tracked as moves (see sync-model.md §4).
- **Folder**: a named container inside another folder (or the root), stored as a real path prefix; an empty folder is kept with a hidden marker file.
- **Storage target**: a configured destination (R2 bucket or Google Drive folder) plus its credentials.
- **Sync state**: per note, what the device last knew about the remote copy, used to tell "I changed it", "they changed it" and "we both changed it" apart.
- **Attachment**: an image file stored alongside notes, referenced by one or more notes via relative links. Never edited in place, only added or removed.
- **Conflict copy**: the surviving second version when two edits collide, stored as a sibling `.md` file.

> Identity note: because notes are plain files with no embedded IDs (FR-025), a note's identity in the bucket is its **path**. A rename or move made by another tool looks like a delete plus a create. See `sync-model.md` for how that's handled.

---

## Success Criteria *(mandatory)*

- **SC-001**: I use LEZE Notes instead of Joplin on my iPhone every day for 2 consecutive weeks before the time box ends.
- **SC-002**: Zero lost edits across those 2 weeks, including deliberate offline/conflict tests.
- **SC-003**: A note edited on one device is visible on the other within 1 minute when both are online *(proposed; polling-based, see sync-model.md §6)*.
- **SC-004**: Cold start to typing in a new note in under 1 second *(proposed)*.
- **SC-005**: Search over 2,000 notes returns results in under 200 ms.

---

## Assumptions

- Single user (the owner), with one iPhone plus desktop editors working on the same bucket.
- On desktop, the bucket is reached through rclone (mount or bisync); LEZE does not ship desktop software in v1.
- Recovering notes deleted on the desktop depends on the phone having synced them before the delete; desktop-side recovery is rclone's/the OS's concern.
- Values marked *(proposed)* above are defaults chosen during drafting and can be changed during `/speckit-clarify`.
- Design notes that feed `/speckit-plan`: `sync-model.md` (sync algorithm) and `stack-options.md` (Expo/React Native + EAS chosen, since there is no Mac).

## Out of scope for v1

Handwriting, iPad layout, desktop app, Android, AI features, Joplin import, encryption. See `/parking-lot.md`.
