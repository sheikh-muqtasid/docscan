// scripts/test-phase3.mjs - Unit tests for Phase 3 Office exports (.docx/.xlsx/.pptx),
// table reconstruction (preserving CNIC/phone leading zeros), OCR mask filtering, and Urdu CER/WER metrics.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import JSZip from 'jszip';

const ROOT = path.resolve(import.meta.dirname, '..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docscan-p3-test-'));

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

async function testAsync(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}\n  ${err.message}`);
  }
}

try {
  const stubFile = path.join(tmpDir, 'stub.mjs');
  fs.writeFileSync(
    stubFile,
    `
    export const NativeModules = {};
    export const Directory = class {};
    export const File = class {};
    export const Paths = { cache: '' };
    export const Skia = {};
    export const AlphaType = {};
    export const ColorType = {};
    export const FilterMode = {};
    export const ImageFormat = {};
    export const MipmapMode = {};
    export const isAvailableAsync = async () => false;
    export const shareAsync = async () => {};
    export const DEFAULT_PAGE_SIZE = 'auto_a4';
    export const base64ToBytes = () => new Uint8Array();
    export const computeContainRect = () => ({ x: 0, y: 0, width: 100, height: 100 });
    export const computePageDimensions = () => ({ width: 595, height: 842 });
    export const clamp01 = (v) => Math.max(0, Math.min(1, v));
    `
  );

  const jszipUrl = pathToFileURL(path.join(ROOT, 'node_modules/jszip/dist/jszip.min.js')).href;
  const copyMjs = (rel, name, reps = []) => {
    let code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const [a, b] of reps) code = code.replaceAll(a, b);
    const out = path.join(tmpDir, name);
    fs.writeFileSync(out, code, 'utf8');
    return pathToFileURL(out).href;
  };

  const officeUrl = copyMjs('src/services/officeExportService.js', 'office.mjs', [
    ["import JSZip from 'jszip';", `import JSZip from '${jszipUrl}';`],
    ["'react-native'", `'./stub.mjs'`],
    ["'expo-file-system'", `'./stub.mjs'`],
    ["'expo-sharing'", `'./stub.mjs'`],
  ]);
  const ocrUrl = copyMjs('src/services/ocrService.js', 'ocr.mjs', [
    ["'react-native'", `'./stub.mjs'`],
    ["'expo-file-system'", `'./stub.mjs'`],
    ["'@shopify/react-native-skia'", `'./stub.mjs'`],
    ["'pdf-lib'", `'${pathToFileURL(path.join(ROOT, 'node_modules/pdf-lib/cjs/index.js')).href}'`],
    ["'./pdfService'", `'./stub.mjs'`],
    ["'./editLayerService'", `'./stub.mjs'`],
  ]);
  const urduUrl = copyMjs('src/services/urduOcrMetrics.js', 'urdu.mjs');

  const office = await import(officeUrl);
  const ocr = await import(ocrUrl);
  const urdu = await import(urduUrl);

  test('Table reconstruction groups OCR words into rows/cols and keeps CNIC & phone leading zeros', () => {
    const words = [
      { text: 'Name', x: 10, y: 10, width: 40, height: 14 },
      { text: 'CNIC', x: 150, y: 11, width: 40, height: 14 },
      { text: 'Phone', x: 320, y: 10, width: 40, height: 14 },
      { text: 'Ali', x: 10, y: 40, width: 25, height: 14 },
      { text: 'Khan', x: 40, y: 40, width: 35, height: 14 },
      { text: '35202-1234567-1', x: 150, y: 40, width: 110, height: 14 },
      { text: '03001234567', x: 320, y: 40, width: 90, height: 14 },
    ];
    const table = office.groupWordsIntoTable(words);
    assert.equal(table.length, 2);
    assert.deepEqual(table[0], ['Name', 'CNIC', 'Phone']);
    assert.deepEqual(table[1], ['Ali Khan', '35202-1234567-1', '03001234567']);
  });

  await testAsync('DOCX export produces valid zipped OOXML with text and page break', async () => {
    const bytes = await office.buildDocxBytes({
      pages: [{ text: 'First page line' }, { text: 'Second page line' }],
      includeImages: false,
    });
    const zip = await JSZip.loadAsync(bytes);
    const xml = await zip.file('word/document.xml').async('string');
    assert.ok(xml.includes('First page line'));
    assert.ok(xml.includes('Second page line'));
    assert.ok(xml.includes('w:type="page"'));
  });

  await testAsync('XLSX export uses inlineStr + text style so leading zeros stay intact', async () => {
    const bytes = await office.buildXlsxBytes({
      rows: [['Phone', 'CNIC'], ['03001234567', '00123-4567890-1']],
      sheetName: 'Test',
    });
    const zip = await JSZip.loadAsync(bytes);
    const sheetXml = await zip.file('xl/worksheets/sheet1.xml').async('string');
    const stylesXml = await zip.file('xl/styles.xml').async('string');
    assert.ok(sheetXml.includes('t="inlineStr"'));
    assert.ok(sheetXml.includes('03001234567'));
    assert.ok(sheetXml.includes('00123-4567890-1'));
    assert.ok(stylesXml.includes('numFmtId="49"'));
  });

  await testAsync('PPTX export creates one slide per page with text box', async () => {
    const bytes = await office.buildPptxBytes({
      pages: [{ text: 'Slide one' }, { text: 'Slide two' }],
      includeText: true,
    });
    const zip = await JSZip.loadAsync(bytes);
    assert.ok(zip.file('ppt/slides/slide1.xml'));
    assert.ok(zip.file('ppt/slides/slide2.xml'));
    const s1 = await zip.file('ppt/slides/slide1.xml').async('string');
    assert.ok(s1.includes('Slide one'));
  });

  test('OCR reading-order sort orders blocks top-to-bottom then left-to-right', () => {
    const blocks = [
      { text: 'Bottom', x: 20, y: 120, height: 16 },
      { text: 'TopRight', x: 200, y: 12, height: 16 },
      { text: 'TopLeft', x: 15, y: 10, height: 16 },
    ];
    const sorted = ocr.sortBlocksInReadingOrder(blocks);
    assert.deepEqual(
      sorted.map((b) => b.text),
      ['TopLeft', 'TopRight', 'Bottom']
    );
  });

  test('OCR mask filter removes hidden words underneath redaction boxes', () => {
    const words = [
      { text: 'PUBLIC', x: 10, y: 10, width: 40, height: 10 },
      { text: 'SECRET', x: 50, y: 50, width: 30, height: 10 },
    ];
    const kept = ocr.filterWordsOutsideMasks(words, 100, 100, [
      { x: 0.4, y: 0.4, width: 0.4, height: 0.3 },
    ]);
    assert.equal(kept.length, 1);
    assert.equal(kept[0].text, 'PUBLIC');
  });

  test('Urdu OCR CER/WER metrics compute exact error rates and 30-page decision gate', () => {
    assert.equal(urdu.computeCerPercent('پاکستان', 'پاکستان'), 0);
    assert.equal(urdu.computeWerPercent('یہ ایک ٹیسٹ ہے', 'یہ ایک ٹیسٹ ہے'), 0);
    assert.ok(urdu.computeCerPercent('پاکستان', 'پاکستن') > 10);
    const gateFail = urdu.summarizeBenchmarkRuns([{ cer: 5, wer: 10, elapsedMs: 500 }]);
    assert.equal(gateFail.passesTarget, false); // < 30 pages
    const thirty = Array.from({ length: 30 }, () => ({ cer: 8, wer: 15, elapsedMs: 800 }));
    assert.equal(urdu.summarizeBenchmarkRuns(thirty).passesTarget, true);
  });
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
