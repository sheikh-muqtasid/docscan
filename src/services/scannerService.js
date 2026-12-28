// Opens Google's ML Kit scanner in native builds, or expo-image-picker when running in Expo Go.

import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Alert, Platform, ToastAndroid } from 'react-native';

function isExpoGo() {
  return Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}

/**
 * Checks whether a rejected scanner error represents the user cancelling the flow.
 * Input: error (unknown).
 * Returns: true if the error message contains "cancel" (case-insensitive).
 */
function isCancelError(error) {
  const message =
    typeof error === 'string'
      ? error
      : typeof error?.message === 'string'
        ? error.message
        : '';
  return message.toLowerCase().includes('cancel');
}

function chooseExpoGoSource(title = 'Scan or Upload') {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };

    Alert.alert(
      title,
      'Choose a photo source (Expo Go mode — no auto edge crop)',
      [
        { text: 'Take Photo', onPress: () => finish('camera') },
        { text: 'Choose from Gallery', onPress: () => finish('gallery') },
        { text: 'Cancel', style: 'cancel', onPress: () => finish(null) },
      ],
      { cancelable: true, onDismiss: () => finish(null) }
    );
  });
}

async function openExpoGoPicker({ maxNumDocuments = 20, title = 'Scan or Upload' } = {}) {
  const source = await chooseExpoGoSource(title);
  if (!source) {
    return null;
  }

  const ImagePicker = require('expo-image-picker');
  let result;

  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      throw new Error('Camera permission is required to take a photo.');
    }
    result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 1,
    });
  } else {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      throw new Error('Photo library permission is required to choose photos.');
    }
    const isSingle = maxNumDocuments === 1;
    result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: !isSingle,
      ...(isSingle ? {} : { selectionLimit: maxNumDocuments }),
      quality: 1,
    });
  }

  if (result?.canceled) {
    return null;
  }

  const pages = Array.isArray(result?.assets)
    ? result.assets
        .filter((asset) => typeof asset?.uri === 'string' && asset.uri.trim().length > 0)
        .map((asset) => ({ uri: asset.uri.trim() }))
    : [];

  if (pages.length === 0) {
    return null;
  }

  return { pages, pageCount: pages.length };
}

/**
 * Opens the device photo library directly so the user can import up to 20 images.
 * Inputs: none.
 * Returns: Promise<{ pages: Array<{ uri: string }>, pageCount: number } | null>.
 */
export async function openGalleryPicker() {
  try {
    const ImagePicker = require('expo-image-picker');
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      throw new Error('Photo library permission is required to choose photos.');
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 20,
      quality: 1,
    });
    if (result?.canceled) {
      return null;
    }
    const pages = Array.isArray(result?.assets)
      ? result.assets
          .filter((asset) => typeof asset?.uri === 'string' && asset.uri.trim().length > 0)
          .map((asset) => ({ uri: asset.uri.trim() }))
      : [];
    if (pages.length === 0) {
      return null;
    }
    return { pages, pageCount: pages.length };
  } catch (error) {
    if (isCancelError(error)) {
      return null;
    }
    throw error;
  }
}

/**
 * Opens Google's ML Kit document scanner in native builds (Android APK), or falls back to
 * expo-image-picker (camera or multi-photo gallery) when running inside Expo Go.
 * Inputs: none.
 * Returns: Promise<{ pages: Array<{ uri: string }>, pageCount: number } | null>.
 * Returns null when the user cancels; throws if no pages are returned or scanning fails.
 */
export async function openDocumentScanner() {
  try {
    if (isExpoGo()) {
      return await openExpoGoPicker();
    }

    // Lazy require so Expo Go never loads NitroModules / ExpoDocumentScanner at startup.
    const { scanDocument } = require('expo-document-scanner');
    const result = await scanDocument({
      galleryImportAllowed: true,
      scannerMode: 'base',
      includePdf: false,
      maxNumDocuments: 20,
    });

    const pages = Array.isArray(result?.pages)
      ? result.pages
          .filter((page) => typeof page?.uri === 'string' && page.uri.trim().length > 0)
          .map((page) => ({ uri: page.uri.trim() }))
      : [];

    if (pages.length === 0) {
      throw new Error('Document scanner returned no pages.');
    }

    return { pages, pageCount: pages.length };
  } catch (error) {
    if (isCancelError(error)) {
      return null;
    }
    throw error;
  }
}

/**
 * Opens Google's ML Kit document scanner in native builds (Android APK), or falls back to
 * expo-image-picker (camera or single-photo gallery) when running inside Expo Go, capturing
 * exactly one page (used for ID card front/back or passport scans).
 * Input: sideLabel (string, optional, e.g. "Front" or "Back").
 * Returns: Promise<{ uri: string } | null>.
 * Returns null when the user cancels; throws if no page is returned or scanning fails.
 */
export async function openSinglePageScanner(sideLabel) {
  try {
    if (isExpoGo()) {
      const title = sideLabel ? `ID Card (${sideLabel})` : 'Scan ID Card';
      const result = await openExpoGoPicker({ maxNumDocuments: 1, title });
      const firstPage = result?.pages?.[0];
      return firstPage?.uri ? { uri: firstPage.uri } : null;
    }

    if (Platform.OS === 'android' && sideLabel) {
      const hint =
        sideLabel === 'Front' || sideLabel === 'Back'
          ? `Scan ${sideLabel.toUpperCase()} side of ID card`
          : `Scan ${sideLabel}`;
      ToastAndroid.show(hint, ToastAndroid.LONG);
    }

    // Lazy require so Expo Go never loads NitroModules / ExpoDocumentScanner at startup.
    const { scanDocument } = require('expo-document-scanner');
    const result = await scanDocument({
      galleryImportAllowed: true,
      scannerMode: 'base',
      includePdf: false,
      maxNumDocuments: 1,
    });

    const pages = Array.isArray(result?.pages)
      ? result.pages
          .filter((page) => typeof page?.uri === 'string' && page.uri.trim().length > 0)
          .map((page) => ({ uri: page.uri.trim() }))
      : [];

    if (pages.length === 0) {
      throw new Error('Document scanner returned no pages.');
    }

    return { uri: pages[0].uri };
  } catch (error) {
    if (isCancelError(error)) {
      return null;
    }
    throw error;
  }
}
