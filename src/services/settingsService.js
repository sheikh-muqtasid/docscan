// settingsService.js - Persists app preferences (theme mode, PDF page size, traceable watermark identity) locally.

import { Directory, File, Paths } from 'expo-file-system';

const SETTINGS_FILE = 'app_settings.json';

export const DEFAULT_SETTINGS = {
  themeMode: 'system', // 'system' | 'light' | 'dark'
  pdfPageSize: 'auto_a4', // 'auto_a4' | 'fit_to_scan' | 'a4_portrait'
  watermarkUserName: '',
  watermarkOffice: '',
  blockScreenshots: false,
  screenshotsDefaultMigrated: true,
};

const VALID_THEME_MODES = new Set(['system', 'light', 'dark']);
const VALID_PAGE_SIZES = new Set(['auto_a4', 'fit_to_scan', 'a4_portrait']);

function getSettingsFile() {
  const dir = new Directory(Paths.document, 'scans');
  dir.create({ intermediates: true, idempotent: true });
  return new File(dir, SETTINGS_FILE);
}

export function loadSettingsSync() {
  try {
    const file = getSettingsFile();
    if (!file.exists) {
      return { ...DEFAULT_SETTINGS };
    }
    const raw = file.textSync();
    if (!raw.trim()) {
      return { ...DEFAULT_SETTINGS };
    }
    const parsed = JSON.parse(raw);
    return {
      themeMode: VALID_THEME_MODES.has(parsed?.themeMode)
        ? parsed.themeMode
        : DEFAULT_SETTINGS.themeMode,
      pdfPageSize: VALID_PAGE_SIZES.has(parsed?.pdfPageSize)
        ? parsed.pdfPageSize
        : DEFAULT_SETTINGS.pdfPageSize,
      watermarkUserName:
        typeof parsed?.watermarkUserName === 'string' ? parsed.watermarkUserName : '',
      watermarkOffice:
        typeof parsed?.watermarkOffice === 'string' ? parsed.watermarkOffice : '',
      blockScreenshots:
        parsed?.screenshotsDefaultMigrated === true && typeof parsed?.blockScreenshots === 'boolean'
          ? parsed.blockScreenshots
          : false,
      screenshotsDefaultMigrated: true,
    };
  } catch (error) {
    console.warn('Could not read app settings:', error?.message || 'unknown_error');
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(partial) {
  const current = loadSettingsSync();
  const next = {
    themeMode: VALID_THEME_MODES.has(partial?.themeMode)
      ? partial.themeMode
      : current.themeMode,
    pdfPageSize: VALID_PAGE_SIZES.has(partial?.pdfPageSize)
      ? partial.pdfPageSize
      : current.pdfPageSize,
    watermarkUserName:
      typeof partial?.watermarkUserName === 'string'
        ? partial.watermarkUserName.trim().slice(0, 60)
        : current.watermarkUserName,
    watermarkOffice:
      typeof partial?.watermarkOffice === 'string'
        ? partial.watermarkOffice.trim().slice(0, 80)
        : current.watermarkOffice,
    blockScreenshots:
      typeof partial?.blockScreenshots === 'boolean'
        ? partial.blockScreenshots
        : current.blockScreenshots,
    screenshotsDefaultMigrated: true,
  };
  const file = getSettingsFile();
  await file.write(JSON.stringify(next, null, 2));
  return next;
}
