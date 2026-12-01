/**
 * Reads a locally stored plant photo for upload to Supabase Storage:
 * `data:image/…;base64,…` (web) is decoded in JS; `file://…` (native) is read with expo-file-system.
 * Resolves to null when the photo can no longer be read (e.g. the file was deleted).
 */
import { File } from 'expo-file-system';

import type { PhotoReader } from './syncRepo';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
  t['-'.charCodeAt(0)] = 62; // base64url
  t['_'.charCodeAt(0)] = 63;
  return t;
})();

/** Decodes standard or URL-safe base64 (whitespace and padding tolerated). */
export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/\-_]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let n = 0;
  for (let i = 0; i < clean.length; i++) {
    const v = LOOKUP[clean.charCodeAt(i)];
    if (v < 0) continue;
    buffer = (buffer << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = (buffer >> bits) & 0xff;
    }
  }
  return out.subarray(0, n);
}

/** `data:image/png;base64,…` → bytes + content type; null when it isn't a base64 image data uri. */
export function decodeDataUri(uri: string): { bytes: Uint8Array; contentType: string } | null {
  const m = /^data:([^;,]+)?((?:;[^;,]*)*?);base64,(.*)$/s.exec(uri);
  if (!m) return null;
  const contentType = m[1] && m[1].startsWith('image/') ? m[1] : 'image/jpeg';
  const bytes = base64ToBytes(m[3]);
  return bytes.length ? { bytes, contentType } : null;
}

export const readLocalPhoto: PhotoReader = async (uri) => {
  if (uri.startsWith('data:')) return decodeDataUri(uri);
  if (uri.startsWith('file:') || uri.startsWith('content:')) {
    try {
      const file = new File(uri);
      if (!file.exists) return null;
      const bytes = await file.bytes();
      const contentType = /\.png$/i.test(uri) ? 'image/png' : 'image/jpeg';
      return { bytes, contentType };
    } catch {
      return null;
    }
  }
  return null;
};
