// editLayerService.js - Pure JS normalized (0..1) edit layer model for Phase 2 PDF tools.
// Coordinates stay relative to the page (0..1) so edits survive resizing and rotation.

export const SIGNATURE_COLORS = [
  { id: 'black', label: 'Black', hex: '#0F172A' },
  { id: 'blue', label: 'Blue', hex: '#1D4ED8' },
];

export const ANNOTATION_COLORS = [
  { id: 'black', label: 'Black', hex: '#0F172A' },
  { id: 'blue', label: 'Blue', hex: '#1D4ED8' },
  { id: 'red', label: 'Red', hex: '#DC2626' },
  { id: 'green', label: 'Green', hex: '#15803D' },
  { id: 'yellow', label: 'Yellow', hex: '#FACC15' },
];

export const DEFAULT_WATERMARK = {
  enabled: false,
  mode: 'normal', // 'normal' | 'traceable'
  text: 'CONFIDENTIAL',
  size: 42, // points relative to 1000px reference side
  color: '#64748B',
  opacity: 0.25,
  angle: -35,
  tiled: true,
  scope: 'all', // 'all' | 'page'
};

export function createEmptyPageEdits() {
  return {
    strokes: [],
    arrows: [],
    texts: [],
    signatures: [],
    masks: [],
  };
}

export function normalizePageEdits(raw) {
  if (!raw || typeof raw !== 'object') {
    return createEmptyPageEdits();
  }
  return {
    strokes: Array.isArray(raw.strokes) ? raw.strokes : [],
    arrows: Array.isArray(raw.arrows) ? raw.arrows : [],
    texts: Array.isArray(raw.texts) ? raw.texts : [],
    signatures: Array.isArray(raw.signatures) ? raw.signatures : [],
    masks: Array.isArray(raw.masks) ? raw.masks : [],
  };
}

export function clonePageEdits(raw) {
  const e = normalizePageEdits(raw);
  return {
    strokes: e.strokes.map((s) => ({
      ...s,
      points: Array.isArray(s.points) ? s.points.map((p) => ({ x: p.x, y: p.y })) : [],
    })),
    arrows: e.arrows.map((a) => ({ ...a })),
    texts: e.texts.map((t) => ({ ...t })),
    signatures: e.signatures.map((sig) => ({ ...sig })),
    masks: e.masks.map((m) => ({ ...m })),
  };
}

export function hasNonMaskEdits(raw) {
  const e = normalizePageEdits(raw);
  return (
    e.strokes.length > 0 ||
    e.arrows.length > 0 ||
    e.texts.length > 0 ||
    e.signatures.length > 0
  );
}

export function hasRedactions(raw) {
  const e = normalizePageEdits(raw);
  return e.masks.length > 0;
}

export function hasVisibleEdits(raw, watermark = null) {
  const e = normalizePageEdits(raw);
  const wmActive = Boolean(watermark?.enabled && (watermark.mode === 'traceable' || String(watermark.text || '').trim()));
  return (
    hasNonMaskEdits(e) ||
    hasRedactions(e) ||
    wmActive
  );
}

export function clamp01(v) {
  if (!Number.isFinite(v)) {
    return 0;
  }
  return Math.max(0, Math.min(1, v));
}

export function isRtlText(text) {
  if (typeof text !== 'string' || !text) {
    return false;
  }
  // Arabic, Arabic Supplement, Extended, Presentation Forms (covers Urdu script).
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
}

function makeEditId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createStroke({
  kind = 'pen', // 'pen' | 'highlighter'
  points = [],
  color = '#1D4ED8',
  thickness = 0.005, // normalized fraction of shortest side
}) {
  return {
    id: makeEditId(kind === 'highlighter' ? 'hl' : 'pen'),
    kind: kind === 'highlighter' ? 'highlighter' : 'pen',
    color,
    thickness: Math.max(0.002, Math.min(0.08, thickness)),
    opacity: kind === 'highlighter' ? 0.34 : 1,
    points: points.map((p) => ({ x: clamp01(p.x), y: clamp01(p.y) })),
  };
}

export function createArrow({
  x1,
  y1,
  x2,
  y2,
  color = '#DC2626',
  thickness = 0.005,
}) {
  return {
    id: makeEditId('arr'),
    x1: clamp01(x1),
    y1: clamp01(y1),
    x2: clamp01(x2),
    y2: clamp01(y2),
    color,
    thickness: Math.max(0.002, Math.min(0.03, thickness)),
  };
}

export function createTextItem({
  text,
  x = 0.15,
  y = 0.15,
  width = 0.45,
  fontSize = 0.032, // fraction of shortest side
  color = '#0F172A',
}) {
  const clean = String(text || '').trim();
  return {
    id: makeEditId('txt'),
    text: clean,
    x: clamp01(x),
    y: clamp01(y),
    width: Math.max(0.12, Math.min(0.95, width)),
    fontSize: Math.max(0.015, Math.min(0.12, fontSize)),
    color,
    rtl: isRtlText(clean),
  };
}

export function createSignaturePlacement({
  signatureId,
  x = 0.55,
  y = 0.72,
  width = 0.28,
  height = 0.11,
  rotation = 0,
  color = '#0F172A',
}) {
  return {
    id: makeEditId('sigp'),
    signatureId,
    x: clamp01(x),
    y: clamp01(y),
    width: Math.max(0.06, Math.min(0.9, width)),
    height: Math.max(0.03, Math.min(0.6, height)),
    rotation: ((Math.round(rotation) % 360) + 360) % 360,
    color,
  };
}

