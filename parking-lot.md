# LEZE Notes: parking lot

New ideas land here, not in the code. Review at the end of the six-week time box.

| Idea | Source | Notes |
|---|---|---|
| Handwriting with Apple Pencil (Apple Notes quality) | Brief | The long-term headline feature. Needs iPad. |
| iPad layout | Brief | Split view, keyboard shortcuts. |
| Desktop app (Windows, Linux, macOS) | Brief | Must share the same storage format as iOS. |
| Android app | Brief | After desktop. |
| AI features | Brief | Explicitly not until the core product is strong. |
| Monetization | Brief | Undecided. |
| End-to-end encryption of the bucket | Q7 (declined for v1) | Conflicts with plain readable files. Could be opt-in per folder later. |
| Automatic merge of conflicting edits (diff3 / CRDT) | Q4 (declined for v1) | v1 keeps both copies. A line-based 3-way merge is a natural v2 step. |
| Instant sync via push (R2 event notifications, then a Worker, then APNs) | Sync design | Needs a small server; v1 polls instead. |
| Google Drive backend | Q2 | Stretch goal in weeks 5 and 6, otherwise v1.1. |
| Joplin import | Q3 (moved to v2+) | Joplin desktop's "Export → MD + Front Matter" may cover it without code. |
| Non-image attachments (PDF, audio) | Q5 follow-up | v1 does images only. |
| Download images on demand (save phone storage) | Sync design | v1 downloads all images for offline use. |
| Rewrite hot screens natively (Swift modules via EAS) | Stack choice | Only if a screen feels non-native in daily use. |
| Slide-out folder drawer / hideable sidebar | Clarify Q2 | For iPad and desktop layouts. |
| Per-folder locks | Clarify Q5 | v1 locks the whole app. |
| Bucket-level trash (recover from any device) | Clarify Q4 | v1 keeps trash on the phone only. |
