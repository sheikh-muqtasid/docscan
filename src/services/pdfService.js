// pdfService.js - Builds multi-page PDFs with per-page orientation and exact real sizes using pdf-lib.
// Replaces HTML printing so mixed portrait/landscape A4 pages keep their own dimensions.
// Processes pages one at a time, never stretches images, and never touches enhanceService.js / lightMap.js.

import { File, Paths } from 'expo-file-system';
import { PDFDocument, rgb } from 'pdf-lib';
import {
  Skia,
  FilterMode,
  MipmapMode,
  ImageFormat,
} from '@shopify/react-native-skia';
import {
  applyCropToTempFile,
  cleanupTempCrop,
  rotateBase64Image,
} from './cropService';
import { DEFAULT_FILTER, applyFilterToPage } from './filterService';
import { enhanceImage } from './enhanceService';
import { hasVisibleEdits } from './editLayerService';
import { renderPageWithEditsToJpegBase64 } from './editRenderService';

export const A4_WIDTH_PT = 595;
export const A4_HEIGHT_PT = 842;
const PT_PER_MM_X = A4_WIDTH_PT / 210;
const PT_PER_MM_Y = A4_HEIGHT_PT / 297;

// Real physical sizes on A4 paper (never stretched).
const CNIC_WIDTH_PT = 85.6 * PT_PER_MM_X;
const CNIC_HEIGHT_PT = 54 * PT_PER_MM_Y;
const CNIC_GAP_PT = 28;
const PASSPORT_WIDTH_PT = 125 * PT_PER_MM_X;
const PASSPORT_HEIGHT_PT = 88 * PT_PER_MM_Y;

export const PAGE_SIZE_OPTIONS = [
  { id: 'auto_a4', label: 'Auto A4' },
  { id: 'fit_to_scan', label: 'Fit to scan' },
  { id: 'a4_portrait', label: 'A4 portrait' },
];

export const DEFAULT_PAGE_SIZE = 'auto_a4';

export const FILE_SIZE_PRESETS = [
  { id: 'small', label: 'Small', maxSide: 1200, quality: 68, approxBytesPerPage: 160 * 1024 },
  { id: 'medium', label: 'Medium', maxSide: 1800, quality: 82, approxBytesPerPage: 420 * 1024 },
  { id: 'best', label: 'Best', maxSide: 2400, quality: 92, approxBytesPerPage: 1050 * 1024 },
];

export const DEFAULT_FILE_SIZE = 'medium';

export function getFileSizePreset(presetId) {
  return (
    FILE_SIZE_PRESETS.find((preset) => preset.id === presetId) ||
    FILE_SIZE_PRESETS.find((preset) => preset.id === DEFAULT_FILE_SIZE)
  );
}

/**
 * Computes PDF page dimensions (in points) from the final image pixel dimensions.
 */
export function computePageDimensions(imgW, imgH, pageSizeMode = DEFAULT_PAGE_SIZE) {
  const safeW = Math.max(1, imgW || A4_WIDTH_PT);
  const safeH = Math.max(1, imgH || A4_HEIGHT_PT);
  const isLandscape = safeW > safeH;

  if (pageSizeMode === 'a4_portrait') {
    return { width: A4_WIDTH_PT, height: A4_HEIGHT_PT };
  }
  if (pageSizeMode === 'fit_to_scan') {
    const scale = A4_HEIGHT_PT / Math.max(safeW, safeH);
    return {
      width: Math.max(72, Math.round(safeW * scale)),
      height: Math.max(72, Math.round(safeH * scale)),
    };
  }
  // auto_a4 (default): portrait or landscape A4 per page.
  return isLandscape
    ? { width: A4_HEIGHT_PT, height: A4_WIDTH_PT }
    : { width: A4_WIDTH_PT, height: A4_HEIGHT_PT };
}

/**
 * Scales an image proportionally to fit centred inside a box (never stretches).
 */
export function computeContainRect(imgW, imgH, boxW, boxH) {
  const safeW = Math.max(1, imgW);
  const safeH = Math.max(1, imgH);
  const scale = Math.min(boxW / safeW, boxH / safeH);
  const width = safeW * scale;
  const height = safeH * scale;
  return {
    x: (boxW - width) / 2,
    y: (boxH - height) / 2,
    width,
    height,
  };
}

