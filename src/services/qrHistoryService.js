// qrHistoryService.js - Local-only QR history storage (OFF by default, last 50 items max).
// Never saves WiFi passwords or payment codes. Never logs QR content.

import { Directory, File, Paths } from 'expo-file-system';
import { canSaveQrToHistory, parseQrContent } from './qrService';

const SCANS_FOLDER_NAME = 'scans';
const QR_HISTORY_FILE = 'qr_history.json';
const MAX_HISTORY_ITEMS = 50;

function getHistoryFile() {
  const dir = new Directory(Paths.document, SCANS_FOLDER_NAME);
  dir.create({ intermediates: true, idempotent: true });
  return new File(dir, QR_HISTORY_FILE);
}

const DEFAULT_STATE = {
  historyEnabled: false,
  items: [],
};

export async function loadQrHistoryState() {
  try {
    const file = getHistoryFile();
    if (!file.exists) {
      return { ...DEFAULT_STATE, items: [] };
    }
    const text = await file.text();
    if (!text.trim()) {
      return { ...DEFAULT_STATE, items: [] };
    }
    const parsed = JSON.parse(text);
    const historyEnabled = Boolean(parsed?.historyEnabled);
    const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
    const safeItems = rawItems
      .filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          typeof item.raw === 'string' &&
          typeof item.type === 'string' &&
          item.type !== 'wifi' &&
          item.type !== 'payment'
      )
      .slice(0, MAX_HISTORY_ITEMS);
    return { historyEnabled, items: safeItems };
  } catch {
    return { ...DEFAULT_STATE, items: [] };
  }
}

async function writeQrHistoryState(state) {
  const file = getHistoryFile();
  await file.write(
    JSON.stringify(
      {
        historyEnabled: Boolean(state.historyEnabled),
        items: Array.isArray(state.items) ? state.items.slice(0, MAX_HISTORY_ITEMS) : [],
      },
      null,
      2
    )
  );
}

export async function setQrHistoryEnabled(enabled) {
  const current = await loadQrHistoryState();
  const next = {
    historyEnabled: Boolean(enabled),
    items: current.items,
  };
  await writeQrHistoryState(next);
  return next;
}

export async function saveQrToHistoryIfAllowed(rawText) {
  const current = await loadQrHistoryState();
  if (!current.historyEnabled) {
    return current;
  }
  const parsed = parseQrContent(rawText);
  if (!canSaveQrToHistory(parsed)) {
    return current;
  }
  const entry = {
    id: `qr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type: parsed.type,
    label: parsed.label,
    raw: parsed.raw,
    createdAt: new Date().toISOString(),
  };
  const deduped = current.items.filter((item) => item.raw !== entry.raw);
  const next = {
    historyEnabled: true,
    items: [entry, ...deduped].slice(0, MAX_HISTORY_ITEMS),
  };
  await writeQrHistoryState(next);
  return next;
}

export async function clearQrHistory() {
  const current = await loadQrHistoryState();
  const next = {
    historyEnabled: current.historyEnabled,
    items: [],
  };
  await writeQrHistoryState(next);
  return next;
}
