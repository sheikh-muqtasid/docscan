// cryptoService.js - JS wrapper for Android Keystore AES-256-GCM encryption, FLAG_SECURE,
// and safe temporary file cleanup. Never logs keys, paths, or plaintext content.

import { NativeModules } from 'react-native';
import { File, Paths } from 'expo-file-system';

const { DocScanCrypto } = NativeModules;

export function isCryptoAvailable() {
  return Boolean(
    DocScanCrypto &&
      typeof DocScanCrypto.encryptFile === 'function' &&
      typeof DocScanCrypto.decryptFile === 'function'
  );
}

export function isEncryptedFileName(fileName) {
  return typeof fileName === 'string' && fileName.endsWith('.enc');
}

export async function encryptStringToBase64(plaintext) {
  if (!isCryptoAvailable()) {
    throw new Error('Encrypted storage requires the Android native build.');
  }
  return DocScanCrypto.encryptString(String(plaintext ?? ''));
}

export async function decryptStringFromBase64(base64Blob) {
  if (!isCryptoAvailable()) {
    throw new Error('Encrypted storage requires the Android native build.');
  }
  return DocScanCrypto.decryptString(String(base64Blob ?? ''));
}

export async function encryptFileToPath(sourceUri, destUri) {
  if (!isCryptoAvailable()) {
    throw new Error('Encrypted storage requires the Android native build.');
  }
  return DocScanCrypto.encryptFile(sourceUri, destUri);
}

export async function decryptFileToTempCache(sourceFile, targetFileName = null) {
  const safeName =
    targetFileName ||
    `docscan_dec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.tmp`;
  const tempFile = new File(Paths.cache, safeName);

  if (!isEncryptedFileName(sourceFile.name)) {
    // Legacy plaintext file fallback (kept safe until migration runs).
    await sourceFile.copy(tempFile, { overwrite: true });
    return tempFile;
  }

  if (!isCryptoAvailable()) {
    throw new Error('Cannot decrypt file without Android Keystore module.');
  }
  await DocScanCrypto.decryptFile(sourceFile.uri, tempFile.uri);
  return tempFile;
}

export function deleteTempFileQuietly(fileOrUri) {
  try {
    const f = typeof fileOrUri === 'string' ? new File(fileOrUri) : fileOrUri;
    if (f && f.exists) {
      f.delete();
    }
  } catch {
    // Ignore cleanup error.
  }
}

export async function setSecureScreen(enabled) {
  if (!DocScanCrypto || typeof DocScanCrypto.setSecureScreen !== 'function') {
    return false;
  }
  try {
    return Boolean(await DocScanCrypto.setSecureScreen(Boolean(enabled)));
  } catch {
    return false;
  }
}

export async function clearTempCacheFiles() {
  if (!DocScanCrypto || typeof DocScanCrypto.clearTempCacheFiles !== 'function') {
    return 0;
  }
  try {
    return Number(await DocScanCrypto.clearTempCacheFiles()) || 0;
  } catch {
    return 0;
  }
}
