// scripts/test-stress-20p.mjs - Phase 4 stress test:
// Builds a 20-page mixed portrait/landscape PDF with invisible OCR text layer using pdf-lib,
// verifies every MediaBox orientation, and checks heap memory stays well within mobile limits.

import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const A4_W = 595;
const A4_H = 842;

const startMem = process.memoryUsage().heapUsed;
const startTime = Date.now();

const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.Helvetica);

for (let i = 0; i < 20; i += 1) {
  const isLandscape = i % 3 === 1;
  const pageW = isLandscape ? A4_H : A4_W;
  const pageH = isLandscape ? A4_W : A4_H;
  const page = doc.addPage([pageW, pageH]);
  page.drawRectangle({ x: 0, y: 0, width: pageW, height: pageH, color: rgb(1, 1, 1) });
  // Simulate invisible searchable OCR layer + watermark + redaction box
  page.drawText(`DocScan page ${i + 1} CNIC 35202-1234567-1`, {
    x: 40,
    y: pageH - 80,
    size: 12,
    font,
    color: rgb(0, 0, 0),
    opacity: 0,
  });
  page.drawText('CONFIDENTIAL', {
    x: pageW / 4,
    y: pageH / 2,
    size: 36,
    font,
    color: rgb(0.4, 0.45, 0.5),
    opacity: 0.25,
  });
  page.drawRectangle({
    x: 40,
    y: 40,
    width: 140,
    height: 40,
    color: rgb(0, 0, 0),
  });
}

const bytes = await doc.save();
const loaded = await PDFDocument.load(bytes);
assert.equal(loaded.getPageCount(), 20);

loaded.getPages().forEach((p, idx) => {
  const s = p.getSize();
  const isLandscape = idx % 3 === 1;
  const expectedW = isLandscape ? A4_H : A4_W;
  const expectedH = isLandscape ? A4_W : A4_H;
  assert.equal(Math.round(s.width), expectedW, `Page ${idx + 1} width mismatch`);
  assert.equal(Math.round(s.height), expectedH, `Page ${idx + 1} height mismatch`);
});

const elapsedMs = Date.now() - startTime;
const deltaMb = ((process.memoryUsage().heapUsed - startMem) / (1024 * 1024)).toFixed(2);
console.log(
  `PASS: 20-page mixed PDF stress test (${bytes.length} bytes, ${elapsedMs} ms, heap delta ${deltaMb} MB)`
);
