// cropService.js - Four-corner perspective crop (non-destructive) and 90-degree image rotation.
// Runs offline with Skia. Always reads the original image so crops can be adjusted or undone.

import { File, Paths } from 'expo-file-system';
import {
  Skia,
  TileMode,
  FilterMode,
  MipmapMode,
  ImageFormat,
} from '@shopify/react-native-skia';

const MAX_CROP_SIDE = 3200;
const EPS = 0.005;

export const DEFAULT_CORNERS = {
  tl: { x: 0, y: 0 },
  tr: { x: 1, y: 0 },
  br: { x: 1, y: 1 },
  bl: { x: 0, y: 1 },
};

const warpEffect = Skia.RuntimeEffect.Make(`
uniform shader img;
uniform float h0;
uniform float h1;
uniform float h2;
uniform float h3;
uniform float h4;
uniform float h5;
uniform float h6;
uniform float h7;
half4 main(float2 p) {
  float d = h6 * p.x + h7 * p.y + 1.0;
  float safeD = abs(d) < 0.0001 ? 0.0001 : d;
  float2 src = float2(
    (h0 * p.x + h1 * p.y + h2) / safeD,
    (h3 * p.x + h4 * p.y + h5) / safeD
  );
  return img.eval(src);
}`);

function dist(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Checks whether crop corners cover essentially the whole image (no crop needed).
 * Input: corners ({ tl, tr, br, bl } | null).
 * Returns: boolean.
 */
export function isDefaultCrop(corners) {
  if (!corners || !corners.tl || !corners.tr || !corners.br || !corners.bl) {
    return true;
  }
  return (
    Math.abs(corners.tl.x - 0) < EPS &&
    Math.abs(corners.tl.y - 0) < EPS &&
    Math.abs(corners.tr.x - 1) < EPS &&
    Math.abs(corners.tr.y - 0) < EPS &&
    Math.abs(corners.br.x - 1) < EPS &&
    Math.abs(corners.br.y - 1) < EPS &&
    Math.abs(corners.bl.x - 0) < EPS &&
    Math.abs(corners.bl.y - 1) < EPS
  );
}

// Solves A * x = b (8x8 linear system) with partial pivoting. Returns null if singular.
function solveLinear8(matrix, rhs) {
  const n = 8;
  const a = matrix.map((row, i) => [...row, rhs[i]]);

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let pivotVal = Math.abs(a[col][col]);
    for (let r = col + 1; r < n; r += 1) {
      const candidate = Math.abs(a[r][col]);
      if (candidate > pivotVal) {
        pivotVal = candidate;
        pivotRow = r;
      }
    }
    if (pivotVal < 1e-10) {
      return null;
    }
    if (pivotRow !== col) {
      const temp = a[col];
      a[col] = a[pivotRow];
      a[pivotRow] = temp;
    }
    const diag = a[col][col];
    for (let c = col; c <= n; c += 1) {
      a[col][c] /= diag;
    }
    for (let r = 0; r < n; r += 1) {
      if (r === col) {
        continue;
      }
      const factor = a[r][col];
      if (factor === 0) {
        continue;
      }
      for (let c = col; c <= n; c += 1) {
        a[r][c] -= factor * a[col][c];
      }
    }
  }

  return a.map((row) => row[n]);
}

// Computes inverse homography mapping destination rectangle corners -> source quad corners.
export function computeInverseHomography(outW, outH, quad) {
  const dst = [
    { x: 0, y: 0 },
    { x: outW, y: 0 },
    { x: outW, y: outH },
    { x: 0, y: outH },
  ];
  const src = [quad.tl, quad.tr, quad.br, quad.bl];

  const matrix = [];
  const rhs = [];
  for (let i = 0; i < 4; i += 1) {
    const u = dst[i].x;
    const v = dst[i].y;
    const x = src[i].x;
    const y = src[i].y;
    matrix.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    rhs.push(x);
    matrix.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    rhs.push(y);
  }
  return solveLinear8(matrix, rhs);
}

/**
 * Applies a normalized 4-corner perspective crop to the original image and writes a
 * high-quality temporary JPEG to cache. Returns the original URI when crop is default.
 * Inputs: uri (string), corners ({ tl, tr, br, bl } | null).
 * Returns: Promise<{ uri: string, isTemp: boolean }>.
 */
