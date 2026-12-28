// scripts/test-phase1.mjs - Phase 1 unit tests executed directly against production src/ modules.
// Stubs only native RN/Expo imports in a temporary directory so Node can execute Hermes JS modules.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PDFDocument, rgb } from 'pdf-lib';

const ROOT = path.resolve(import.meta.dirname, '..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docscan-p1-test-'));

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

function writeStubModules() {
  fs.writeFileSync(
    path.join(tmpDir, 'stub-expo.mjs'),
    `
    export const scanFromURLAsync = async () => [];
    export const File = class {};
    export const Paths = { cache: '', document: '' };
    export const shareAsync = async () => {};
    export const isAvailableAsync = async () => false;
    export const Skia = {};
    export const FilterMode = {};
    export const MipmapMode = {};
    export const ColorType = {};
    export const AlphaType = {};
    export const ImageFormat = {};
    export const applyCropToTempFile = async () => null;
    export const cleanupTempCrop = async () => {};
    export const rotateBase64Image = async (b) => b;
    export const DEFAULT_FILTER = 'auto';
    export const applyFilterToPage = async () => null;
    export const enhanceImage = async () => '';
    export const hasVisibleEdits = () => false;
    export const renderPageWithEditsToJpegBase64 = async () => ({ base64: '', width: 1, height: 1 });
    export const useColorScheme = () => 'light';
    export const setBackgroundColorAsync = async () => {};
    export const StatusBar = () => null;
    export const loadSettingsSync = () => ({ themeMode: 'system', pdfPageSize: 'auto_a4' });
    export const saveSettings = async () => {};
    `
  );
}

function copyAsMjs(relPath, outName, replacements = []) {
  let code = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  for (const [from, to] of replacements) {
    code = code.replaceAll(from, to);
  }
  const full = path.join(tmpDir, outName);
  fs.writeFileSync(full, code, 'utf8');
  return pathToFileURL(full).href;
}

function crc16CcittFalse(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i += 1) {
    crc ^= str.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function makeSyntheticTextBuffer(w, h, { blurPasses = 0, blank = false, blurRightHalf = false } = {}) {
  // Build luminance field representing crisp high-contrast dark text lines on white paper.
  let lum = new Float32Array(w * h);
  lum.fill(245);

  if (!blank) {
    for (let y = 40; y < h - 40; y += 28) {
      for (let x = 40; x < w - 40; x += 14) {
        // Pseudo-random glyph strokes across every row and column.
        const seed = (x * 73856093) ^ (y * 19349663);
        if ((seed & 3) === 0) continue; // spaces between words
        for (let dy = 0; dy < 12; dy += 1) {
          for (let dx = 0; dx < 8; dx += 1) {
            if (dx < 2 || dx > 5 || dy < 2 || dy === 6 || dy > 9) {
              const py = y + dy;
              const px = x + dx;
              if (py < h && px < w) {
                lum[py * w + px] = 20;
              }
            }
          }
        }
      }
    }
  }

  const boxBlurOnce = (src, startX, endX) => {
    const out = new Float32Array(src);
    const r = 3;
    for (let y = 0; y < h; y += 1) {
      for (let x = Math.max(0, startX); x < Math.min(w, endX); x += 1) {
        let sum = 0;
        let cnt = 0;
        for (let dy = -r; dy <= r; dy += 1) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -r; dx <= r; dx += 1) {
            const nx = x + dx;
            if (nx < 0 || nx >= w) continue;
            sum += src[ny * w + nx];
            cnt += 1;
          }
        }
        out[y * w + x] = sum / cnt;
      }
    }
    return out;
  };

  if (blurPasses > 0) {
    const startX = blurRightHalf ? Math.floor(w / 2) : 0;
    for (let p = 0; p < blurPasses; p += 1) {
      lum = boxBlurOnce(lum, startX, w);
    }
  }

  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    const v = Math.max(0, Math.min(255, Math.round(lum[i])));
    rgba[i * 4] = v;
    rgba[i * 4 + 1] = v;
    rgba[i * 4 + 2] = v;
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}

