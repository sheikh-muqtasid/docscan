// filterService.js - Applies Auto, Original, Greyscale, and local-threshold B&W filters offline.
// Greyscale and B&W are always made from the Auto (enhanceImage) result, never double-enhanced.

import {
  Skia,
  TileMode,
  FilterMode,
  MipmapMode,
  ImageFormat,
  ColorType,
  AlphaType,
} from '@shopify/react-native-skia';
import { enhanceImage } from './enhanceService';

export const FILTERS = [
  { id: 'auto', label: 'Auto' },
  { id: 'colour', label: 'Colour' },
  { id: 'original', label: 'Original' },
  { id: 'greyscale', label: 'Greyscale' },
  { id: 'bw', label: 'B&W' },
];

export const DEFAULT_FILTER = 'auto';

const MEAN_MAP_MAX_SIDE = 240;

const greyscaleEffect = Skia.RuntimeEffect.Make(`
uniform shader page;
half4 main(float2 p) {
  half3 c = page.eval(p).rgb;
  half g = dot(c, half3(0.299, 0.587, 0.114));
  return half4(g, g, g, 1.0);
}`);

// Local adaptive threshold using a precomputed downsampled mean map.
// For dark paper (invert = 1.0), bright writing becomes dark text on a white page.
const bwEffect = Skia.RuntimeEffect.Make(`
uniform shader page;
uniform shader meanMap;
uniform float2 scale;
uniform float invert;
uniform float offset;
uniform float ratio;
half4 main(float2 p) {
  half3 c = page.eval(p).rgb;
  half g = dot(c, half3(0.299, 0.587, 0.114));
  half m = meanMap.eval(p * scale).r;
  half lightInk = max(step(m + offset, g), step(0.75, g));
  half darkInk = max(step(g, m * ratio - offset), step(g, 0.22));
  half isInk = mix(darkInk, lightInk, invert);
  half outV = 1.0 - isInk;
  return half4(outV, outV, outV, 1.0);
}`);

const toShader = (image) =>
  image.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None);

const pixelInfo = (width, height, alphaType) => ({
  width,
  height,
  colorType: ColorType.RGBA_8888,
  alphaType,
});

function renderShader(w, h, shader) {
  const surface = Skia.Surface.MakeOffscreen(w, h);
  if (!surface) {
    throw new Error('Could not create drawing surface for filter.');
  }
  const paint = Skia.Paint();
  paint.setShader(shader);
  surface.getCanvas().drawPaint(paint);
  surface.flush();
  return surface.makeImageSnapshot();
}

function buildLocalMeanMap(source) {
  const longest = Math.max(source.width(), source.height());
  const k = Math.min(1, MEAN_MAP_MAX_SIDE / longest);
  const sw = Math.max(4, Math.round(source.width() * k));
  const sh = Math.max(4, Math.round(source.height() * k));

  const smallSurface = Skia.Surface.MakeOffscreen(sw, sh);
  if (!smallSurface) {
    throw new Error('Could not create small surface for B&W map.');
  }
  smallSurface.getCanvas().drawImageRectOptions(
    source,
    Skia.XYWHRect(0, 0, source.width(), source.height()),
    Skia.XYWHRect(0, 0, sw, sh),
    FilterMode.Linear,
    MipmapMode.None,
    Skia.Paint()
  );
  smallSurface.flush();
  const smallImg = smallSurface.makeImageSnapshot();
  let px = null;
  try {
    px = smallImg.readPixels(0, 0, pixelInfo(sw, sh, AlphaType.Unpremul));
  } finally {
    smallImg.dispose?.();
  }
  if (!px) {
    throw new Error('Could not read pixels for B&W filter.');
  }

  const n = sw * sh;
  const hist = new Uint32Array(256);
  const stride = sw + 1;
  const integral = new Float64Array(stride * (sh + 1));

  for (let y = 0; y < sh; y += 1) {
    let rowSum = 0;
    for (let x = 0; x < sw; x += 1) {
      const i = (y * sw + x) * 4;
      const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const bin = Math.max(0, Math.min(255, Math.round(lum)));
      hist[bin] += 1;
      rowSum += lum;
      integral[(y + 1) * stride + (x + 1)] = integral[y * stride + (x + 1)] + rowSum;
    }
  }

  const percentile = (p) => {
    const target = Math.floor((n - 1) * p);
    let acc = 0;
    for (let v = 0; v < 256; v += 1) {
      acc += hist[v];
      if (acc > target) {
        return v;
      }
    }
    return 255;
  };

  const middle = percentile(0.5);
  const brightest = percentile(0.99);
  const isDarkPaper = middle < 110 && brightest > Math.max(middle * 1.45, middle + 28);

  const radius = Math.max(8, Math.round(Math.max(sw, sh) / 22));
  const bytes = new Uint8Array(n * 4);
  for (let y = 0; y < sh; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(sh - 1, y + radius);
    for (let x = 0; x < sw; x += 1) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(sw - 1, x + radius);
      const sum =
        integral[(y1 + 1) * stride + (x1 + 1)] -
        integral[y0 * stride + (x1 + 1)] -
        integral[(y1 + 1) * stride + x0] +
        integral[y0 * stride + x0];
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const mean = Math.max(0, Math.min(255, Math.round(sum / area)));
      const o = (y * sw + x) * 4;
      bytes[o] = mean;
      bytes[o + 1] = mean;
      bytes[o + 2] = mean;
      bytes[o + 3] = 255;
    }
  }

  const meanImage = Skia.Image.MakeImage(
    pixelInfo(sw, sh, AlphaType.Opaque),
    Skia.Data.fromBytes(bytes),
    sw * 4
  );
  if (!meanImage) {
    throw new Error('Could not create B&W mean map image.');
  }

  return { meanImage, sw, sh, isDarkPaper, middle };
}

