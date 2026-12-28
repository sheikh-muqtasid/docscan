// editRenderService.js - Composites annotations, signatures, RTL/Urdu text, watermarks,
// and permanent pixel redaction masks using Skia offscreen canvases.
// Never modifies enhanceService.js or lightMap.js.

import {
  Skia,
  AlphaType,
  BlendMode,
  ColorType,
  ImageFormat,
  PaintStyle,
  StrokeCap,
  StrokeJoin,
  TextAlign,
  TextDirection,
} from '@shopify/react-native-skia';
import {
  buildTraceableWatermarkText,
  buildWatermarkPlacements,
  computeExportBurnBounds,
  isRtlText,
  normalizePageEdits,
} from './editLayerService';

function hexToRgbaArray(hex, alpha = 1) {
  const clean = String(hex || '#0F172A').replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return [r / 255, g / 255, b / 255, Math.max(0, Math.min(1, alpha))];
}

function makeColorPaint(hex, alpha = 1) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(hex || '#0F172A'));
  if (alpha < 0.999) {
    paint.setAlphaf(Math.max(0, Math.min(1, alpha)));
  }
  return paint;
}

function drawShapedText(canvas, { text, x, y, maxWidth, fontSize, color, opacity = 1, align = 'left' }) {
  const content = String(text || '');
  if (!content.trim()) {
    return;
  }
  const rtl = isRtlText(content);
  try {
    const textAlign =
      align === 'center'
        ? TextAlign.Center
        : rtl
          ? TextAlign.Right
          : TextAlign.Left;
    const safeColor = color || '#0F172A';
    const builder = Skia.ParagraphBuilder.Make({
      textAlign,
      textDirection: rtl ? TextDirection.RTL : TextDirection.LTR,
    });
    builder.pushStyle({
      color: Skia.Color(safeColor),
      fontSize,
      fontFamilies: ['sans-serif', 'Noto Nastaliq Urdu', 'Noto Naskh Arabic'],
    });
    builder.addText(content);
    const paragraph = builder.build();
    paragraph.layout(Math.max(40, maxWidth));
    if (opacity < 0.999) {
      const layerPaint = Skia.Paint();
      layerPaint.setAlphaf(Math.max(0, Math.min(1, opacity)));
      canvas.saveLayer(layerPaint);
      paragraph.paint(canvas, x, y);
      canvas.restore();
    } else {
      paragraph.paint(canvas, x, y);
    }
    paragraph.dispose?.();
    builder.dispose?.();
    return;
  } catch {
    // Fallback to simple Skia text if ParagraphBuilder is unavailable in the runtime.
  }

  try {
    const font = Skia.Font(null, fontSize);
    const paint = makeColorPaint(color, opacity);
    const lines = content.split('\n');
    lines.forEach((line, idx) => {
      canvas.drawText(line, x, y + fontSize * (idx + 1), paint, font);
    });
  } catch {
    // Ignore if font fallback fails.
  }
}

function drawStrokes(canvas, strokes, w, h) {
  const refSide = Math.min(w, h);
  for (const stroke of strokes) {
    const pts = stroke?.points;
    if (!Array.isArray(pts) || pts.length < 1) {
      continue;
    }
    const isHighlighter = stroke.kind === 'highlighter';
    const paint = makeColorPaint(stroke.color || '#1D4ED8', isHighlighter ? 0.34 : 1);
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(Math.max(1.5, (stroke.thickness || 0.005) * refSide));
    paint.setStrokeCap(StrokeCap.Round);
    paint.setStrokeJoin(StrokeJoin.Round);
    if (isHighlighter) {
      paint.setBlendMode(BlendMode.Multiply);
    }

    if (pts.length === 1) {
      const p = pts[0];
      canvas.drawCircle(p.x * w, p.y * h, paint.getStrokeWidth() / 2, makeColorPaint(stroke.color || '#1D4ED8', isHighlighter ? 0.34 : 1));
      continue;
    }

    const builder = Skia.PathBuilder.Make();
    builder.moveTo(pts[0].x * w, pts[0].y * h);
    for (let i = 1; i < pts.length; i += 1) {
      builder.lineTo(pts[i].x * w, pts[i].y * h);
    }
    const path = builder.build();
    canvas.drawPath(path, paint);
    path.dispose?.();
    builder.dispose?.();
  }
}

