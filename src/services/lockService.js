// lockService.js - Offline App Lock (6+ digit salted PBKDF2 PIN + optional fingerprint).
// Never stores plaintext PINs and never logs PINs, salts, or hashes.

import { NativeModules } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

const { DocScanLock } = NativeModules;
const LOCK_FILE = 'app_lock.json';

export const LOCK_TIMEOUT_OPTIONS = [
  { id: 0, label: 'Immediately' },
  { id: 60, label: '1 minute' },
  { id: 300, label: '5 minutes' },
  { id: 900, label: '15 minutes' },
];

export const DEFAULT_LOCK_CONFIG = {
  enabled: false,
  biometricEnabled: false,
  timeoutSeconds: 60,
  saltBase64: '',
  hashBase64: '',
  iterations: 120000,
  failedAttempts: 0,
  lockoutUntilMs: 0,
};

function getLockFile() {
  const dir = new Directory(Paths.document, 'scans');
  dir.create({ intermediates: true, idempotent: true });
  return new File(dir, LOCK_FILE);
}

/**
 * Validates that a PIN has only digits and is 6 to 12 digits long.
 */
export function isValidPinFormat(pin) {
  return typeof pin === 'string' && /^\d{6,12}$/.test(pin);
}

/**
 * Growing lockout delay after 5 wrong attempts (30s, 60s, 2m, 5m, 10m, max 15m).
 */
export function computeLockoutDelayMs(failedAttempts) {
  const count = Math.max(0, Math.floor(Number(failedAttempts) || 0));
  if (count < 5) {
    return 0;
  }
  const steps = [30, 60, 120, 300, 600, 900];
  const seconds = steps[Math.min(steps.length - 1, count - 5)];
  return seconds * 1000;
}

/**
 * Returns true if the app stayed in the background long enough to re-lock.
 */
export function shouldRelockOnForeground(lastBackgroundMs, nowMs, timeoutSeconds = 60) {
  if (!lastBackgroundMs || lastBackgroundMs <= 0) {
    return false;
  }
  const elapsedMs = Math.max(0, nowMs - lastBackgroundMs);
  return elapsedMs >= Math.max(0, Number(timeoutSeconds) || 0) * 1000;
}

export function loadLockConfigSync() {
  try {
    const file = getLockFile();
    if (!file.exists) {
      return { ...DEFAULT_LOCK_CONFIG };
    }
    const raw = file.textSync();
    if (!raw.trim()) {
      return { ...DEFAULT_LOCK_CONFIG };
    }
    const parsed = JSON.parse(raw);
    const hasHash = Boolean(parsed?.saltBase64 && parsed?.hashBase64);
    return {
      enabled: Boolean(parsed?.enabled && hasHash),
      biometricEnabled: Boolean(parsed?.biometricEnabled && hasHash),
      timeoutSeconds: Number.isFinite(parsed?.timeoutSeconds)
        ? Math.max(0, parsed.timeoutSeconds)
        : DEFAULT_LOCK_CONFIG.timeoutSeconds,
      saltBase64: typeof parsed?.saltBase64 === 'string' ? parsed.saltBase64 : '',
      hashBase64: typeof parsed?.hashBase64 === 'string' ? parsed.hashBase64 : '',
      iterations: Number.isFinite(parsed?.iterations) ? parsed.iterations : 120000,
      failedAttempts: Number.isFinite(parsed?.failedAttempts) ? Math.max(0, parsed.failedAttempts) : 0,
      lockoutUntilMs: Number.isFinite(parsed?.lockoutUntilMs) ? Math.max(0, parsed.lockoutUntilMs) : 0,
    };
  } catch {
    return { ...DEFAULT_LOCK_CONFIG };
  }
}

export async function saveLockConfig(nextConfig) {
  const file = getLockFile();
  await file.write(JSON.stringify(nextConfig, null, 2));
  return nextConfig;
}

export function isLockNativeAvailable() {
  return Boolean(DocScanLock && typeof DocScanLock.hashPin === 'function');
}

export async function checkBiometricAvailable() {
  if (!DocScanLock || typeof DocScanLock.isBiometricAvailable !== 'function') {
    return false;
  }
  try {
    return Boolean(await DocScanLock.isBiometricAvailable());
  } catch {
    return false;
  }
}

export async function promptBiometricUnlock() {
  if (!DocScanLock || typeof DocScanLock.authenticateBiometric !== 'function') {
    return false;
  }
  await DocScanLock.authenticateBiometric(
    'Unlock DocScan',
    'Use your fingerprint to access your scanned documents'
  );
  return true;
}

export async function enablePinLock(pin, { biometricEnabled = false, timeoutSeconds = 60 } = {}) {
  if (!isValidPinFormat(pin)) {
    throw new Error('PIN must be 6 to 12 digits.');
  }
  if (!isLockNativeAvailable()) {
    throw new Error('App lock requires the Android native build.');
  }
  const hashed = await DocScanLock.hashPin(pin);
  const next = {
    enabled: true,
    biometricEnabled: Boolean(biometricEnabled),
    timeoutSeconds: Number.isFinite(timeoutSeconds) ? timeoutSeconds : 60,
    saltBase64: hashed.saltBase64,
    hashBase64: hashed.hashBase64,
    iterations: hashed.iterations,
    failedAttempts: 0,
    lockoutUntilMs: 0,
  };
  return saveLockConfig(next);
}

export async function updateLockPreferences({ biometricEnabled, timeoutSeconds }) {
  const current = loadLockConfigSync();
  const next = {
    ...current,
    ...(biometricEnabled !== undefined ? { biometricEnabled: Boolean(biometricEnabled) } : {}),
    ...(timeoutSeconds !== undefined ? { timeoutSeconds: Math.max(0, Number(timeoutSeconds) || 0) } : {}),
  };
  return saveLockConfig(next);
}

export async function disablePinLock() {
  return saveLockConfig({ ...DEFAULT_LOCK_CONFIG });
}

export async function verifyPinWithBackoff(pin) {
  const current = loadLockConfigSync();
  if (!current.enabled || !current.saltBase64 || !current.hashBase64) {
    return { ok: true, remainingLockoutMs: 0, failedAttempts: 0 };
  }
  const now = Date.now();
  if (current.lockoutUntilMs > now) {
    return {
      ok: false,
      lockedOut: true,
      remainingLockoutMs: current.lockoutUntilMs - now,
      failedAttempts: current.failedAttempts,
    };
  }
  if (!isLockNativeAvailable()) {
    throw new Error('App lock requires the Android native build.');
  }

  const match = await DocScanLock.verifyPin(
    String(pin || ''),
    current.saltBase64,
    current.hashBase64,
    current.iterations
  );

  if (match) {
    await saveLockConfig({ ...current, failedAttempts: 0, lockoutUntilMs: 0 });
    return { ok: true, remainingLockoutMs: 0, failedAttempts: 0 };
  }

  const failedAttempts = current.failedAttempts + 1;
  const delayMs = computeLockoutDelayMs(failedAttempts);
  const lockoutUntilMs = delayMs > 0 ? Date.now() + delayMs : 0;
  await saveLockConfig({ ...current, failedAttempts, lockoutUntilMs });
  return {
    ok: false,
    lockedOut: delayMs > 0,
    remainingLockoutMs: delayMs,
    failedAttempts,
  };
}

export async function resetLockFailedAttempts() {
  const current = loadLockConfigSync();
  if (current.failedAttempts > 0 || current.lockoutUntilMs > 0) {
    await saveLockConfig({ ...current, failedAttempts: 0, lockoutUntilMs: 0 });
  }
}
