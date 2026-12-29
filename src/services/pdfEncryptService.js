// pdfEncryptService.js - Genuine AES-256 PDF encryption for "Share PDF with password".
// - Android: uses native DocScanPdfCrypto (pdfbox-android:2.0.27.0, 256-bit AES, temp-file-only).
// - iOS / Expo Go fallback: uses @cantoo/pdf-lib encrypt() with expo-crypto getRandomValues polyfill.
// - Deletes unencrypted temp source in finally, cleans old docscan_pwshare_* files before creating new ones.
// - Never logs or stores passwords.

import { NativeModules } from 'react-native';
import * as ExpoCrypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { decryptFileToTempCache, deleteTempFileQuietly } from './cryptoService';
import { getDocumentFile } from './storageService';
import { base64ToBytes } from './pdfService';
import { toSafeFileName } from '../utils/format';

function uint8ToBase64(bytes) {
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, slice);
  }
  return globalThis.Buffer ? globalThis.Buffer.from(bytes).toString('base64') : btoa(binary);
}

const { DocScanPdfCrypto } = NativeModules;

export const MIN_PDF_SHARE_PASSWORD_LEN = 8;

export function isNativePdfEncryptAvailable() {
  return Boolean(
    DocScanPdfCrypto && typeof DocScanPdfCrypto.encryptPdfAes256 === 'function'
  );
}

function ensureCryptoGetRandomValues() {
  if (typeof globalThis.crypto !== 'object' || globalThis.crypto === null) {
    globalThis.crypto = {};
  }
  if (typeof globalThis.crypto.getRandomValues !== 'function') {
    globalThis.crypto.getRandomValues = (typedArray) =>
      ExpoCrypto.getRandomValues(typedArray);
  }
}

function generateRandomOwnerPassword(userPassword) {
  ensureCryptoGetRandomValues();
  let candidate = '';
  do {
    const bytes = new Uint8Array(24);
    globalThis.crypto.getRandomValues(bytes);
    candidate = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } while (candidate === userPassword);
  return candidate;
}

export function clearPreviousPasswordShareFiles() {
  try {
    const cacheDir = new Directory(Paths.cache);
    if (!cacheDir.exists) return;
    for (const entry of cacheDir.list()) {
      if (entry instanceof File && entry.name.startsWith('docscan_pwshare_')) {
        deleteTempFileQuietly(entry);
      }
    }
  } catch {
    // Ignore cleanup errors.
  }
}

async function encryptWithCantooFallback(unencryptedFile, destFile, userPassword) {
  ensureCryptoGetRandomValues();
  // Lazy-load @cantoo/pdf-lib only when the native Android module is absent (iOS / Expo Go).
  const { PDFDocument } = await import('@cantoo/pdf-lib');

  const rawB64 = await unencryptedFile.base64();
  const srcBytes = base64ToBytes(rawB64);
  const ownerPassword = generateRandomOwnerPassword(userPassword);

  const doc = await PDFDocument.load(srcBytes);
  if (typeof doc.encrypt !== 'function') {
    throw new Error('AES-256 PDF encryption is not supported on this runtime.');
  }
  await doc.encrypt({
    userPassword,
    ownerPassword,
    permissions: {
      printing: 'highResolution',
      modifying: false,
      copying: true,
      annotating: false,
      fillingForms: false,
      contentAccessibility: true,
      documentAssembly: false,
    },
  });

  const encBytes = await doc.save();
  if (!encBytes || encBytes.length === 0) {
    throw new Error('Encrypted PDF output is empty.');
  }

  // Verify 1: loading WITHOUT a password MUST fail.
  let openedWithoutPassword = false;
  try {
    await PDFDocument.load(encBytes);
    openedWithoutPassword = true;
  } catch {
    // Expected!
  }
  if (openedWithoutPassword) {
    throw new Error('Verification failed: encrypted PDF opened without a password.');
  }

  // Verify 2: loading WITH the password MUST succeed.
  const verifyDoc = await PDFDocument.load(encBytes, { password: userPassword });
  if (!verifyDoc || verifyDoc.getPageCount() <= 0) {
    throw new Error('Verification failed: encrypted PDF could not be opened with password.');
  }

  await destFile.write(uint8ToBase64(encBytes), { encoding: 'base64' });
}

/**
 * Encrypts a saved DocScan PDF into a temporary docscan_pwshare_*.pdf file using AES-256.
 * Always deletes the unencrypted temp copy in finally, even on error.
 */
export async function encryptDocumentPdfForShare(document, userPassword) {
  if (!document || typeof document.fileName !== 'string') {
    throw new Error('Invalid document.');
  }
  const pwd = String(userPassword || '');
  if (pwd.length < MIN_PDF_SHARE_PASSWORD_LEN) {
    throw new Error(`Password must be at least ${MIN_PDF_SHARE_PASSWORD_LEN} characters.`);
  }

  const sourceFile = getDocumentFile(document.fileName);
  if (!sourceFile.exists) {
    throw new Error('PDF file could not be found.');
  }

  // Remove any previous encrypted share file before creating a new one.
  clearPreviousPasswordShareFiles();

  const safeName = toSafeFileName(document.name).replace(/\s+/g, '_');
  const destFile = new File(Paths.cache, `docscan_pwshare_${safeName}`);
  const tempUnencryptedName = `docscan_tmp_pwsrc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.pdf`;

  let unencryptedTemp = null;
  try {
    unencryptedTemp = await decryptFileToTempCache(sourceFile, tempUnencryptedName);

    if (isNativePdfEncryptAvailable()) {
      await DocScanPdfCrypto.encryptPdfAes256(unencryptedTemp.uri, destFile.uri, pwd);
    } else {
      await encryptWithCantooFallback(unencryptedTemp, destFile, pwd);
    }

    if (!destFile.exists || destFile.size <= 0) {
      deleteTempFileQuietly(destFile);
      throw new Error('Could not verify the encrypted PDF file.');
    }
    return destFile;
  } catch (err) {
    deleteTempFileQuietly(destFile);
    throw new Error(err?.message || 'Could not create password-protected PDF.');
  } finally {
    if (unencryptedTemp) {
      deleteTempFileQuietly(unencryptedTemp);
    }
  }
}