function drawArrows(canvas, arrows, w, h) {
  const refSide = Math.min(w, h);
  for (const arrow of arrows) {
    const x1 = arrow.x1 * w;
    const y1 = arrow.y1 * h;
    const x2 = arrow.x2 * w;
    const y2 = arrow.y2 * h;
    const strokeW = Math.max(2, (arrow.thickness || 0.005) * refSide);
    const paint = makeColorPaint(arrow.color || '#DC2626', 1);
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(strokeW);
    paint.setStrokeCap(StrokeCap.Round);
    canvas.drawLine(x1, y1, x2, y2, paint);

    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.max(14, strokeW * 4.2);
    const spread = Math.PI / 6;
    const headBuilder = Skia.PathBuilder.Make();
    headBuilder.moveTo(x2, y2);
    headBuilder.lineTo(
      x2 - headLen * Math.cos(angle - spread),
      y2 - headLen * Math.sin(angle - spread)
    );
    headBuilder.lineTo(
      x2 - headLen * Math.cos(angle + spread),
      y2 - headLen * Math.sin(angle + spread)
    );
    headBuilder.close();
    const head = headBuilder.build();
    const fill = makeColorPaint(arrow.color || '#DC2626', 1);
    fill.setStyle(PaintStyle.Fill);
    canvas.drawPath(head, fill);
    head.dispose?.();
    headBuilder.dispose?.();
  }
}

function drawSignatures(canvas, signatures, w, h, signatureImageById = {}) {
  for (const sig of signatures) {
    const b64 = signatureImageById[sig.signatureId];
    if (!b64) {
      continue;
    }
    let img = null;
    try {
      const cleanB64 = b64.startsWith('data:') ? b64.slice(b64.indexOf(',') + 1) : b64;
      img = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBase64(cleanB64));
      if (!img) {
        continue;
      }
      const boxW = Math.max(10, sig.width * w);
      const boxH = Math.max(10, sig.height * h);
      const cx = sig.x * w + boxW / 2;
      const cy = sig.y * h + boxH / 2;

      const iw = img.width();
      const ih = img.height();
      const scale = Math.min(boxW / Math.max(1, iw), boxH / Math.max(1, ih));
      const drawW = iw * scale;
      const drawH = ih * scale;

      const paint = Skia.Paint();
      paint.setAntiAlias(true);
      if (sig.color) {
        const cf = Skia.ColorFilter.MakeBlend(Skia.Color(sig.color), BlendMode.SrcIn);
        paint.setColorFilter(cf);
      }

      canvas.save();
      canvas.translate(cx, cy);
      if (sig.rotation) {
        canvas.rotate(sig.rotation, 0, 0);
      }
      canvas.drawImageRect(
        img,
        Skia.XYWHRect(0, 0, iw, ih),
        Skia.XYWHRect(-drawW / 2, -drawH / 2, drawW, drawH),
        paint
      );
      canvas.restore();
    } catch {
      // Skip invalid signature image without crashing export.
    } finally {
      img?.dispose?.();
    }
  }
}

function drawTextBoxes(canvas, texts, w, h) {
  const refSide = Math.min(w, h);
  for (const item of texts) {
    if (!item?.text) {
      continue;
    }
    drawShapedText(canvas, {
      text: item.text,
      x: item.x * w,
      y: item.y * h,
      maxWidth: Math.max(80, (item.width || 0.45) * w),
      fontSize: Math.max(12, (item.fontSize || 0.032) * refSide),
      color: item.color || '#0F172A',
      opacity: 1,
      align: 'left',
    });
  }
}

