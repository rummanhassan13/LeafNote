/**
 * Plant photos: pick (camera or library) → resize to ≤1024 px on the long edge
 * → JPEG ~0.7 with base64 (for the identify endpoint).
 *
 * Storage: native copies the JPEG into `<documents>/photos/` and returns its
 * `file://` uri; web returns an inline `data:image/jpeg;base64,…` uri (stored
 * in the plant record — there is no file system).
 */
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

export type PhotoSource = 'camera' | 'library';

export interface PickedPhoto {
  /** `file://…` (native, persisted) or `data:image/jpeg;base64,…` (web). */
  uri: string;
  /** JPEG bytes, base64 without the data-uri prefix. */
  base64: string;
  mimeType: 'image/jpeg';
}

export const PHOTO_MAX_EDGE = 1024;
export const PHOTO_QUALITY = 0.7;
const PHOTO_DIR = 'photos';

/** Thrown when the user has denied camera access; the UI should explain and offer the library. */
export class PhotoPermissionError extends Error {
  constructor(public readonly source: PhotoSource) {
    super(source === 'camera' ? 'Camera access was denied' : 'Photo library access was denied');
    this.name = 'PhotoPermissionError';
  }
}

/** Resize target keeping the aspect ratio; `null` when already small enough. */
export function resizeFor(
  width: number,
  height: number,
  max = PHOTO_MAX_EDGE,
): { width: number } | { height: number } | null {
  if (!(width > 0 && height > 0) || Math.max(width, height) <= max) return null;
  return width >= height ? { width: max } : { height: max };
}

/**
 * Lets the user take or choose one photo. Resolves to `null` when they cancel;
 * throws `PhotoPermissionError` when camera access is denied.
 */
export async function pickPlantPhoto(source: PhotoSource): Promise<PickedPhoto | null> {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new PhotoPermissionError('camera');
  }
  // No permission is needed to open the system photo picker for images.
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset) return null;
  return processPhoto(asset.uri, asset.width, asset.height);
}

/** Resize + compress an image uri, then persist it (native) or inline it (web). */
export async function processPhoto(uri: string, width = 0, height = 0): Promise<PickedPhoto> {
  let source: Parameters<typeof ImageManipulator.manipulate>[0] = uri;
  if (!(width > 0 && height > 0)) {
    // Size unknown (some Android pickers report 0): render once to measure.
    const ref = await ImageManipulator.manipulate(uri).renderAsync();
    ({ width, height } = ref);
    source = ref;
  }
  const ctx = ImageManipulator.manipulate(source);
  const target = resizeFor(width, height);
  if (target) ctx.resize(target);
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: PHOTO_QUALITY, base64: true });
  const base64 = stripDataPrefix(saved.base64 ?? '');
  if (!base64) throw new Error('Could not encode the photo');

  if (Platform.OS === 'web') {
    return { uri: `data:image/jpeg;base64,${base64}`, base64, mimeType: 'image/jpeg' };
  }
  return { uri: persist(saved.uri), base64, mimeType: 'image/jpeg' };
}

/** Moves a cache file into the documents directory (survives cache purges). */
function persist(cacheUri: string): string {
  const dir = new Directory(Paths.document, PHOTO_DIR);
  dir.create({ idempotent: true, intermediates: true });
  const name = `plant_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}.jpg`;
  const dest = new File(dir, name);
  new File(cacheUri).copySync(dest);
  return dest.uri;
}

/** Deletes a photo previously saved by `pickPlantPhoto` (no-op for seed/data/remote uris). */
export function deletePlantPhoto(uri: string): void {
  if (Platform.OS === 'web' || !uri.startsWith('file://')) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone.
  }
}

function stripDataPrefix(b64: string): string {
  const i = b64.indexOf('base64,');
  return i >= 0 ? b64.slice(i + 7) : b64;
}
