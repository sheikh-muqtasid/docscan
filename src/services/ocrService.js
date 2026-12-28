// ocrService.js - On-device English OCR (ML Kit v2 Latin bundled) + offline contrast pre-processing
// + reading-order sorting + searchable PDF builder. Never logs document text, paths, or content.

import { NativeModules } from 'react-native';
import { File, Paths } from 'expo-file-system';
import {
  Skia,
  AlphaType,
  ColorType,
  FilterMode,
  ImageFormat,
  MipmapMode,
} from '@shopify/react-native-skia';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  DEFAULT_PAGE_SIZE,
  base64ToBytes,
  computeContainRect,
  computePageDimensions,
} from './pdfService';
import { clamp01 } from './editLayerService';

const { DocScanOcr, DocScanUrduOcr } = NativeModules;

export function isOcrAvailable() {
  return Boolean(DocScanOcr && typeof DocScanOcr.recognizeImage === 'function');
}

export function isUrduOcrAvailable() {
  return Boolean(DocScanUrduOcr && typeof DocScanUrduOcr.recognizeImageUrdu === 'function');
}

/**
 * Offline Urdu OCR (Beta) via Tesseract4Android + bundled urd.traineddata (1.33 MB).
 * Works best on clean printed Naskh/modern Urdu. Check output before official use.
 */
export async function recognizeImageTextUrdu(uri) {
  if (!isUrduOcrAvailable()) {
    throw new Error('Urdu OCR requires the Android native build.');
  }
  const prep = await prepareTempHighContrastForOcr(uri);
  const targetUri = prep?.uri || uri;
  try {
    const result = await DocScanUrduOcr.recognizeImageUrdu(targetUri);
    return {
      text: typeof result?.text === 'string' ? result.text.trim() : '',
      words: Array.isArray(result?.words) ? result.words : [],
      imageWidth: Number(result?.imageWidth) || 0,
      imageHeight: Number(result?.imageHeight) || 0,
      engine: 'tesseract-urd',
    };
  } finally {
    if (prep?.file) {
      try {
        if (prep.file.exists) prep.file.delete();
      } catch {
        // Ignore cleanup error.
      }
    }
  }
}

/**
 * Sorts OCR blocks or words in natural top-to-bottom, left-to-right reading order.
 * Exported for unit testing.
 */
export function sortBlocksInReadingOrder(blocks = []) {
  const valid = (Array.isArray(blocks) ? blocks : []).filter(
    (b) => b && typeof b.text === 'string' && b.text.trim().length > 0
  );
  if (valid.length <= 1) {
    return valid;
  }
  const heights = valid.map((b) => Math.max(8, Number(b.height) || 14)).sort((a, b) => a - b);
  const lineTolerance = Math.max(10, (heights[Math.floor(heights.length / 2)] || 14) * 0.55);

  return [...valid].sort((a, b) => {
    const ay = Number(a.y) || 0;
    const by = Number(b.y) || 0;
    if (Math.abs(ay - by) <= lineTolerance) {
      return (Number(a.x) || 0) - (Number(b.x) || 0);
    }
    return ay - by;
  });
}

/**
 * Creates a temporary high-contrast grayscale copy of an image solely to improve
 * ML Kit accuracy on faint print and neat handwriting. Never alters the saved PDF/JPG.
 */