function relativeLuminance(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

try {
  writeStubModules();
  const stub = './stub-expo.mjs';

  const qrUrl = copyAsMjs('src/services/qrService.js', 'qrService.mjs', [
    ["'expo-camera'", `'${stub}'`],
    ["'expo-file-system'", `'${stub}'`],
    ["'expo-sharing'", `'${stub}'`],
  ]);
  const blurConfigUrl = copyAsMjs('src/constants/blurConfig.js', 'blurConfig.mjs');
  const blurUrl = copyAsMjs('src/services/blurService.js', 'blurService.mjs', [
    ["'@shopify/react-native-skia'", `'${stub}'`],
    ["'../constants/blurConfig'", `'./blurConfig.mjs'`],
  ]);
  const pdfLibEntry = pathToFileURL(path.join(ROOT, 'node_modules/pdf-lib/cjs/index.js')).href;
  const pdfUrl = copyAsMjs('src/services/pdfService.js', 'pdfService.mjs', [
    ["'expo-file-system'", `'${stub}'`],
    ["'pdf-lib'", `'${pdfLibEntry}'`],
    ["'@shopify/react-native-skia'", `'${stub}'`],
    ["'./cropService'", `'${stub}'`],
    ["'./filterService'", `'${stub}'`],
    ["'./enhanceService'", `'${stub}'`],
    ["'./editLayerService'", `'${stub}'`],
    ["'./editRenderService'", `'${stub}'`],
  ]);

  const qr = await import(qrUrl);
  const { BLUR_CONFIG } = await import(blurConfigUrl);
  const blur = await import(blurUrl);
  const pdf = await import(pdfUrl);

  // ---------------- 1.4 QR parser tests (all 10 table rows + existing types + history rules) ----------------
  test('QR row 1: backslash before @ shows evil.com and opens cleaned URL', () => {
    const r = qr.parseQrContent('https://evil.com\\@google.com/login');
    assert.equal(r.type, 'url');
    assert.equal(r.host, 'evil.com');
    assert.equal(r.openUri, 'https://evil.com/@google.com/login');
    assert.equal(qr.isAllowedOpenScheme(r), true);
  });

  test('QR row 2: @ before host warns that real site is after @', () => {
    const r = qr.parseQrContent('https://google.com@evil.example/login');
    assert.equal(r.type, 'url');
    assert.equal(r.host, 'evil.example');
    assert.ok(
      r.warnings.some((w) => w.includes('@') && w.toLowerCase().includes('real site')),
      `Expected @ warning, got: ${JSON.stringify(r.warnings)}`
    );
  });

  test('QR row 3: xn-- punycode host triggers look-alike warning', () => {
    const r = qr.parseQrContent('https://xn--ggle-0nda.com/pay');
    assert.equal(r.type, 'url');
    assert.ok(
      r.warnings.some((w) => w.toLowerCase().includes('look-alike')),
      `Expected look-alike warning, got: ${JSON.stringify(r.warnings)}`
    );
  });

  test('QR row 4: vCard item1.TEL / item2.EMAIL keeps phone and email', () => {
    const vcard = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Ali Khan',
      'item1.TEL;type=CELL:+923001112233',
      'item2.EMAIL:ali@example.pk',
      'END:VCARD',
    ].join('\n');
    const r = qr.parseQrContent(vcard);
    assert.equal(r.type, 'contact');
    assert.deepEqual(r.contact.phones, ['+923001112233']);
    assert.deepEqual(r.contact.emails, ['ali@example.pk']);
  });

  test('QR row 5: vCard 2.1 QUOTED-PRINTABLE UTF-8 with soft line break decodes Urdu', () => {
    // "علی" in UTF-8 bytes: D8 B9 D9 84 DB 8C
    const vcard = [
      'BEGIN:VCARD',
      'VERSION:2.1',
      'FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=D8=B9=D9=\r\n=84=DB=8C',
      'TEL:+923009998877',
      'END:VCARD',
    ].join('\r\n');
    const r = qr.parseQrContent(vcard);
    assert.equal(r.type, 'contact');
    assert.equal(r.contact.name, 'علی');
  });

  test('QR row 6: vCard 4 TEL;VALUE=uri:tel:+92... strips tel: prefix', () => {
    const vcard = [
      'BEGIN:VCARD',
      'VERSION:4.0',
      'FN:Sara',
      'TEL;VALUE=uri:tel:+923211234567',
      'EMAIL;VALUE=uri:mailto:sara@example.pk',
      'END:VCARD',
    ].join('\n');
    const r = qr.parseQrContent(vcard);
    assert.equal(r.type, 'contact');
    assert.deepEqual(r.contact.phones, ['+923211234567']);
    assert.deepEqual(r.contact.emails, ['sara@example.pk']);
  });

  test('QR row 7: sms:+92300123:Meet at 5 keeps number and body separate', () => {
    const r = qr.parseQrContent('sms:+92300123:Meet at 5');
    assert.equal(r.type, 'sms');
    assert.equal(r.smsNumber, '+92300123');
    assert.equal(r.smsBody, 'Meet at 5');
  });

  test('QR row 8: www.google.com becomes https:// web link', () => {
    const r = qr.parseQrContent('www.google.com');
    assert.equal(r.type, 'url');
    assert.equal(r.url, 'https://www.google.com');
    assert.equal(r.openUri, 'https://www.google.com');
    assert.equal(r.host, 'www.google.com');
  });

  test('QR row 9: MATMSG body with escaped semicolon stays intact', () => {
    const r = qr.parseQrContent('MATMSG:TO:a@b.pk;SUB:Hi\\; there;BODY:Line 1\\; line 2;;');
    assert.equal(r.type, 'email');
    assert.equal(r.email, 'a@b.pk');
    assert.equal(r.emailSubject, 'Hi; there');
    assert.equal(r.emailBody, 'Line 1; line 2');
  });

  test('QR row 10a: "000201 is my order number" is plain text, NOT payment', () => {
    const r = qr.parseQrContent('000201 is my order number');
    assert.equal(r.type, 'text');
    assert.equal(qr.isValidEmvPaymentQr('000201 is my order number'), false);
  });

  test('QR row 10b: valid EMVCo TLV + CRC-16 payment QR IS detected as payment and excluded from history', () => {
    const body = '0002010102125802PK5908TestShop6009Islamabad6304';
    const full = body + crc16CcittFalse(body);
    assert.equal(qr.isValidEmvPaymentQr(full), true);
    const r = qr.parseQrContent(full);
    assert.equal(r.type, 'payment');
    assert.equal(qr.canSaveQrToHistory(r), false);
    // Corrupt checksum must fail
    const bad = `${body}0000`;
    assert.equal(qr.isValidEmvPaymentQr(bad), false);
  });

  test('QR existing types & warnings: WiFi, tel, SMSTO, mailto, MECARD, HTTP, IP, shortener, unsafe scheme', () => {
    const wifi = qr.parseQrContent('WIFI:T:WPA;S:Office\\;5G;P:secret\\:1;H:true;;');
    assert.equal(wifi.type, 'wifi');
    assert.equal(wifi.wifi.ssid, 'Office;5G');
    assert.equal(wifi.wifi.password, 'secret:1');
    assert.equal(wifi.wifi.hidden, true);
    assert.equal(qr.canSaveQrToHistory(wifi), false);

    assert.equal(qr.parseQrContent('tel:+923001234567').type, 'phone');
    const smsto = qr.parseQrContent('SMSTO:+923001234567:Hello world');
    assert.equal(smsto.type, 'sms');
    assert.equal(smsto.smsNumber, '+923001234567');
    assert.equal(smsto.smsBody, 'Hello world');

    assert.equal(qr.parseQrContent('mailto:hi@example.com?subject=Test').type, 'email');
    const mecard = qr.parseQrContent('MECARD:N:Khan,Bilal;TEL:+923001234567;EMAIL:b@x.pk;;');
    assert.equal(mecard.type, 'contact');
    assert.equal(mecard.contact.phones[0], '+923001234567');

    const httpIpShort = qr.parseQrContent('http://192.168.1.5/a');
    assert.equal(httpIpShort.type, 'url');
    assert.ok(httpIpShort.warnings.some((w) => w.toLowerCase().includes('http')));
    assert.ok(httpIpShort.warnings.some((w) => w.toLowerCase().includes('number')));

    const shortLink = qr.parseQrContent('https://bit.ly/abc123');
    assert.ok(shortLink.warnings.some((w) => w.toLowerCase().includes('short')));

    const unsafe = qr.parseQrContent('javascript:alert(1)');
    assert.equal(qr.isAllowedOpenScheme(unsafe), false);
  });

  // ---------------- 1.1 Blur scoring tests ----------------
  test('Blur: sharp synthetic text page gives no warning', () => {
    const buf = makeSyntheticTextBuffer(320, 320, { blurPasses: 0 });
    const res = blur.computeBlurMetrics(buf, 320, 320, BLUR_CONFIG);
    assert.equal(res.isBlurry, false, `Expected sharp, got ${JSON.stringify(res)}`);
    assert.ok(res.score > BLUR_CONFIG.globalThreshold);
  });

  test('Blur: blurred synthetic text page triggers warning', () => {
    const buf = makeSyntheticTextBuffer(320, 320, { blurPasses: 2 });
    const res = blur.computeBlurMetrics(buf, 320, 320, BLUR_CONFIG);
    assert.equal(res.isBlurry, true, `Expected blurry, got ${JSON.stringify(res)}`);
  });

  test('Blur: mostly blank sharp page gives no warning', () => {
    const buf = makeSyntheticTextBuffer(320, 320, { blank: true });
    const res = blur.computeBlurMetrics(buf, 320, 320, BLUR_CONFIG);
    assert.equal(res.isBlurry, false);
    assert.equal(res.score, null);
  });

  test('Blur: half-sharp / half-blurry page triggers partial blur warning', () => {
    const buf = makeSyntheticTextBuffer(320, 320, { blurPasses: 2, blurRightHalf: true });
    const res = blur.computeBlurMetrics(buf, 320, 320, BLUR_CONFIG);
    assert.equal(res.isBlurry, true, `Expected partial blur warning, got ${JSON.stringify(res)}`);
    assert.equal(res.partialBlur, true, `Expected partialBlur=true, got ${JSON.stringify(res)}`);
  });

  // ---------------- 1.2 PDF per-page size & pdf-lib real PDF test ----------------
  test('PDF dimensions: auto_a4, fit_to_scan, a4_portrait, and contain aspect ratio', () => {
    assert.deepEqual(pdf.computePageDimensions(1000, 1400, 'auto_a4'), { width: 595, height: 842 });
    assert.deepEqual(pdf.computePageDimensions(1400, 1000, 'auto_a4'), { width: 842, height: 595 });
    assert.deepEqual(pdf.computePageDimensions(1400, 1000, 'a4_portrait'), { width: 595, height: 842 });

    const fit = pdf.computePageDimensions(1200, 800, 'fit_to_scan');
    assert.ok(Math.abs(fit.width / fit.height - 1.5) < 0.02, `Expected 1.5 ratio, got ${fit.width}x${fit.height}`);

    const rect = pdf.computeContainRect(1400, 1000, 595, 842);
    assert.ok(Math.abs(rect.width / rect.height - 1.4) < 0.001, 'Must never stretch image');
    assert.ok(Math.abs(rect.x + rect.width / 2 - 595 / 2) < 0.001);
    assert.ok(Math.abs(rect.y + rect.height / 2 - 842 / 2) < 0.001);
  });

  await testAsync('PDF-lib: portrait, landscape, portrait produces 595x842, 842x595, 595x842 and survives reorder/rotate', async () => {
    const pages = [
      { w: 1000, h: 1400 },
      { w: 1400, h: 1000 },
      { w: 1000, h: 1400 },
    ];
    const buildAndReadSizes = async (list) => {
      const doc = await PDFDocument.create();
      for (const item of list) {
        const dim = pdf.computePageDimensions(item.w, item.h, 'auto_a4');
        const p = doc.addPage([dim.width, dim.height]);
        p.drawRectangle({ x: 0, y: 0, width: dim.width, height: dim.height, color: rgb(1, 1, 1) });
      }
      const bytes = await doc.save();
      const loaded = await PDFDocument.load(bytes);
      return loaded.getPages().map((p) => {
        const s = p.getSize();
        return `${Math.round(s.width)}x${Math.round(s.height)}`;
      });
    };

    assert.deepEqual(await buildAndReadSizes(pages), ['595x842', '842x595', '595x842']);
    // Reorder [1, 0, 2]
    assert.deepEqual(await buildAndReadSizes([pages[1], pages[0], pages[2]]), [
      '842x595',
      '595x842',
      '595x842',
    ]);
    // Rotate page 1 (landscape -> portrait after 90 deg)
    const rotated = [pages[0], { w: pages[1].h, h: pages[1].w }, pages[2]];
    assert.deepEqual(await buildAndReadSizes(rotated), ['595x842', '595x842', '595x842']);
  });

  test('PDF pure-JS base64ToBytes decodes accurately', () => {
    const sample = 'Hello DocScan PDF!';
    const expected = Buffer.from(sample, 'utf8');
    const actual = pdf.base64ToBytes(expected.toString('base64'));
    assert.deepEqual(Buffer.from(actual), expected);
  });

  // ---------------- 1.3 Theme palette key parity & WCAG >= 4.5:1 contrast ----------------
  test('Theme: lightColors and darkColors have identical keys and >= 4.5:1 text contrast', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/theme/ThemeProvider.js'), 'utf8');
    const extractPalette = (name) => {
      const m = src.match(new RegExp(`export const ${name} = \\{([\\s\\S]*?)\\};`));
      assert.ok(m, `Could not find ${name}`);
      const obj = {};
      for (const line of m[1].split('\n')) {
        const kv = line.match(/^\s*(\w+):\s*'([^']+)'/);
        if (kv) obj[kv[1]] = kv[2];
      }
      return obj;
    };
    const light = extractPalette('lightColors');
    const dark = extractPalette('darkColors');
    assert.deepEqual(Object.keys(light).sort(), Object.keys(dark).sort());

    const checks = [
      ['text', 'background'],
      ['text', 'card'],
      ['textSecondary', 'background'],
      ['textSecondary', 'card'],
      ['textMuted', 'background'],
      ['textMuted', 'card'],
      ['primary', 'card'],
      ['primary', 'primarySoft'],
      ['onPrimary', 'primaryBg'],
      ['warningText', 'warningSoft'],
      ['onWarning', 'warningStrong'],
      ['danger', 'dangerSoft'],
      ['success', 'successSoft'],
    ];

    for (const [label, pal] of [
      ['light', light],
      ['dark', dark],
    ]) {
      for (const [fg, bg] of checks) {
        const ratio = contrastRatio(pal[fg], pal[bg]);
        assert.ok(
          ratio >= 4.5,
          `${label} ${fg} (${pal[fg]}) on ${bg} (${pal[bg]}) ratio ${ratio.toFixed(2)} < 4.5`
        );
      }
    }
  });
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
