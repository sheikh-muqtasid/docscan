// translationService.js - On-device English <-> Urdu translation via Google ML Kit Translation.
// Downloads language models (~30 MB each) only with user permission, with Wi-Fi-only option.
// Never logs text or translations.

import { NativeModules } from 'react-native';

const { DocScanTranslate } = NativeModules;

export const MODEL_APPROX_SIZE_MB = 30;
export const TRANSLATION_DISCLAIMER = 'Machine translation. Check before official use.';
export const GOOGLE_TRANSLATION_ATTRIBUTION = 'Powered by Google ML Kit on-device translation';

export function isTranslationAvailable() {
  return Boolean(DocScanTranslate && typeof DocScanTranslate.translateText === 'function');
}

export async function getTranslationModelStatus() {
  if (!isTranslationAvailable()) {
    return { en: false, ur: false, nativeAvailable: false };
  }
  const status = await DocScanTranslate.getModelStatus();
  return {
    en: Boolean(status?.en),
    ur: Boolean(status?.ur),
    nativeAvailable: true,
  };
}

export async function downloadTranslationModel(languageCode, wifiOnly = true) {
  if (!isTranslationAvailable()) {
    throw new Error('On-device translation requires the Android native build.');
  }
  return DocScanTranslate.downloadModel(languageCode, Boolean(wifiOnly));
}

export async function deleteTranslationModel(languageCode) {
  if (!isTranslationAvailable()) {
    throw new Error('On-device translation requires the Android native build.');
  }
  return DocScanTranslate.deleteModel(languageCode);
}

export async function translateTextOffline({ text, sourceLang = 'en', targetLang = 'ur' }) {
  if (!isTranslationAvailable()) {
    throw new Error('On-device translation requires the Android native build.');
  }
  if (!String(text || '').trim()) {
    return '';
  }
  return DocScanTranslate.translateText(String(text), sourceLang, targetLang);
}