export function estimatePdfSizeBytes({
  pageCount = 1,
  presetId = DEFAULT_FILE_SIZE,
  previewBase64Lengths = [],
}) {
  const preset = getFileSizePreset(presetId);
  const safeCount = Math.max(1, Math.floor(pageCount));
  const validLengths = previewBase64Lengths.filter((len) => typeof len === 'number' && len > 0);

  if (validLengths.length === 0) {
    return safeCount * preset.approxBytesPerPage + 24 * 1024;
  }

  const avgPreviewBytes =
    validLengths.reduce((sum, len) => sum + (len * 3) / 4, 0) / validLengths.length;
  const scaleFactor = preset.id === 'small' ? 0.58 : preset.id === 'medium' ? 1.45 : 3.2;
  const perPage = Math.max(45 * 1024, avgPreviewBytes * scaleFactor);
  return Math.round(safeCount * perPage + 24 * 1024);
}

// Pure JS base64 -> Uint8Array (safe in Hermes and Node without Buffer/atob).
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = new Uint8Array(256);
B64_LOOKUP.fill(255);
for (let i = 0; i < B64_CHARS.length; i += 1) {
  B64_LOOKUP[B64_CHARS.charCodeAt(i)] = i;
}

export function base64ToBytes(rawBase64) {
  const clean = String(rawBase64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
  let pad = 0;
  if (clean.endsWith('==')) pad = 2;
  else if (clean.endsWith('=')) pad = 1;
  const outLen = Math.floor((clean.length * 3) / 4) - pad;
  const out = new Uint8Array(Math.max(0, outLen));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64_LOOKUP[clean.charCodeAt(i)];
    const b = B64_LOOKUP[clean.charCodeAt(i + 1)];
    const c = B64_LOOKUP[clean.charCodeAt(i + 2)];
    const d = B64_LOOKUP[clean.charCodeAt(i + 3)];
    if (o < outLen) out[o++] = (a << 2) | (b >> 4);
    if (o < outLen && c !== 255) out[o++] = ((b & 0x0f) << 4) | (c >> 2);
    if (o < outLen && d !== 255) out[o++] = ((c & 0x03) << 6) | d;
  }
  return out;
}

function isJpegBytes(bytes) {
  return bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

function isPngBytes(bytes) {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  );
}

async function embedImageBytes(pdfDoc, bytes) {
  if (isJpegBytes(bytes)) {
    return pdfDoc.embedJpg(bytes);
  }
  if (isPngBytes(bytes)) {
    return pdfDoc.embedPng(bytes);
  }
  // Convert uncommon formats (e.g. WebP/HEIC fallback) to JPEG via Skia.
  let img = null;
  let jpgB64 = null;
  try {
    img = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBytes(bytes));
    if (!img) {
      throw new Error('Could not decode image for PDF.');
    }
    jpgB64 = img.encodeToBase64(ImageFormat.JPEG, 92);
  } finally {
    img?.dispose?.();
  }
  return pdfDoc.embedJpg(base64ToBytes(jpgB64));
}

function addFittedImagePage(pdfDoc, embeddedImage, pageSizeMode = DEFAULT_PAGE_SIZE) {
  const { width: pageW, height: pageH } = computePageDimensions(
    embeddedImage.width,
    embeddedImage.height,
    pageSizeMode
  );
  const page = pdfDoc.addPage([pageW, pageH]);
  page.drawRectangle({ x: 0, y: 0, width: pageW, height: pageH, color: rgb(1, 1, 1) });
  const rect = computeContainRect(embeddedImage.width, embeddedImage.height, pageW, pageH);
  page.drawImage(embeddedImage, rect);
}

function applySizePreset(base64Jpeg, preset) {
  if (!preset || preset.id === 'best') {
    return base64Jpeg;
  }
  let source = null;
  let snapshot = null;
  try {
    const data = Skia.Data.fromBase64(base64Jpeg);
    source = Skia.Image.MakeImageFromEncoded(data);
    if (!source) {
      return base64Jpeg;
    }
    const w = source.width();
    const h = source.height();
    const longest = Math.max(w, h);
    const scale = Math.min(1, preset.maxSide / longest);
    const outW = Math.max(1, Math.round(w * scale));
    const outH = Math.max(1, Math.round(h * scale));

    const surface = Skia.Surface.MakeOffscreen(outW, outH);
    if (!surface) {
      return base64Jpeg;
    }
    surface.getCanvas().drawImageRectOptions(
      source,
      Skia.XYWHRect(0, 0, w, h),
      Skia.XYWHRect(0, 0, outW, outH),
      FilterMode.Linear,
      MipmapMode.Linear,
      Skia.Paint()
    );
    surface.flush();
    snapshot = surface.makeImageSnapshot();
    return snapshot.encodeToBase64(ImageFormat.JPEG, preset.quality);
  } catch {
    return base64Jpeg;
  } finally {
    snapshot?.dispose?.();
    source?.dispose?.();
  }
}

