# Contract: bucket layout

The on-bucket format is the contract between LEZE and every other tool (Obsidian, VS Code, rclone, a future LEZE desktop app). Changing it is a breaking change.

## Rules

1. **Notes** are objects whose key ends in `.md`: UTF-8 text, LF or CRLF accepted (LEZE writes LF), no BOM written (BOM tolerated on read). The key is `<folder path>/<title>.md`.
2. **Folders** are key prefixes. An otherwise empty folder contains a zero-byte `.keep` object. LEZE hides `.keep` files in the UI.
3. **Images** live in a `_attachments/` folder next to the notes that use them and are linked with standard relative Markdown: `![](_attachments/20261130-141233-a1b2c3.jpg)`. Names are unique (timestamp + 6 random chars). Formats: jpg, png, gif, webp.
4. **Daily notes**: `<journal folder>/YYYY/YYYY-MM-DD.md` (default journal folder `Journal`).
5. **Conflict copies**: `<title> (conflict <device> YYYY-MM-DD HHmm).md` in the same folder as the original.
6. **Reserved**: `.leze/` holds app-private data (v1: only the transient `.leze/probe` from setup). Other tools may ignore it. Any key starting with `.` (other than `.keep`) is ignored by LEZE.
7. **Other files** (PDFs, etc.) are ignored in v1: not downloaded, never modified or deleted.
8. Notes contain no LEZE metadata. Front matter written by other tools is preserved byte-for-byte.

## Example

```
Journal/
  2026/
    2026-11-30.md
    _attachments/
      20261130-141233-a1b2c3.jpg
Work/
  Projects/
    LEZE.md
  Ideas/
    .keep
.leze/
```
