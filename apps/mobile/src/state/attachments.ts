/**
 * Adding images to notes (T063, FR-060–FR-062): Photos, camera and paste. Each image is resized
 * to at most 2,500 px on the long edge, saved as JPEG (photos) or PNG (screenshots, pasted
 * images), written next to the note in `_attachments/`, and recorded for sync.
 */
import { newAttachmentPath, relativeLink, type LocalStore } from '@leze/core';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { getCalendars } from 'expo-localization';
import { placeFile } from '../platform/attachmentFiles';

const MAX_EDGE = 2500;

export interface AddedImage {
  /** Link to put in the note, relative to its folder: `_attachments/…`. */
  relPath: string;
  path: string;
}

interface Source {
  uri: string;
  width: number;
  height: number;
  png: boolean;
}

async function addOne(store: LocalStore, folder: string, src: Source): Promise<AddedImage> {
  const ctx = ImageManipulator.manipulate(src.uri);
  const long = Math.max(src.width, src.height);
  if (long > MAX_EDGE) {
    ctx.resize(src.width >= src.height ? { width: MAX_EDGE } : { height: MAX_EDGE });
  }
  const ref = await ctx.renderAsync();
  const saved = await ref.saveAsync(
    src.png ? { format: SaveFormat.PNG } : { format: SaveFormat.JPEG, compress: 0.85 },
  );
  const path = newAttachmentPath(folder, src.png ? 'png' : 'jpg', new Date(), {
    timeZone: getCalendars()[0]?.timeZone ?? undefined,
  });
  const { uri, bytes } = await placeFile(saved.uri, path);
  await store.upsertAttachment({
    path,
    localUri: uri,
    bytes,
    lastReferencedAt: Date.now(),
    deletedAt: null,
  });
  return { path, relPath: relativeLink(folder, path) };
}

const fromAssets = (assets: ImagePicker.ImagePickerAsset[]): Source[] =>
  assets.map((a) => ({
    uri: a.uri,
    width: a.width,
    height: a.height,
    png: a.mimeType === 'image/png' || /\.png$/i.test(a.fileName ?? ''),
  }));

/** Photos picker (no permission prompt needed on iOS 14+). Returns [] when cancelled. */
export async function addFromLibrary(store: LocalStore, folder: string): Promise<AddedImage[]> {
  const r = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: 10,
    orderedSelection: true,
    quality: 1,
  });
  if (r.canceled) return [];
  const out: AddedImage[] = [];
  for (const s of fromAssets(r.assets)) out.push(await addOne(store, folder, s));
  return out;
}

export class CameraPermissionDenied extends Error {}

export async function addFromCamera(store: LocalStore, folder: string): Promise<AddedImage[]> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new CameraPermissionDenied('Camera access is off for this app.');
  const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
  if (r.canceled) return [];
  const out: AddedImage[] = [];
  for (const s of fromAssets(r.assets)) out.push(await addOne(store, folder, s));
  return out;
}

/** Pasting a screenshot or copied image. Returns null when the clipboard has no image. */
export async function addFromClipboard(
  store: LocalStore,
  folder: string,
): Promise<AddedImage | null> {
  const img = await Clipboard.getImageAsync({ format: 'png' });
  if (!img) return null;
  return addOne(store, folder, {
    uri: img.data,
    width: img.size.width,
    height: img.size.height,
    png: true,
  });
}