async function processPageToImageBase64({
  uri,
  cropCorners = null,
  filter = DEFAULT_FILTER,
  rotation = 0,
  preset,
}) {
  const normalizedRotation = ((Math.round(rotation) % 360) + 360) % 360;
  let cropResult = null;
  try {
    cropResult = await applyCropToTempFile(uri, cropCorners);
    const enhanceMaxSide = preset.id === 'best' ? 2400 : Math.max(1600, preset.maxSide);
    const { base64 } = await applyFilterToPage(cropResult.uri, filter, enhanceMaxSide, null);
    const rotated =
      normalizedRotation !== 0 ? rotateBase64Image(base64, normalizedRotation) : base64;
    const finalBase64 = applySizePreset(rotated, preset);
    return { base64: finalBase64, isJpeg: true, usedFallback: false };
  } catch {
    const fallbackUri = cropResult?.uri || uri;
    const originalFile = new File(fallbackUri);
    const originalBase64 = await originalFile.base64();
    if (!originalBase64) {
      throw new Error('Could not read the scanned image.');
    }
    if (normalizedRotation !== 0) {
      try {
        const rotatedJpeg = rotateBase64Image(originalBase64, normalizedRotation);
        const finalJpeg = applySizePreset(rotatedJpeg, preset);
        return { base64: finalJpeg, isJpeg: true, usedFallback: true };
      } catch {
        // Fall through to unrotated bytes.
      }
    }
    const bytes = base64ToBytes(originalBase64);
    return { base64: originalBase64, isJpeg: isJpegBytes(bytes), usedFallback: true };
  } finally {
    cleanupTempCrop(cropResult);
  }
}

async function processSingleCardSide(uri, enhanced, preset, rotation = 0) {
  const normalizedRotation = ((Math.round(rotation) % 360) + 360) % 360;
  try {
    const enhanceMaxSide = preset.id === 'best' ? 2400 : Math.max(1600, preset.maxSide);
    let base64Jpeg = await enhanceImage(uri, enhanced, enhanceMaxSide, 'colour');
    if (normalizedRotation !== 0) {
      base64Jpeg = rotateBase64Image(base64Jpeg, normalizedRotation);
    }
    base64Jpeg = applySizePreset(base64Jpeg, preset);
    return { base64: base64Jpeg, isJpeg: true, usedFallback: false };
  } catch {
    const originalFile = new File(uri);
    const originalBase64 = await originalFile.base64();
    if (!originalBase64) {
      throw new Error('Could not read the scanned image.');
    }
    const bytes = base64ToBytes(originalBase64);
    return { base64: originalBase64, isJpeg: isJpegBytes(bytes), usedFallback: true };
  }
}

async function writeTempJpg(base64Jpeg, prefix, index) {
  if (!base64Jpeg) {
    return null;
  }
  const file = new File(Paths.cache, `docscan_tmp_${prefix}_${Date.now()}_${index}.jpg`);
  await file.write(base64Jpeg, { encoding: 'base64' });
  return file.uri;
}

async function writeTempPdf(pdfDoc, prefix) {
  const pdfBytes = await pdfDoc.save();
  const file = new File(Paths.cache, `docscan_tmp_${prefix}_${Date.now()}.pdf`);
  await file.write(pdfBytes);
  return file.uri;
}

/**
 * Verifies a PDF file exists, is non-empty, and starts with the "%PDF-" header bytes.
 */
export async function verifyPdfFile(uri) {
  if (typeof uri !== 'string' || !uri.trim()) {
    return false;
  }
  try {
    const file = new File(uri);
    if (!file.exists || file.size < 16) {
      return false;
    }
    const bytes = await file.bytes();
    return (
      bytes.length >= 5 &&
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    );
  } catch {
    return false;
  }
}

/**
 * Builds a single A4 PDF with CNIC front above back at exact real size (85.6 x 54 mm).
 */
