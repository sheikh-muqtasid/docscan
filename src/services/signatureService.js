// signatureService.js - Saves, loads, and deletes reusable transparent "Signature image" PNGs locally.
// Never logs names, paths, or signature data.

import { Directory, File, Paths } from 'expo-file-system';

const SIGNATURES_DIR = 'signatures';
const SIGNATURES_META = 'signatures.json';

function getDir() {
  const dir = new Directory(Paths.document, 'scans', SIGNATURES_DIR);
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function getMetaFile() {
  return new File(getDir(), SIGNATURES_META);
}

function isSafeName(fileName) {
  return (
    typeof fileName === 'string' &&
    fileName.length > 0 &&
    !fileName.includes('/') &&
    !fileName.includes('\\') &&
    fileName !== '.' &&
    fileName !== '..'
  );
}

async function readMetaSafe() {
  try {
    const file = getMetaFile();
    if (!file.exists) {
      return [];
    }
    const raw = await file.text();
    if (!raw.trim()) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        isSafeName(item.fileName)
    );
  } catch {
    return [];
  }
}

async function writeMeta(list) {
  await getMetaFile().write(JSON.stringify(list, null, 2));
}

export async function loadSignatures() {
  const dir = getDir();
  const list = await readMetaSafe();
  return list.filter((item) => new File(dir, item.fileName).exists);
}

export async function loadSignatureBase64Map(signatures = null) {
  const list = signatures || (await loadSignatures());
  const dir = getDir();
  const map = {};
  for (const item of list) {
    try {
      const f = new File(dir, item.fileName);
      if (f.exists) {
        map[item.id] = await f.base64();
      }
    } catch {
      // Skip unreadable entry.
    }
  }
  return map;
}

export async function saveSignature({ name, pngBase64, aspectRatio = 2.5 }) {
  if (typeof pngBase64 !== 'string' || !pngBase64.trim()) {
    throw new Error('Missing signature image.');
  }
  const clean = pngBase64.startsWith('data:')
    ? pngBase64.slice(pngBase64.indexOf(',') + 1)
    : pngBase64;
  const id = `sig-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const fileName = `${id}.png`;
  const dir = getDir();
  const file = new File(dir, fileName);
  await file.write(clean, { encoding: 'base64' });

  const entry = {
    id,
    name: String(name || '').trim().slice(0, 40) || 'Signature image',
    fileName,
    aspectRatio: Number.isFinite(aspectRatio) && aspectRatio > 0.2 ? aspectRatio : 2.5,
    createdAt: new Date().toISOString(),
  };

  const existing = await readMetaSafe();
  const next = [entry, ...existing];
  await writeMeta(next);
  return { signature: entry, signatures: next, pngBase64: clean };
}

export async function deleteSignature(id) {
  const dir = getDir();
  const existing = await readMetaSafe();
  const target = existing.find((item) => item.id === id);
  if (target) {
    try {
      const f = new File(dir, target.fileName);
      if (f.exists) {
        f.delete();
      }
    } catch {
      // Ignore cleanup error.
    }
  }
  const remaining = existing.filter((item) => item.id !== id);
  await writeMeta(remaining);
  return remaining;
}
