// test-pdf-encrypt.mjs - Verifies real @cantoo/pdf-lib AES-256 encryption & double-verification logic
// on both a 1-page PDF and a 22-page PDF.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { PDFDocument } from '@cantoo/pdf-lib';

if (!globalThis.crypto) {
  globalThis.crypto = crypto.webcrypto;
}

async function testRoundTrip(pageCount, label) {
  const src = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) {
    const p = src.addPage([595, 842]);
    p.drawText(`DocScan test page ${i + 1}`, { x: 50, y: 780, size: 16 });
  }
  const srcBytes = await src.save();
  const userPassword = 'StrongUserPass123!';
  const ownerPassword = crypto.randomBytes(24).toString('hex');
  assert.notEqual(ownerPassword, userPassword);

  const encDoc = await PDFDocument.load(srcBytes);
  await encDoc.encrypt({
    userPassword,
    ownerPassword,
    permissions: { printing: 'highResolution', modifying: false, copying: true },
  });
  const encBytes = await encDoc.save();

  // Check 1: opening WITHOUT a password MUST fail.
  let openedWithoutPassword = false;
  try {
    await PDFDocument.load(encBytes);
    openedWithoutPassword = true;
  } catch {
    // Expected!
  }
  assert.equal(openedWithoutPassword, false, `${label}: opened without password!`);

  // Check 2: opening WITH wrong password MUST fail.
  let openedWithWrongPassword = false;
  try {
    await PDFDocument.load(encBytes, { password: 'WrongPassword!' });
    openedWithWrongPassword = true;
  } catch {
    // Expected!
  }
  assert.equal(openedWithWrongPassword, false, `${label}: opened with wrong password!`);

  // Check 3: opening WITH correct password MUST succeed with exact page count.
  const opened = await PDFDocument.load(encBytes, { password: userPassword });
  assert.equal(opened.getPageCount(), pageCount, `${label}: page count mismatch`);
  console.log(`PASS: ${label} (${pageCount} pages, ${encBytes.length} bytes)`);
}

await testRoundTrip(1, '1-page AES-256 PDF');
await testRoundTrip(22, '22-page AES-256 PDF');
console.log('Summary: 2 passed, 0 failed');