export async function createIdCardPdf({
  frontUri,
  backUri,
  enhanced = true,
  fileSizePreset = DEFAULT_FILE_SIZE,
  onProgress,
}) {
  if (typeof frontUri !== 'string' || !frontUri.trim()) {
    throw new Error('Missing front image for ID card PDF.');
  }
  if (typeof backUri !== 'string' || !backUri.trim()) {
    throw new Error('Missing back image for ID card PDF.');
  }

  const preset = getFileSizePreset(fileSizePreset);
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
  page.drawRectangle({ x: 0, y: 0, width: A4_WIDTH_PT, height: A4_HEIGHT_PT, color: rgb(1, 1, 1) });

  const totalH = CNIC_HEIGHT_PT * 2 + CNIC_GAP_PT;
  const bottomY = (A4_HEIGHT_PT - totalH) / 2;
  const topBoxY = bottomY + CNIC_HEIGHT_PT + CNIC_GAP_PT;
  const boxX = (A4_WIDTH_PT - CNIC_WIDTH_PT) / 2;

  let fallbackCount = 0;
  const pageJpgUris = [];

  onProgress?.(`${enhanced ? 'Enhancing' : 'Preparing'} front side...`);
  await new Promise((resolve) => setTimeout(resolve, 16));
  const front = await processSingleCardSide(frontUri, enhanced, preset, 0);
  if (front.usedFallback) fallbackCount += 1;
  const frontImg = await embedImageBytes(pdfDoc, base64ToBytes(front.base64));
  const frontFit = computeContainRect(frontImg.width, frontImg.height, CNIC_WIDTH_PT, CNIC_HEIGHT_PT);
  page.drawImage(frontImg, {
    x: boxX + frontFit.x,
    y: topBoxY + frontFit.y,
    width: frontFit.width,
    height: frontFit.height,
  });
  if (front.isJpeg) {
    const uri = await writeTempJpg(front.base64, 'id_front', 1);
    if (uri) pageJpgUris.push(uri);
  }

  onProgress?.(`${enhanced ? 'Enhancing' : 'Preparing'} back side...`);
  await new Promise((resolve) => setTimeout(resolve, 16));
  const back = await processSingleCardSide(backUri, enhanced, preset, 0);
  if (back.usedFallback) fallbackCount += 1;
  const backImg = await embedImageBytes(pdfDoc, base64ToBytes(back.base64));
  const backFit = computeContainRect(backImg.width, backImg.height, CNIC_WIDTH_PT, CNIC_HEIGHT_PT);
  page.drawImage(backImg, {
    x: boxX + backFit.x,
    y: bottomY + backFit.y,
    width: backFit.width,
    height: backFit.height,
  });
  if (back.isJpeg) {
    const uri = await writeTempJpg(back.base64, 'id_back', 2);
    if (uri) pageJpgUris.push(uri);
  }

  const pdfUri = await writeTempPdf(pdfDoc, 'cnic');
  return { pdfUri, pageCount: 1, fallbackCount, pageJpgUris };
}

/**
 * Builds a single A4 PDF containing the open Passport photo page at real size (125 x 88 mm).
 */