function drawWatermark(canvas, watermark, w, h, traceableContext = null) {
  if (!watermark?.enabled) {
    return;
  }
  const isTraceable = watermark.mode === 'traceable';
  const text = isTraceable
    ? buildTraceableWatermarkText({
        userName: traceableContext?.userName || watermark.userName || '',
        office: traceableContext?.office || watermark.office || '',
        docId: traceableContext?.docId || '',
        timestamp: traceableContext?.timestamp,
      })
    : String(watermark.text || '').trim();

  if (!text) {
    return;
  }

  const refScale = Math.max(w, h) / 1000;
  const fontSize = Math.max(14, (watermark.size || (isTraceable ? 24 : 42)) * refScale);
  const opacity = Math.max(0.06, Math.min(0.85, watermark.opacity ?? 0.24));
  const angle = Number.isFinite(watermark.angle) ? watermark.angle : -35;
  const color = watermark.color || '#64748B';
  const boxW = watermark.tiled ? w * 0.48 : w * 0.9;
  const placements = buildWatermarkPlacements(watermark, w, h);

  for (const pos of placements) {
    canvas.save();
    canvas.translate(pos.x, pos.y);
    canvas.rotate(angle, 0, 0);
    drawShapedText(canvas, {
      text,
      x: -boxW / 2,
      y: -fontSize * 0.8,
      maxWidth: boxW,
      fontSize,
      color,
      opacity,
      align: 'center',
    });
    canvas.restore();
  }
}

function drawMasks(canvas, masks, w, h) {
  const blackPaint = makeColorPaint('#000000', 1);
  blackPaint.setStyle(PaintStyle.Fill);
  for (const mask of masks) {
    const rect = computeExportBurnBounds(mask, w, h);
    canvas.drawRect(Skia.XYWHRect(rect.x, rect.y, rect.width, rect.height), blackPaint);
  }
}

/**
 * Renders a page image with all edits, signatures, Urdu/RTL text, watermark, and optional
 * permanent black redaction masks burned into full-resolution JPEG bytes.
 */
export async function renderPageWithEditsToJpegBase64({
  sourceBase64,
  sourceUri,
  edits,
  watermark = null,
  traceableContext = null,
  signatureImageById = {},
  burnMasks = true,
  quality = 90,
}) {
  let baseImage = null;
  let snapshot = null;
  try {
    let data;
    if (sourceBase64) {
      const clean = sourceBase64.startsWith('data:')
        ? sourceBase64.slice(sourceBase64.indexOf(',') + 1)
        : sourceBase64;
      data = Skia.Data.fromBase64(clean);
    } else if (sourceUri) {
      data = await Skia.Data.fromURI(sourceUri);
    } else {
      throw new Error('Missing source image for rendering.');
    }

    baseImage = Skia.Image.MakeImageFromEncoded(data);
    if (!baseImage) {
      throw new Error('Could not decode page image.');
    }

    const w = baseImage.width();
    const h = baseImage.height();
    const surface = Skia.Surface.MakeOffscreen(w, h);
    if (!surface) {
      throw new Error('Could not allocate rendering surface.');
    }
    const canvas = surface.getCanvas();
    canvas.drawImage(baseImage, 0, 0);

    const normalized = normalizePageEdits(edits);
    drawStrokes(canvas, normalized.strokes, w, h);
    drawArrows(canvas, normalized.arrows, w, h);
    drawSignatures(canvas, normalized.signatures, w, h, signatureImageById);
    drawTextBoxes(canvas, normalized.texts, w, h);
    drawWatermark(canvas, watermark, w, h, traceableContext);
    if (burnMasks && normalized.masks.length > 0) {
      drawMasks(canvas, normalized.masks, w, h);
    }

    surface.flush();
    snapshot = surface.makeImageSnapshot();
    const outBase64 = snapshot.encodeToBase64(ImageFormat.JPEG, quality);
    return { base64: outBase64, width: w, height: h };
  } finally {
    snapshot?.dispose?.();
    baseImage?.dispose?.();
  }
}

/**
 * Removes white/near-white background from a photographed signature and trims empty margins.
 * Returns a transparent PNG base64 string (without data: prefix).
 */