async function prepareTempHighContrastForOcr(uri) {
  let source = null;
  let scaled = null;
  let outImage = null;
  try {
    const data = await Skia.Data.fromURI(uri);
    source = Skia.Image.MakeImageFromEncoded(data);
    if (!source) {
      return null;
    }
    const origW = source.width();
    const origH = source.height();
    const longest = Math.max(origW, origH);
    // Upscale small images slightly for clearer character edges, cap at 2400 px for low RAM.
    const targetLongest = longest < 1400 ? 1600 : Math.min(2400, longest);
    const scale = targetLongest / Math.max(1, longest);
    const outW = Math.max(1, Math.round(origW * scale));
    const outH = Math.max(1, Math.round(origH * scale));

    const surf = Skia.Surface.MakeOffscreen(outW, outH);
    if (!surf) {
      return null;
    }
    surf.getCanvas().drawImageRectOptions(
      source,
      Skia.XYWHRect(0, 0, origW, origH),
      Skia.XYWHRect(0, 0, outW, outH),
      FilterMode.Linear,
      MipmapMode.Linear,
      Skia.Paint()
    );
    surf.flush();
    scaled = surf.makeImageSnapshot();

    const rgba = scaled.readPixels(0, 0, {
      width: outW,
      height: outH,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Unpremul,
    });
    if (!rgba) {
      return null;
    }

    // Build luminance histogram to stretch contrast gently (keeps pen strokes crisp).
    const hist = new Uint32Array(256);
    const total = outW * outH;
    const step = total > 800000 ? 4 : 1;
    let sampled = 0;
    for (let i = 0; i < total; i += step) {
      const idx = i * 4;
      const lum = Math.min(255, Math.round(0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]));
      hist[lum] += 1;
      sampled += 1;
    }

    const percentile = (p) => {
      const target = sampled * p;
      let acc = 0;
      for (let v = 0; v < 256; v += 1) {
        acc += hist[v];
        if (acc >= target) return v;
      }
      return 255;
    };

    const low = percentile(0.02);
    const high = Math.max(low + 25, percentile(0.88));
    const span = high - low;

    for (let i = 0; i < total; i += 1) {
      const idx = i * 4;
      const lum = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
      // Slight gamma push darkens faint ink while lifting grey paper background to white.
      let norm = Math.max(0, Math.min(1, (lum - low) / span));
      norm = Math.pow(norm, 1.15);
      const v = Math.round(norm * 255);
      rgba[idx] = v;
      rgba[idx + 1] = v;
      rgba[idx + 2] = v;
      rgba[idx + 3] = 255;
    }

    outImage = Skia.Image.MakeImage(
      {
        width: outW,
        height: outH,
        colorType: ColorType.RGBA_8888,
        alphaType: AlphaType.Unpremul,
      },
      Skia.Data.fromBytes(rgba),
      outW * 4
    );
    if (!outImage) {
      return null;
    }

    const b64 = outImage.encodeToBase64(ImageFormat.JPEG, 92);
    const tempFile = new File(Paths.cache, `docscan_ocr_prep_${Date.now()}.jpg`);
    await tempFile.write(b64, { encoding: 'base64' });

    return {
      uri: tempFile.uri,
      file: tempFile,
      origW,
      origH,
      scaleX: origW / outW,
      scaleY: origH / outH,
    };
  } catch {
    return null;
  } finally {
    outImage?.dispose?.();
    scaled?.dispose?.();
    source?.dispose?.();
  }
}

/**
 * Runs bundled offline English OCR on a local image URI.
 * Uses a temporary high-contrast grayscale copy for better accuracy, then scales boxes back
 * to the original image dimensions and cleans up the temp copy immediately.
 */
export async function recognizeImageText(uri) {
  if (!isOcrAvailable()) {
    throw new Error('On-device OCR requires the Android native build.');
  }
  if (typeof uri !== 'string' || !uri.trim()) {
    throw new Error('Missing image URI for OCR.');
  }

  const trimmed = uri.trim();
  const prep = await prepareTempHighContrastForOcr(trimmed);
  try {
    const targetUri = prep?.uri || trimmed;
    const res = await DocScanOcr.recognizeImage(targetUri);
    const sx = prep ? prep.scaleX : 1;
    const sy = prep ? prep.scaleY : 1;

    const rawBlocks = Array.isArray(res?.blocks) ? res.blocks : [];
    const rawWords = Array.isArray(res?.words) ? res.words : [];

    const scaledBlocks = rawBlocks.map((b) => ({
      ...b,
      x: Math.round((Number(b.x) || 0) * sx),
      y: Math.round((Number(b.y) || 0) * sy),
      width: Math.round((Number(b.width) || 0) * sx),
      height: Math.round((Number(b.height) || 0) * sy),
    }));
    const scaledWords = rawWords.map((w) => ({
      ...w,
      x: Math.round((Number(w.x) || 0) * sx),
      y: Math.round((Number(w.y) || 0) * sy),
      width: Math.round((Number(w.width) || 0) * sx),
      height: Math.round((Number(w.height) || 0) * sy),
    }));

    const orderedBlocks = sortBlocksInReadingOrder(scaledBlocks);
    const orderedText =
      orderedBlocks.length > 0
        ? orderedBlocks.map((b) => b.text).join('\n')
        : String(res?.text || '');

    return {
      text: orderedText,
      imageWidth: prep ? prep.origW : Number(res?.imageWidth) || 0,
      imageHeight: prep ? prep.origH : Number(res?.imageHeight) || 0,
      blocks: orderedBlocks,
      words: scaledWords,
    };
  } finally {
    if (prep?.file) {
      try {
        if (prep.file.exists) prep.file.delete();
      } catch {
        // Ignore temp cleanup failure.
      }
    }
  }
}