export async function createPassportPdf({
  pages = null,
  pageUri,
  cropCorners = null,
  filter = null,
  rotation = 0,
  enhanced = true,
  pageEdits = null,
  watermark = null,
  traceableContext = null,
  signatureImageById = {},
  fileSizePreset = DEFAULT_FILE_SIZE,
  onProgress,
}) {
  const inputPages =
    Array.isArray(pages) && pages.length > 0
      ? pages
      : [
          {
            uri: pageUri,
            cropCorners,
            filter,
            rotation,
            enhanced,
            edits: pageEdits,
          },
        ];

  if (inputPages.some((p) => typeof p?.uri !== 'string' || !p.uri.trim())) {
    throw new Error('Missing image for Passport PDF.');
  }

  const preset = getFileSizePreset(fileSizePreset);
  const pdfDoc = await PDFDocument.create();
  const pageJpgUris = [];
  let fallbackCount = 0;

  for (let idx = 0; idx < inputPages.length; idx += 1) {
    const item = inputPages[idx];
    const page = pdfDoc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
    page.drawRectangle({ x: 0, y: 0, width: A4_WIDTH_PT, height: A4_HEIGHT_PT, color: rgb(1, 1, 1) });

    const resolvedFilter = item.filter || (item.enhanced !== false ? 'colour' : 'original');
    const itemRotation = item.rotation || 0;
    onProgress?.(
      inputPages.length > 1
        ? `${resolvedFilter === 'original' ? 'Preparing' : 'Enhancing'} passport page ${idx + 1} of ${inputPages.length}...`
        : `${resolvedFilter === 'original' ? 'Preparing' : 'Enhancing'} passport page...`
    );
    await new Promise((resolve) => setTimeout(resolve, 16));

    let processed;
    if (item.cropCorners || resolvedFilter !== 'colour') {
      processed = await processPageToImageBase64({
        uri: item.uri,
        cropCorners: item.cropCorners || null,
        filter: resolvedFilter,
        rotation: itemRotation,
        preset,
      });
    } else {
      processed = await processSingleCardSide(item.uri, resolvedFilter !== 'original', preset, itemRotation);
    }
    if (processed.usedFallback) fallbackCount += 1;

    let finalBase64 = processed.base64;
    let finalIsJpeg = processed.isJpeg;
    const pageWatermark =
      watermark?.enabled && (watermark.scope !== 'page' || (watermark.targetPageIndex ?? 0) === idx)
        ? watermark
        : null;
    if (hasVisibleEdits(item.edits || null, pageWatermark)) {
      const rendered = await renderPageWithEditsToJpegBase64({
        sourceBase64: processed.base64,
        edits: item.edits || null,
        watermark: pageWatermark,
        traceableContext,
        signatureImageById,
        burnMasks: true,
        quality: preset.quality,
      });
      finalBase64 = rendered.base64;
      finalIsJpeg = true;
    }

    const img = await embedImageBytes(pdfDoc, base64ToBytes(finalBase64));
    const fit = computeContainRect(img.width, img.height, PASSPORT_WIDTH_PT, PASSPORT_HEIGHT_PT);
    page.drawImage(img, {
      x: (A4_WIDTH_PT - PASSPORT_WIDTH_PT) / 2 + fit.x,
      y: (A4_HEIGHT_PT - PASSPORT_HEIGHT_PT) / 2 + fit.y,
      width: fit.width,
      height: fit.height,
    });

    if (finalIsJpeg) {
      const jpgUri = await writeTempJpg(finalBase64, 'passport', idx + 1);
      if (jpgUri) pageJpgUris.push(jpgUri);
    }
  }

  const pdfUri = await writeTempPdf(pdfDoc, 'passport');
  return {
    pdfUri,
    pageCount: inputPages.length,
    fallbackCount,
    pageJpgUris,
  };
}

/**
 * Shared PDF builder for creating a document from scanned/edited pages (one page at a time).
 * Supports per-page orientation via pdf-lib ("auto_a4", "fit_to_scan", "a4_portrait").
 */
export async function createPdfFromPages({
  pages,
  enhancedByPage,
  filtersByPage,
  cropsByPage,
  rotationsByPage,
  pageEditsByPage,
  watermark = null,
  traceableContext = null,
  signatureImageById = {},
  fileSizePreset = DEFAULT_FILE_SIZE,
  pageSizeMode = DEFAULT_PAGE_SIZE,
  onProgress,
}) {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error('No pages provided to create PDF.');
  }

  const preset = getFileSizePreset(fileSizePreset);
  const pdfDoc = await PDFDocument.create();
  const pageJpgUris = [];
  let fallbackCount = 0;

  for (let index = 0; index < pages.length; index += 1) {
    const page = pages[index];
    const uri = page?.originalUri || page?.uri;
    if (typeof uri !== 'string' || !uri.trim()) {
      throw new Error(`Missing image for page ${index + 1}.`);
    }

    const legacyEnhanced = enhancedByPage?.[index] !== false;
    const filter =
      filtersByPage?.[index] || page?.filter || (legacyEnhanced ? DEFAULT_FILTER : 'original');
    const cropCorners = cropsByPage?.[index] ?? page?.cropCorners ?? null;
    const rotation = rotationsByPage?.[index] ?? page?.rotation ?? 0;

    onProgress?.(index + 1, pages.length);
    await new Promise((resolve) => setTimeout(resolve, 16));

    const processed = await processPageToImageBase64({
      uri,
      cropCorners,
      filter,
      rotation,
      preset,
    });
    if (processed.usedFallback) {
      fallbackCount += 1;
    }

    const pageEdits = pageEditsByPage?.[index] ?? page?.edits ?? null;
    const pageWatermark =
      watermark?.enabled && (watermark.scope !== 'page' || watermark.targetPageIndex === index)
        ? watermark
        : null;

    let finalBase64 = processed.base64;
    let finalIsJpeg = processed.isJpeg;
    if (hasVisibleEdits(pageEdits, pageWatermark)) {
      const rendered = await renderPageWithEditsToJpegBase64({
        sourceBase64: processed.base64,
        edits: pageEdits,
        watermark: pageWatermark,
        traceableContext,
        signatureImageById,
        burnMasks: true,
        quality: preset.quality,
      });
      finalBase64 = rendered.base64;
      finalIsJpeg = true;
    }

    const embedded = await embedImageBytes(pdfDoc, base64ToBytes(finalBase64));
    addFittedImagePage(pdfDoc, embedded, pageSizeMode);

    if (finalIsJpeg) {
      const jpgUri = await writeTempJpg(finalBase64, 'page', index + 1);
      if (jpgUri) pageJpgUris.push(jpgUri);
    }
  }

  const pdfUri = await writeTempPdf(pdfDoc, 'doc');
  return {
    pdfUri,
    pageCount: pages.length,
    fallbackCount,
    pageJpgUris,
  };
}

