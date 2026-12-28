// thumbnailService.js - Builds and caches small (~300 px) JPEG thumbnails offline with Skia.
// Never enhances images and never modifies enhanceService.js or lightMap.js.

import { Directory, File, Paths } from 'expo-file-system';
import {
  Skia,
  FilterMode,
  MipmapMode,
  ImageFormat,
} from '@shopify/react-native-skia';

const THUMB_MAX_SIDE = 300;
const THUMB_QUALITY = 76;
const ENHANCE_CACHE_VERSION = 'v3_colour_mode';

const memoryCache = new Map();

/**
 * Deletes cached enhanced thumbnails and temp crop/render images from Paths.cache
 * when the enhancement version changes. Never touches saved documents in Paths.document/scans/.
 */
export function clearOldEnhancedCache() {
  try {
    const markerFile = new File(Paths.document, '.enhance_cache_ver');
    let current = '';
    if (markerFile.exists) {
      current = markerFile.textSync().trim();
    }
    if (current === ENHANCE_CACHE_VERSION) {
      return;
    }

    memoryCache.clear();
    const cacheDir = new Directory(Paths.cache);
    if (cacheDir.exists) {
      const items = cacheDir.list();
      for (const item of items) {
        if (item instanceof File) {
          const name = item.name || '';
          if (
            name.startsWith('docscan_thumb_') ||
            name.startsWith('docscan_crop_') ||
            name.startsWith('docscan_tmp_')
          ) {
            try {
              item.delete();
            } catch {
              // Ignore individual cache deletion failures.
            }
          }
        }
      }
    }
    markerFile.writeSync(ENHANCE_CACHE_VERSION);
  } catch {
    // Never block app startup on cache cleanup.
  }
}

function sanitizeKey(raw) {
  return String(raw || 'thumb')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(-48);
}

/**
 * Generates or returns a cached ~300px JPEG thumbnail URI for a file:// URI or base64 data URL.
 * Inputs: source (string), cacheKey (string).
 * Returns: Promise<string> (file:// URI of small thumbnail, or original source on failure).
 */
export async function getOrCreateThumbnail(source, cacheKey) {
  if (!source || typeof source !== 'string') {
    return null;
  }
  const key = String(cacheKey || source);
  const existing = memoryCache.get(key);
  if (existing) {
    try {
      if (new File(existing).exists) {
        return existing;
      }
    } catch {
      // Fall through to regenerate.
    }
    memoryCache.delete(key);
  }

  let image = null;
  let snapshot = null;
  try {
    let data;
    if (source.startsWith('data:')) {
      const comma = source.indexOf(',');
      const b64 = comma >= 0 ? source.slice(comma + 1) : source;
      data = Skia.Data.fromBase64(b64);
    } else {
      data = await Skia.Data.fromURI(source);
    }
    image = Skia.Image.MakeImageFromEncoded(data);
    if (!image) {
      return source;
    }

    const w = image.width();
    const h = image.height();
    const longest = Math.max(w, h);
    const scale = Math.min(1, THUMB_MAX_SIDE / longest);
    const outW = Math.max(1, Math.round(w * scale));
    const outH = Math.max(1, Math.round(h * scale));

    const surface = Skia.Surface.MakeOffscreen(outW, outH);
    if (!surface) {
      return source;
    }
    surface.getCanvas().drawImageRectOptions(
      image,
      Skia.XYWHRect(0, 0, w, h),
      Skia.XYWHRect(0, 0, outW, outH),
      FilterMode.Linear,
      MipmapMode.None,
      Skia.Paint()
    );
    surface.flush();
    snapshot = surface.makeImageSnapshot();
    const b64Thumb = snapshot.encodeToBase64(ImageFormat.JPEG, THUMB_QUALITY);

    const fileName = `docscan_thumb_${ENHANCE_CACHE_VERSION}_${sanitizeKey(key)}.jpg`;
    const thumbFile = new File(Paths.cache, fileName);
    await thumbFile.write(b64Thumb, { encoding: 'base64' });

    memoryCache.set(key, thumbFile.uri);
    return thumbFile.uri;
  } catch {
    return source;
  } finally {
    snapshot?.dispose?.();
    image?.dispose?.();
  }
}

/**
 * Drops a cached thumbnail entry from memory (e.g. when a page is replaced or re-cropped).
 */
export function invalidateThumbnailKey(cacheKey) {
  if (cacheKey) {
    memoryCache.delete(String(cacheKey));
  }
}

/**
 * Deletes cached thumbnail and temp files matching any of the provided substrings.
 * Used during permanent redaction so old unredacted images are never left in app cache.
 */
export function purgeCachedFilesMatching(needles = []) {
  const clean = needles.filter((n) => typeof n === 'string' && n.length >= 4);
  if (clean.length === 0) {
    return;
  }
  for (const key of Array.from(memoryCache.keys())) {
    if (clean.some((n) => key.includes(n))) {
      memoryCache.delete(key);
    }
  }
  try {
    const cacheDir = new Directory(Paths.cache);
    if (!cacheDir.exists) {
      return;
    }
    const items = cacheDir.list();
    for (const item of items) {
      if (!(item instanceof File)) {
        continue;
      }
      const name = item.name || '';
      if (clean.some((n) => name.includes(n))) {
        try {
          item.delete();
        } catch {
          // Ignore individual deletion failure.
        }
      }
    }
  } catch {
    // Never crash redaction on cache list failure.
  }
}