/**
 * Keeps only characters encodable in PDF StandardFonts.Helvetica (WinAnsi).
 */
export function sanitizeForPdfTextLayer(text) {
  return String(text || '').replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ').trim();
}

/**
 * Removes OCR words whose center falls inside any redaction mask (0..1 normalized coords).
 */
export function filterWordsOutsideMasks(words = [], imgW = 1, imgH = 1, masks = []) {
  if (!Array.isArray(masks) || masks.length === 0) {
    return Array.isArray(words) ? words : [];
  }
  const sw = Math.max(1, imgW);
  const sh = Math.max(1, imgH);
  return (Array.isArray(words) ? words : []).filter((word) => {
    const cx = clamp01(((word.x || 0) + (word.width || 0) / 2) / sw);
    const cy = clamp01(((word.y || 0) + (word.height || 0) / 2) / sh);
    return !masks.some(
      (m) => cx >= m.x && cx <= m.x + m.width && cy >= m.y && cy <= m.y + m.height
    );
  });
}

/**
 * Builds a searchable PDF by drawing an invisible (opacity 0) word-aligned text layer
 * behind the visible page image so the page looks identical while remaining searchable.
 */
export async function buildSearchablePdfBytes({
  pages, // [{ jpgBase64, width, height, words, imageWidth, imageHeight }]
  pageSizeMode = DEFAULT_PAGE_SIZE,
}) {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  for (const item of pages) {
    const bytes = base64ToBytes(item.jpgBase64);
    const embedded = await pdfDoc.embedJpg(bytes);
    const { width: pageW, height: pageH } = computePageDimensions(
      embedded.width,
      embedded.height,
      pageSizeMode
    );
    const page = pdfDoc.addPage([pageW, pageH]);
    page.drawRectangle({ x: 0, y: 0, width: pageW, height: pageH, color: rgb(1, 1, 1) });

    const fit = computeContainRect(embedded.width, embedded.height, pageW, pageH);
    const srcW = Math.max(1, item.imageWidth || embedded.width);
    const srcH = Math.max(1, item.imageHeight || embedded.height);
    const scaleX = fit.width / srcW;
    const scaleY = fit.height / srcH;

    // Place invisible text layer behind the image so visual appearance is 100% unchanged.
    const words = Array.isArray(item.words) ? item.words : [];
    for (const w of words) {
      const safe = sanitizeForPdfTextLayer(w?.text);
      if (!safe) continue;
      const boxH = Math.max(4, (w.height || 10) * scaleY);
      const pdfX = fit.x + (w.x || 0) * scaleX;
      const pdfY = fit.y + fit.height - ((w.y || 0) + (w.height || 10)) * scaleY;
      try {
        page.drawText(safe, {
          x: pdfX,
          y: pdfY,
          size: boxH * 0.85,
          font,
          color: rgb(0, 0, 0),
          opacity: 0,
        });
      } catch {
        // Skip unsupported glyph safely.
      }
    }

    page.drawImage(embedded, fit);
  }

  return pdfDoc.save();
}

export async function createSearchablePdfFile({
  pages,
  pageSizeMode = DEFAULT_PAGE_SIZE,
}) {
  const bytes = await buildSearchablePdfBytes({ pages, pageSizeMode });
  const file = new File(Paths.cache, `docscan_searchable_${Date.now()}.pdf`);
  await file.write(bytes);
  return file.uri;
}