export async function removeWhiteBackgroundToPngBase64(sourceUri, maxSide = 900) {
  let source = null;
  let scaled = null;
  let outImage = null;
  try {
    const data = await Skia.Data.fromURI(sourceUri);
    source = Skia.Image.MakeImageFromEncoded(data);
    if (!source) {
      throw new Error('Could not read signature image.');
    }
    const sw = source.width();
    const sh = source.height();
    const scale = Math.min(1, maxSide / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));

    const surf = Skia.Surface.MakeOffscreen(w, h);
    if (!surf) {
      throw new Error('Could not allocate image surface.');
    }
    surf.getCanvas().drawImageRect(
      source,
      Skia.XYWHRect(0, 0, sw, sh),
      Skia.XYWHRect(0, 0, w, h),
      Skia.Paint()
    );
    surf.flush();
    scaled = surf.makeImageSnapshot();
    const rgba = scaled.readPixels(0, 0, {
      width: w,
      height: h,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Unpremul,
    });
    if (!rgba) {
      throw new Error('Could not read signature pixels.');
    }

    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    let foundInk = false;

    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        const r = rgba[i];
        const g = rgba[i + 1];
        const b = rgba[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum >= 215) {
          rgba[i] = 0;
          rgba[i + 1] = 0;
          rgba[i + 2] = 0;
          rgba[i + 3] = 0;
        } else {
          // Soft ramp for anti-aliased edges; tint ink dark so colour blending stays crisp.
          const alpha = lum <= 135 ? 255 : Math.round(((215 - lum) / 80) * 255);
          rgba[i] = 15;
          rgba[i + 1] = 23;
          rgba[i + 2] = 42;
          rgba[i + 3] = alpha;
          if (alpha > 40) {
            foundInk = true;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
    }

    if (!foundInk) {
      throw new Error('No clear signature strokes found. Use dark ink on plain white paper.');
    }

    const pad = 12;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(w - 1, maxX + pad);
    maxY = Math.min(h - 1, maxY + pad);
    const cropW = Math.max(1, maxX - minX + 1);
    const cropH = Math.max(1, maxY - minY + 1);

    const cropped = new Uint8Array(cropW * cropH * 4);
    for (let cy = 0; cy < cropH; cy += 1) {
      const srcStart = ((minY + cy) * w + minX) * 4;
      cropped.set(rgba.subarray(srcStart, srcStart + cropW * 4), cy * cropW * 4);
    }

    outImage = Skia.Image.MakeImage(
      {
        width: cropW,
        height: cropH,
        colorType: ColorType.RGBA_8888,
        alphaType: AlphaType.Unpremul,
      },
      Skia.Data.fromBytes(cropped),
      cropW * 4
    );
    if (!outImage) {
      throw new Error('Could not build transparent signature image.');
    }
    return {
      pngBase64: outImage.encodeToBase64(ImageFormat.PNG, 100),
      aspectRatio: cropW / cropH,
    };
  } finally {
    outImage?.dispose?.();
    scaled?.dispose?.();
    source?.dispose?.();
  }
}

/**
 * Renders finger-drawn signature strokes onto a cropped transparent PNG.
 */
export function strokesToSignaturePngBase64(strokes, canvasW = 600, canvasH = 240) {
  let snapshot = null;
  try {
    const surface = Skia.Surface.MakeOffscreen(canvasW, canvasH);
    if (!surface) {
      throw new Error('Could not allocate signature canvas.');
    }
    const canvas = surface.getCanvas();
    const paint = makeColorPaint('#0F172A', 1);
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(6);
    paint.setStrokeCap(StrokeCap.Round);
    paint.setStrokeJoin(StrokeJoin.Round);

    let hasAny = false;
    for (const s of strokes) {
      if (!Array.isArray(s?.points) || s.points.length < 2) {
        continue;
      }
      hasAny = true;
      const builder = Skia.PathBuilder.Make();
      builder.moveTo(s.points[0].x * canvasW, s.points[0].y * canvasH);
      for (let i = 1; i < s.points.length; i += 1) {
        builder.lineTo(s.points[i].x * canvasW, s.points[i].y * canvasH);
      }
      const path = builder.build();
      canvas.drawPath(path, paint);
      path.dispose?.();
      builder.dispose?.();
    }
    if (!hasAny) {
      throw new Error('Draw your signature first.');
    }

    surface.flush();
    snapshot = surface.makeImageSnapshot();
    return {
      pngBase64: snapshot.encodeToBase64(ImageFormat.PNG, 100),
      aspectRatio: canvasW / canvasH,
    };
  } finally {
    snapshot?.dispose?.();
  }
}
