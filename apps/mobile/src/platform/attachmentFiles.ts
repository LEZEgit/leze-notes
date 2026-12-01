/**
 * Local copy of the bucket's images (FR-063), laid out like the bucket under
 * `Documents/bucket/`, so the editor's WebView resolves `_attachments/x.jpg` from a note's folder.
 */
import type { AttachmentFiles } from '@leze/core';
import { Directory, File, Paths } from 'expo-file-system';

const ROOT = 'bucket';

export function filesRoot(): Directory {
  return new Directory(Paths.document, ROOT);
}

/** `file:///…/Documents/bucket/` (with trailing slash), the WebView's read-access root. */
export function filesRootUri(): string {
  const u = filesRoot().uri;
  return u.endsWith('/') ? u : u + '/';
}

/** URL of a bucket folder in the local copy, encoded, ending in `/`. */
export function folderUri(folder: string): string {
  const segs = folder.split('/').filter(Boolean).map(encodeURIComponent);
  return filesRootUri() + (segs.length ? segs.join('/') + '/' : '');
}

/** The local file for a bucket path (parent folders are created on write). */
export function fileFor(path: string): File {
  return new File(filesRoot(), ...path.split('/').filter(Boolean));
}

function ensureParent(f: File) {
  const dir = f.parentDirectory;
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
}

export const attachmentFiles: AttachmentFiles = {
  async write(path, bytes) {
    const f = fileFor(path);
    ensureParent(f);
    if (f.exists) f.delete();
    f.create();
    await f.write(bytes);
    return f.uri;
  },
  async read(localUri) {
    return new File(localUri).bytes();
  },
  async remove(localUri) {
    const f = new File(localUri);
    if (f.exists) f.delete();
  },
};

/** Copies an already-processed image file into place for `path`. Returns its URI and size. */
export async function placeFile(
  sourceUri: string,
  path: string,
): Promise<{ uri: string; bytes: number }> {
  const dest = fileFor(path);
  ensureParent(dest);
  if (dest.exists) dest.delete();
  await new File(sourceUri).copy(dest);
  return { uri: dest.uri, bytes: dest.size ?? 0 };
}