/**
 * Applies a filter ("auto", "greyscale", or "bw") directly to an Auto-enhanced base64 JPEG.
 * For "auto", returns the input unchanged without re-compressing it.
 * Inputs: autoBase64 (string), filterId (string).
 * Returns: Promise<string> base64 JPEG without data: prefix.
 */
export async function applyFilterFromBase64(autoBase64, filterId) {
  if (!filterId || filterId === 'auto') {
    return autoBase64;
  }

  let source = null;
  let meanImage = null;
  let result = null;
  try {
    const data = Skia.Data.fromBase64(autoBase64);
    source = Skia.Image.MakeImageFromEncoded(data);
    if (!source) {
      throw new Error('Could not read image for filter.');
    }

    const w = source.width();
    const h = source.height();

    if (filterId === 'greyscale') {
      if (!greyscaleEffect) {
        throw new Error('Greyscale filter failed to load.');
      }
      result = renderShader(w, h, greyscaleEffect.makeShaderWithChildren([], [toShader(source)]));
      return result.encodeToBase64(ImageFormat.JPEG, 92);
    }

    if (filterId === 'bw') {
      if (!bwEffect) {
        throw new Error('Black and white filter failed to load.');
      }
      const mapInfo = buildLocalMeanMap(source);
      meanImage = mapInfo.meanImage;
      const invert = mapInfo.isDarkPaper ? 1.0 : 0.0;
      const offset = mapInfo.isDarkPaper
        ? Math.max(0.06, (mapInfo.middle / 255) * 0.25)
        : 0.035;
      const ratio = 0.90;

      result = renderShader(
        w,
        h,
        bwEffect.makeShaderWithChildren(
          [mapInfo.sw / w, mapInfo.sh / h, invert, offset, ratio],
          [toShader(source), toShader(meanImage)]
        )
      );
      return result.encodeToBase64(ImageFormat.JPEG, 92);
    }

    return autoBase64;
  } finally {
    result?.dispose?.();
    meanImage?.dispose?.();
    source?.dispose?.();
  }
}

/**
 * Generates a filtered page image from the original (or cropped) image URI.
 * Uses the exact same enhanceImage call for preview and PDF so both match.
 * Inputs: uri (string), filterId (string), maxSide (number), cachedAutoBase64 (string | null).
 * Returns: Promise<{ base64: string, autoBase64: string | null }>.
 */
export async function applyFilterToPage(uri, filterId = DEFAULT_FILTER, maxSide, cachedAutoBase64 = null) {
  if (filterId === 'original') {
    const base64 = await enhanceImage(uri, false, maxSide, 'auto');
    return { base64, autoBase64: cachedAutoBase64 };
  }

  if (filterId === 'colour') {
    const base64 = await enhanceImage(uri, true, maxSide, 'colour');
    return { base64, autoBase64: cachedAutoBase64 };
  }

  const autoBase64 = cachedAutoBase64 || (await enhanceImage(uri, true, maxSide, 'auto'));
  if (filterId === 'auto') {
    return { base64: autoBase64, autoBase64 };
  }

  const filtered = await applyFilterFromBase64(autoBase64, filterId);
  return { base64: filtered, autoBase64 };
}