export function createMaskRect({ x, y, width, height }) {
  const left = clamp01(Math.min(x, x + width));
  const top = clamp01(Math.min(y, y + height));
  const right = clamp01(Math.max(x, x + width));
  const bottom = clamp01(Math.max(y, y + height));
  return {
    id: makeEditId('mask'),
    x: left,
    y: top,
    width: Math.max(0.005, right - left),
    height: Math.max(0.005, bottom - top),
  };
}

/**
 * Rotates a normalized point (0..1, 0..1) clockwise by 90-degree increments.
 */
export function rotatePointClockwise90(pt, steps = 1) {
  let x = clamp01(pt.x);
  let y = clamp01(pt.y);
  const count = ((Math.round(steps) % 4) + 4) % 4;
  for (let i = 0; i < count; i += 1) {
    const nx = 1 - y;
    const ny = x;
    x = nx;
    y = ny;
  }
  return { x, y };
}

/**
 * Rotates a normalized axis-aligned rect clockwise by 90-degree increments.
 */
export function rotateRectClockwise90(rect, steps = 1) {
  const p1 = rotatePointClockwise90({ x: rect.x, y: rect.y }, steps);
  const p2 = rotatePointClockwise90({ x: rect.x + rect.width, y: rect.y + rect.height }, steps);
  const left = Math.min(p1.x, p2.x);
  const top = Math.min(p1.y, p2.y);
  return {
    ...rect,
    x: left,
    y: top,
    width: Math.abs(p2.x - p1.x),
    height: Math.abs(p2.y - p1.y),
  };
}

/**
 * Rotates all normalized edits on a page clockwise by deltaDeg (multiple of 90).
 */
export function rotatePageEdits(rawEdits, deltaDeg = 90) {
  const steps = ((Math.round(deltaDeg / 90) % 4) + 4) % 4;
  if (steps === 0) {
    return clonePageEdits(rawEdits);
  }
  const e = normalizePageEdits(rawEdits);
  return {
    strokes: e.strokes.map((s) => ({
      ...s,
      points: s.points.map((p) => rotatePointClockwise90(p, steps)),
    })),
    arrows: e.arrows.map((a) => {
      const start = rotatePointClockwise90({ x: a.x1, y: a.y1 }, steps);
      const end = rotatePointClockwise90({ x: a.x2, y: a.y2 }, steps);
      return { ...a, x1: start.x, y1: start.y, x2: end.x, y2: end.y };
    }),
    texts: e.texts.map((t) => {
      const p = rotatePointClockwise90({ x: t.x, y: t.y }, steps);
      return { ...t, x: p.x, y: p.y };
    }),
    signatures: e.signatures.map((sig) => {
      const rect = rotateRectClockwise90(sig, steps);
      return {
        ...rect,
        rotation: ((sig.rotation || 0) + steps * 90) % 360,
      };
    }),
    masks: e.masks.map((m) => rotateRectClockwise90(m, steps)),
  };
}

/**
 * Formats an export timestamp for traceable watermarks.
 */
export function formatWatermarkTimestamp(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function getShortDocId(docId) {
  const clean = String(docId || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!clean) {
    return 'DOC';
  }
  return clean.slice(-6);
}

/**
 * Builds the text lines for a traceable watermark. Requires both userName and office.
 */
export function buildTraceableWatermarkText({ userName, office, docId, timestamp }) {
  const name = String(userName || '').trim();
  const off = String(office || '').trim();
  const shortId = getShortDocId(docId);
  const ts = timestamp || formatWatermarkTimestamp();
  return `${name} • ${off}\n${ts} • ID:${shortId}`;
}

/**
 * Computes single or tiled watermark anchor positions for a canvas of (w, h).
 */
export function buildWatermarkPlacements(watermark, w, h) {
  if (!watermark?.enabled) {
    return [];
  }
  if (!watermark.tiled) {
    return [{ x: w / 2, y: h / 2 }];
  }
  const cols = watermark.mode === 'traceable' ? 2 : 3;
  const rows = watermark.mode === 'traceable' ? 4 : 4;
  const stepX = w / cols;
  const stepY = h / rows;
  const out = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      out.push({
        x: (c + 0.5) * stepX + (r % 2 === 1 ? stepX * 0.12 : -stepX * 0.08),
        y: (r + 0.5) * stepY,
      });
    }
  }
  return out;
}

/**
 * Converts a normalized mask rectangle to clamped integer pixel bounds for permanent burning.
 */
export function computeExportBurnBounds(mask, imgW, imgH) {
  const x1 = Math.max(0, Math.min(imgW, Math.floor(clamp01(mask.x) * imgW)));
  const y1 = Math.max(0, Math.min(imgH, Math.floor(clamp01(mask.y) * imgH)));
  const x2 = Math.max(x1 + 1, Math.min(imgW, Math.ceil(clamp01(mask.x + mask.width) * imgW)));
  const y2 = Math.max(y1 + 1, Math.min(imgH, Math.ceil(clamp01(mask.y + mask.height) * imgH)));
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

/**
 * Burns black redaction rectangles directly into an RGBA pixel buffer (mutates in place).
 * Exported for pure-Node unit tests proving masked pixels are permanently overwritten.
 */
export function burnMasksIntoRgba(rgba, imgW, imgH, masks = []) {
  for (const mask of masks) {
    const { x, y, width, height } = computeExportBurnBounds(mask, imgW, imgH);
    const maxY = Math.min(imgH, y + height);
    const maxX = Math.min(imgW, x + width);
    for (let py = y; py < maxY; py += 1) {
      const rowOffset = py * imgW * 4;
      for (let px = x; px < maxX; px += 1) {
        const i = rowOffset + px * 4;
        rgba[i] = 0;
        rgba[i + 1] = 0;
        rgba[i + 2] = 0;
        rgba[i + 3] = 255;
      }
    }
  }
  return rgba;
}
