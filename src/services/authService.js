// authService.js - Native Android Google / Gmail Sign-In (basic login).
// Uses @react-native-google-signin/google-signin (Android account picker, no browser redirect).
// Never uploads documents and never logs tokens, emails, or personal info.

import {
  GoogleSignin,
  isCancelledResponse,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { Directory, File, Paths } from 'expo-file-system';
import { decryptStringFromBase64, encryptStringToBase64, isCryptoAvailable } from './cryptoService';

const ACCOUNT_FILE = 'account.enc';
let configured = false;

function ensureConfigured() {
  if (configured) return;
  GoogleSignin.configure({
    scopes: ['profile', 'email'],
  });
  configured = true;
}

function getAccountFile() {
  const dir = new Directory(Paths.document, 'scans');
  dir.create({ intermediates: true, idempotent: true });
  return new File(dir, ACCOUNT_FILE);
}

export async function loadAccount() {
  try {
    const file = getAccountFile();
    if (!file.exists) {
      return null;
    }
    const raw = (await file.text()).trim();
    if (!raw) {
      return null;
    }
    let json = raw;
    if (!raw.startsWith('{')) {
      json = await decryptStringFromBase64(raw);
    }
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed.email !== 'string' || !parsed.email.includes('@')) {
      return null;
    }
    return {
      email: parsed.email,
      name: typeof parsed.name === 'string' ? parsed.name : '',
      signedInAt: typeof parsed.signedInAt === 'string' ? parsed.signedInAt : '',
    };
  } catch {
    return null;
  }
}

export async function saveAccount(profile) {
  const safe = {
    email: String(profile?.email || '').trim().slice(0, 120),
    name: String(profile?.name || '').trim().slice(0, 80),
    signedInAt: profile?.signedInAt || new Date().toISOString(),
  };
  if (!safe.email || !safe.email.includes('@')) {
    throw new Error('Could not read a valid Gmail address from Google.');
  }
  const file = getAccountFile();
  const payload = JSON.stringify(safe);
  const toWrite = isCryptoAvailable() ? await encryptStringToBase64(payload) : payload;
  await file.write(toWrite);
  return safe;
}

export async function clearAccount() {
  try {
    const file = getAccountFile();
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore delete failure.
  }
}

/**
 * Opens Android's native Google account chooser popup.
 * Returns the saved profile on success, or null if cancelled.
 */
export async function signInWithGoogle() {
  ensureConfigured();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  try {
    const response = await GoogleSignin.signIn();
    if (isCancelledResponse(response)) {
      return null;
    }
    if (!isSuccessResponse(response)) {
      return null;
    }
    const user = response.data?.user;
    if (!user?.email) {
      throw new Error('Google did not return an email address.');
    }
    return await saveAccount({
      email: user.email,
      name: user.name || user.givenName || '',
    });
  } catch (error) {
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) {
        return null;
      }
      if (error.code === statusCodes.IN_PROGRESS) {
        throw new Error('Sign-in is already open. Please finish choosing an account.');
      }
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error('Google Play services are not available on this phone.');
      }
      throw new Error(
        `Google sign-in failed (${error.code}). Check Google Play services, internet connection, and Android Client ID SHA-1.`
      );
    }
    throw new Error(error?.message || 'Could not complete Google sign-in.');
  }
}

export async function signOutFromGoogle() {
  ensureConfigured();
  try {
    await GoogleSignin.signOut();
  } catch {
    // Local sign-out always proceeds even if offline.
  }
  await clearAccount();
}

/**
 * Signs out of the cached Google session and immediately opens the native
 * account picker so the user can choose a different Gmail account.
 */
export async function switchGoogleAccount() {
  ensureConfigured();
  try {
    await GoogleSignin.signOut();
  } catch {
    // Continue to picker even if signOut fails.
  }
  return signInWithGoogle();
}
