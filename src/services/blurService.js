// blurService.js - Estimates whether a captured page (or part of it) is blurry using
// area-averaged downscaling and 32px-tile Laplacian variance. Never logs file details or content.

import {
  Skia,
  FilterMode,
  MipmapMode,
  ColorType,
  AlphaType,
} from '@shopify/react-native-skia';
import { BLUR_CONFIG } from '../constants/blurConfig';

/**
 * Downscales with mipmap/halving passes so blur is properly averaged instead of aliased.
 */
function areaDownscaleToRgba(source, maxSide) {
  const srcW = source.width();
  const srcH = source.height();
  const longest = Math.max(srcW, srcH);
  const scale = Math.min(1, maxSide / longest);
  const targetW = Math.max(3, Math.round(srcW * scale));
  const targetH = Math.max(3, Math.round(srcH * scale));

  const tempImages = [];
  let current = source;
  try {
    // Halve iteratively with Linear mipmaps to approximate true box/area averaging.
    while (current.width() > targetW * 2 && current.height() > targetH * 2) {
      const nextW = Math.max(targetW, Math.round(current.width() / 2));
      const nextH = Math.max(targetH, Math.round(current.height() / 2));
      const surf = Skia.Surface.MakeOffscreen(nextW, nextH);
      if (!surf) {
        return null;
      }
      surf.getCanvas().drawImageRectOptions(
        current,
        Skia.XYWHRect(0, 0, current.width(), current.height()),
        Skia.XYWHRect(0, 0, nextW, nextH),
        FilterMode.Linear,
        MipmapMode.Linear,
        Skia.Paint()
      );
      surf.flush();
      const snap = surf.makeImageSnapshot();
      tempImages.push(snap);
      current = snap;
    }

    const finalSurface = Skia.Surface.MakeOffscreen(targetW, targetH);
    if (!finalSurface) {
      return null;
    }
    finalSurface.getCanvas().drawImageRectOptions(
      current,
      Skia.XYWHRect(0, 0, current.width(), current.height()),
      Skia.XYWHRect(0, 0, targetW, targetH),
      FilterMode.Linear,
      MipmapMode.Linear,
      Skia.Paint()
    );
    finalSurface.flush();
    const finalSnap = finalSurface.makeImageSnapshot();
    tempImages.push(finalSnap);

    const px = finalSnap.readPixels(0, 0, {
      width: targetW,
      height: targetH,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Unpremul,
    });
    return px ? { px, w: targetW, h: targetH } : null;
  } finally {
    tempImages.forEach((img) => img.dispose?.());
  }
}

/**
 * Pure-math blur scorer over an RGBA buffer (exported for unit tests).
 * Skips blank tiles, uses overall percentile + quadrant/low-percentile partial-blur checks.
 */
export function computeBlurMetrics(px, w, h, config = BLUR_CONFIG) {
  const {
    tileSize,
    minTileContrast,
    minActiveTiles,
    globalThreshold,
    partialBlurThreshold,
    overallPercentile,
    lowPercentile,
    minQuadrantTiles,
    quadrantBlurRatio,
    minSharpnessForNormalPage,
  } = config;

  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    lum[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  }

  const midX = w / 2;
  const midY = h / 2;
  const allScores = [];
  const quadrants = [[], [], [], []];

  for (let by = 1; by + tileSize < h - 1; by += tileSize) {
    for (let bx = 1; bx + tileSize < w - 1; bx += tileSize) {
      let lumSum = 0;
      let lumSq = 0;
      let lapSum = 0;
      let lapSq = 0;
      let count = 0;

      for (let y = by; y < by + tileSize; y += 1) {
        const row = y * w;
        for (let x = bx; x < bx + tileSize; x += 1) {
          const idx = row + x;
          const c = lum[idx];
          const lap = 4 * c - lum[idx - 1] - lum[idx + 1] - lum[idx - w] - lum[idx + w];
          lumSum += c;
          lumSq += c * c;
          lapSum += lap;
          lapSq += lap * lap;
          count += 1;
        }
      }

      if (count === 0) {
        continue;
      }
      const meanLum = lumSum / count;
      const stdLum = Math.sqrt(Math.max(0, lumSq / count - meanLum * meanLum));
      if (stdLum < minTileContrast) {
        continue;
      }
      const meanLap = lapSum / count;
      const varLap = Math.max(0, lapSq / count - meanLap * meanLap);
      allScores.push(varLap);

      const cx = bx + tileSize / 2;
      const cy = by + tileSize / 2;
      const qIdx = (cy >= midY ? 2 : 0) + (cx >= midX ? 1 : 0);
      quadrants[qIdx].push(varLap);
    }
  }

  // Blank or near-blank page: never warn falsely.
  if (allScores.length < minActiveTiles) {
    return {
      isBlurry: false,
      partialBlur: false,
      score: null,
      lowScore: null,
      activeTiles: allScores.length,
    };
  }

  allScores.sort((a, b) => a - b);
  const pick = (arr, p) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(arr.length * p)))];
  const score = Math.round(pick(allScores, overallPercentile));
  const lowScore = Math.round(pick(allScores, lowPercentile));

  // Check quadrant medians to detect a page that is sharp on one side and out of focus on another.
  const quadMedians = quadrants
    .filter((q) => q.length >= minQuadrantTiles)
    .map((q) => {
      q.sort((a, b) => a - b);
      return pick(q, 0.5);
    });

  let quadrantPartialBlur = false;
  if (quadMedians.length >= 2) {
    const bestQuad = Math.max(...quadMedians);
    const worstQuad = Math.min(...quadMedians);
    if (worstQuad < partialBlurThreshold && worstQuad < bestQuad * quadrantBlurRatio) {
      quadrantPartialBlur = true;
    }
  }

  const lowBandBlur =
    allScores.length >= minActiveTiles * 2 &&
    lowScore < partialBlurThreshold &&
    score >= minSharpnessForNormalPage &&
    lowScore < score * quadrantBlurRatio;

  const partialBlur = quadrantPartialBlur || lowBandBlur;
  const isBlurry = score < globalThreshold || partialBlur;

  return {
    isBlurry,
    partialBlur,
    score,
    lowScore,
    activeTiles: allScores.length,
  };
}

/**
 * Measures sharpness of an original image file at ~1600px long side using 32px tiles.
 * Logs the error reason (never the file path or document name) if measurement fails.
 */
export async function measureBlur(uri) {
  if (typeof uri !== 'string' || !uri.trim()) {
    console.warn('Blur check skipped: missing image URI');
    return { isBlurry: false, partialBlur: false, score: null, lowScore: null, error: 'missing_uri' };
  }

  let source = null;
  try {
    const data = await Skia.Data.fromURI(uri);
    source = Skia.Image.MakeImageFromEncoded(data);
    if (!source) {
      console.warn('Blur check failed: could not decode image');
      return { isBlurry: false, partialBlur: false, score: null, lowScore: null, error: 'decode_failed' };
    }

    const small = areaDownscaleToRgba(source, BLUR_CONFIG.analysisMaxSide);
    if (!small) {
      console.warn('Blur check failed: offscreen surface unavailable');
      return { isBlurry: false, partialBlur: false, score: null, lowScore: null, error: 'surface_failed' };
    }

    return computeBlurMetrics(small.px, small.w, small.h, BLUR_CONFIG);
  } catch (error) {
    const reason = error?.message || 'unknown_error';
    console.warn('Blur check failed:', reason);
    return { isBlurry: false, partialBlur: false, score: null, lowScore: null, error: reason };
  } finally {
    source?.dispose?.();
  }
}