export async function applyCropToTempFile(uri, corners) {
  if (isDefaultCrop(corners)) {
    return { uri, isTemp: false };
  }
  if (!warpEffect) {
    throw new Error('Crop shader could not be loaded.');
  }

  let source = null;
  let snapshot = null;
  try {
    const data = await Skia.Data.fromURI(uri);
    source = Skia.Image.MakeImageFromEncoded(data);
    if (!source) {
      throw new Error('Could not read the image to crop.');
    }

    const sw = source.width();
    const sh = source.height();
    const quad = {
      tl: { x: corners.tl.x * sw, y: corners.tl.y * sh },
      tr: { x: corners.tr.x * sw, y: corners.tr.y * sh },
      br: { x: corners.br.x * sw, y: corners.br.y * sh },
      bl: { x: corners.bl.x * sw, y: corners.bl.y * sh },
    };

    let outW = Math.round(Math.max(dist(quad.tl, quad.tr), dist(quad.bl, quad.br)));
    let outH = Math.round(Math.max(dist(quad.tl, quad.bl), dist(quad.tr, quad.br)));
    if (outW < 32 || outH < 32) {
      throw new Error('The selected crop area is too small.');
    }

    const longest = Math.max(outW, outH);
    if (longest > MAX_CROP_SIDE) {
      const k = MAX_CROP_SIDE / longest;
      outW = Math.round(outW * k);
      outH = Math.round(outH * k);
    }

    const h = computeInverseHomography(outW, outH, quad);
    if (!h) {
      throw new Error('The four corners cannot form a valid page shape.');
    }

    const surface = Skia.Surface.MakeOffscreen(outW, outH);
    if (!surface) {
      throw new Error('Could not create drawing surface for crop.');
    }

    const srcShader = source.makeShaderOptions(
      TileMode.Clamp,
      TileMode.Clamp,
      FilterMode.Linear,
      MipmapMode.None
    );
    const shader = warpEffect.makeShaderWithChildren(h, [srcShader]);
    const paint = Skia.Paint();
    paint.setShader(shader);
    surface.getCanvas().drawPaint(paint);
    surface.flush();
    snapshot = surface.makeImageSnapshot();

    const base64 = snapshot.encodeToBase64(ImageFormat.JPEG, 95);
    const tempFile = new File(
      Paths.cache,
      `docscan_crop_${Date.now()}_${Math.floor(Math.random() * 1e6)}.jpg`
    );
    await tempFile.write(base64, { encoding: 'base64' });
    return { uri: tempFile.uri, isTemp: true };
  } finally {
    snapshot?.dispose?.();
    source?.dispose?.();
  }
}

/**
 * Deletes a temporary cropped image file if one was created in cache.
 * Input: cropResult ({ uri: string, isTemp: boolean } | null).
 */
export function cleanupTempCrop(cropResult) {
  if (!cropResult?.isTemp || !cropResult.uri) {
    return;
  }
  try {
    const file = new File(cropResult.uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore cache cleanup errors.
  }
}

/**
 * Rotates a base64-encoded image by 0, 90, 180, or 270 degrees clockwise using Skia.
 * Inputs: base64 (string), degrees (number).
 * Returns: base64 JPEG string without the data: prefix.
 */
export function rotateBase64Image(base64, degrees) {
  const angle = ((Math.round(degrees) % 360) + 360) % 360;
  if (angle === 0) {
    return base64;
  }

  let source = null;
  let snapshot = null;
  try {
    const data = Skia.Data.fromBase64(base64);
    source = Skia.Image.MakeImageFromEncoded(data);
    if (!source) {
      throw new Error('Could not decode image for rotation.');
    }

    const w = source.width();
    const h = source.height();
    const swap = angle === 90 || angle === 270;
    const outW = swap ? h : w;
    const outH = swap ? w : h;

    const surface = Skia.Surface.MakeOffscreen(outW, outH);
    if (!surface) {
      throw new Error('Could not create offscreen surface for rotation.');
    }

    const canvas = surface.getCanvas();
    if (angle === 90) {
      canvas.translate(h, 0);
      canvas.rotate(90, 0, 0);
    } else if (angle === 180) {
      canvas.translate(w, h);
      canvas.rotate(180, 0, 0);
    } else if (angle === 270) {
      canvas.translate(0, w);
      canvas.rotate(270, 0, 0);
    }
    canvas.drawImage(source, 0, 0);
    surface.flush();
    snapshot = surface.makeImageSnapshot();
    return snapshot.encodeToBase64(ImageFormat.JPEG, 92);
  } finally {
    snapshot?.dispose?.();
    source?.dispose?.();
  }
}

/**
 * Returns the pixel dimensions of a base64-encoded image.
 * Input: base64 (string).
 * Returns: { width: number, height: number } | null.
 */
export function getBase64ImageSize(base64) {
  let image = null;
  try {
    const data = Skia.Data.fromBase64(base64);
    image = Skia.Image.MakeImageFromEncoded(data);
    if (!image) {
      return null;
    }
    return { width: image.width(), height: image.height() };
  } catch {
    return null;
  } finally {
    image?.dispose?.();
  }
}
