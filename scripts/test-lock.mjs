// scripts/test-lock.mjs - Unit tests for Step 1 App Lock (PIN format, lockout backoff, auto-lock timing).

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docscan-lock-test-'));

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
  fs.writeFileSync(
    path.join(tmpDir, 'stub.mjs'),
    `
    export const NativeModules = {};
    export const Directory = class {};
    export const File = class {};
    export const Paths = { document: '' };
    `
  );
  let code = fs.readFileSync(path.join(ROOT, 'src/services/lockService.js'), 'utf8');
  code = code
    .replaceAll("'react-native'", "'./stub.mjs'")
    .replaceAll("'expo-file-system'", "'./stub.mjs'");
  const modPath = path.join(tmpDir, 'lockService.mjs');
  fs.writeFileSync(modPath, code, 'utf8');
  const lock = await import(pathToFileURL(modPath).href);

  test('PIN validation requires 6 to 12 digits only', () => {
    assert.equal(lock.isValidPinFormat('12345'), false);
    assert.equal(lock.isValidPinFormat('123456'), true);
    assert.equal(lock.isValidPinFormat('123456789012'), true);
    assert.equal(lock.isValidPinFormat('1234567890123'), false);
    assert.equal(lock.isValidPinFormat('12ab56'), false);
    assert.equal(lock.isValidPinFormat(''), false);
  });

  test('Lockout delay starts after 5 wrong tries and grows up to 15 minutes', () => {
    assert.equal(lock.computeLockoutDelayMs(0), 0);
    assert.equal(lock.computeLockoutDelayMs(4), 0);
    assert.equal(lock.computeLockoutDelayMs(5), 30000);
    assert.equal(lock.computeLockoutDelayMs(6), 60000);
    assert.equal(lock.computeLockoutDelayMs(7), 120000);
    assert.equal(lock.computeLockoutDelayMs(8), 300000);
    assert.equal(lock.computeLockoutDelayMs(9), 600000);
    assert.equal(lock.computeLockoutDelayMs(10), 900000);
    assert.equal(lock.computeLockoutDelayMs(20), 900000);
  });

  test('Foreground auto-lock respects configured timeout', () => {
    const t0 = 1000000;
    assert.equal(lock.shouldRelockOnForeground(0, t0, 60), false);
    assert.equal(lock.shouldRelockOnForeground(t0, t0 + 30000, 60), false);
    assert.equal(lock.shouldRelockOnForeground(t0, t0 + 60000, 60), true);
    assert.equal(lock.shouldRelockOnForeground(t0, t0 + 1000, 0), true);
  });
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