/**
 * Rebuilds a saved document's PDF from arranged pages using the exact same pdf-lib builder.
 * Existing saved JPGs are never re-enhanced (only rotated if the user rotated them).
 * Optional edits/watermark/redaction masks are burned into the exported pixels directly.
 */
export async function rebuildPdfFromArrangedPages({
  pages,
  pageEditsByPage,
  watermark = null,
  traceableContext = null,
  signatureImageById = {},
  pageSizeMode = DEFAULT_PAGE_SIZE,
  onProgress,
}) {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error('Document must have at least one page.');
  }

  const pdfDoc = await PDFDocument.create();
  const pageJpgUris = [];
  let fallbackCount = 0;

  for (let index = 0; index < pages.length; index += 1) {
    const page = pages[index];
    const uri = page?.originalUri || page?.uri;
    if (typeof uri !== 'string' || !uri.trim()) {
      throw new Error(`Missing image for page ${index + 1}.`);
    }
    const rotation = ((Math.round(page?.rotation ?? 0) % 360) + 360) % 360;

    onProgress?.(index + 1, pages.length);
    await new Promise((resolve) => setTimeout(resolve, 16));

    let jpgBase64 = null;
    if (page?.isSavedJpg) {
      const savedFile = new File(uri);
      const rawBase64 = await savedFile.base64();
      if (!rawBase64) {
        throw new Error(`Could not read page ${index + 1}.`);
      }
      jpgBase64 = rotation !== 0 ? rotateBase64Image(rawBase64, rotation) : rawBase64;
    } else {
      const processed = await processPageToImageBase64({
        uri,
        cropCorners: page?.cropCorners ?? null,
        filter: page?.filter || DEFAULT_FILTER,
        rotation,
        preset: getFileSizePreset('best'),
      });
      if (processed.usedFallback) fallbackCount += 1;
      jpgBase64 = processed.base64;
    }

    const pageEdits = pageEditsByPage?.[index] ?? page?.edits ?? null;
    const pageWatermark =
      watermark?.enabled && (watermark.scope !== 'page' || watermark.targetPageIndex === index)
        ? watermark
        : null;

    if (hasVisibleEdits(pageEdits, pageWatermark)) {
      const rendered = await renderPageWithEditsToJpegBase64({
        sourceBase64: jpgBase64,
        edits: pageEdits,
        watermark: pageWatermark,
        traceableContext,
        signatureImageById,
        burnMasks: true,
        quality: 90,
      });
      jpgBase64 = rendered.base64;
    }

    const bytes = base64ToBytes(jpgBase64);
    const embedded = await embedImageBytes(pdfDoc, bytes);
    addFittedImagePage(pdfDoc, embedded, pageSizeMode);

    const jpgUri = await writeTempJpg(jpgBase64, 'arranged', index + 1);
    if (jpgUri) pageJpgUris.push(jpgUri);
  }

  const tempPdfUri = await writeTempPdf(pdfDoc, 'arranged');
  const isValid = await verifyPdfFile(tempPdfUri);
  if (!isValid) {
    for (const jpgUri of pageJpgUris) {
      try {
        const f = new File(jpgUri);
        if (f.exists) f.delete();
      } catch {
        // Ignore cleanup failure.
      }
    }
    throw new Error('The updated PDF could not be verified. Your original document was kept.');
  }

  return {
    tempPdfUri,
    pageJpgUris,
    pageCount: pages.length,
    fallbackCount,
  };
}
