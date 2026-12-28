// scripts/test-phase2.mjs - Unit tests for Phase 2 edit layers, RTL/Urdu detection,
// rotation survival, traceable watermark, and permanent pixel redaction.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docscan-p2-test-'));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}\n  ${err.message}`);
  }
}

try {
  const srcPath = path.join(ROOT, 'src/services/editLayerService.js');
  const outPath = path.join(tmpDir, 'editLayerService.mjs');
  fs.copyFileSync(srcPath, outPath);
  const layers = await import(pathToFileURL(outPath).href);

  test('RTL detection identifies Urdu script and leaves English LTR', () => {
    assert.equal(layers.isRtlText('منظور شدہ'), true);
    assert.equal(layers.isRtlText('Approved 2026'), false);
    assert.equal(layers.isRtlText('Official: دستخط'), true);
    assert.equal(layers.isRtlText(''), false);
  });

  test('Rotation survives 90° and 360° round-trip for strokes, arrows, text, signatures, and masks', () => {
    const edits = {
      strokes: [layers.createStroke({ kind: 'pen', points: [{ x: 0.2, y: 0.1 }, { x: 0.8, y: 0.3 }] })],
      arrows: [layers.createArrow({ x1: 0.1, y1: 0.2, x2: 0.6, y2: 0.7 })],
      texts: [layers.createTextItem({ text: 'منظور', x: 0.25, y: 0.4 })],
      signatures: [layers.createSignaturePlacement({ signatureId: 's1', x: 0.1, y: 0.1, width: 0.2, height: 0.1, rotation: 0 })],
      masks: [layers.createMaskRect({ x: 0.2, y: 0.3, width: 0.4, height: 0.2 })],
    };

    const r90 = layers.rotatePageEdits(edits, 90);
    assert.ok(Math.abs(r90.strokes[0].points[0].x - 0.9) < 0.001);
    assert.ok(Math.abs(r90.strokes[0].points[0].y - 0.2) < 0.001);
    assert.equal(r90.signatures[0].rotation, 90);

    const r360 = layers.rotatePageEdits(edits, 360);
    assert.ok(Math.abs(r360.masks[0].x - 0.2) < 0.001);
    assert.ok(Math.abs(r360.masks[0].y - 0.3) < 0.001);
    assert.ok(Math.abs(r360.masks[0].width - 0.4) < 0.001);
  });

  test('Watermark placements support single center and tiled grids', () => {
    const single = layers.buildWatermarkPlacements({ enabled: true, tiled: false }, 1000, 1400);
    assert.equal(single.length, 1);
    assert.equal(single[0].x, 500);
    assert.equal(single[0].y, 700);

    const tiled = layers.buildWatermarkPlacements({ enabled: true, mode: 'normal', tiled: true }, 1000, 1400);
    assert.ok(tiled.length >= 6);

    const disabled = layers.buildWatermarkPlacements({ enabled: false, tiled: true }, 1000, 1400);
    assert.equal(disabled.length, 0);
  });

  test('Traceable watermark text includes user name, office, timestamp, and short doc ID', () => {
    const text = layers.buildTraceableWatermarkText({
      userName: 'Ali Khan',
      office: 'NTC HQ Islamabad',
      docId: '1798179643-ab12cd',
      timestamp: '2026-12-25 11:30',
    });
    assert.ok(text.includes('Ali Khan'));
    assert.ok(text.includes('NTC HQ Islamabad'));
    assert.ok(text.includes('2026-12-25 11:30'));
    assert.ok(text.includes('ID:AB12CD'));
  });

  test('Redaction permanently overwrites masked RGBA pixels with solid black and preserves unmasked pixels', () => {
    const w = 100;
    const h = 100;
    const rgba = new Uint8Array(w * h * 4);
    rgba.fill(240); // bright paper with text
    // Put secret marker inside masked box (20..60, 30..50)
    for (let y = 30; y < 50; y += 1) {
      for (let x = 20; x < 60; x += 1) {
        const i = (y * w + x) * 4;
        rgba[i] = 123;
        rgba[i + 1] = 45;
        rgba[i + 2] = 67;
        rgba[i + 3] = 255;
      }
    }
    const mask = layers.createMaskRect({ x: 0.2, y: 0.3, width: 0.4, height: 0.2 });
    layers.burnMasksIntoRgba(rgba, w, h, [mask]);

    // Every single pixel inside the masked area must now be 0,0,0,255
    for (let y = 30; y < 50; y += 1) {
      for (let x = 20; x < 60; x += 1) {
        const i = (y * w + x) * 4;
        assert.equal(rgba[i], 0);
        assert.equal(rgba[i + 1], 0);
        assert.equal(rgba[i + 2], 0);
        assert.equal(rgba[i + 3], 255);
      }
    }
    // Outside pixel remains untouched
    const outside = (5 * w + 5) * 4;
    assert.equal(rgba[outside], 240);
  });

  test('Highlighter uses translucent opacity while pen stays opaque', () => {
    const pen = layers.createStroke({ kind: 'pen', points: [{ x: 0.1, y: 0.1 }] });
    const hl = layers.createStroke({ kind: 'highlighter', points: [{ x: 0.1, y: 0.1 }] });
    assert.equal(pen.opacity, 1);
    assert.ok(hl.opacity < 0.5 && hl.opacity > 0.1);
  });

  test('hasVisibleEdits and hasRedactions detect empty vs edited vs masked states', () => {
    const empty = layers.createEmptyPageEdits();
    assert.equal(layers.hasVisibleEdits(empty, null), false);
    assert.equal(layers.hasRedactions(empty), false);
    assert.equal(layers.hasVisibleEdits(empty, { enabled: true, mode: 'normal', text: 'DRAFT' }), true);

    const masked = { ...empty, masks: [layers.createMaskRect({ x: 0.1, y: 0.1, width: 0.2, height: 0.1 })] };
    assert.equal(layers.hasRedactions(masked), true);
    assert.equal(layers.hasVisibleEdits(masked, null), true);
  });
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
