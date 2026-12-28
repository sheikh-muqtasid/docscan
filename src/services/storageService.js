// storageService.js - Manages persistent PDFs, page JPGs, and folders inside <document directory>/scans/.
// Backwards-compatible: old documents without jpgFileNames or folderId continue to load untouched.
// Never logs document names, folder names, filenames, or file contents.

import { Directory, File, Paths } from 'expo-file-system';
import {
  decryptFileToTempCache,
  decryptStringFromBase64,
  deleteTempFileQuietly,
  encryptFileToPath,
  encryptStringToBase64,
  isCryptoAvailable,
  isEncryptedFileName,
} from './cryptoService';
import { purgeCachedFilesMatching } from './thumbnailService';

const SCANS_FOLDER_NAME = 'scans';
const METADATA_FILE_NAME = 'documents.json';
const METADATA_ENC_FILE_NAME = 'documents.enc';
const FOLDERS_FILE_NAME = 'folders.json';
const FOLDERS_ENC_FILE_NAME = 'folders.enc';

function getScansDirectory() {
  return new Directory(Paths.document, SCANS_FOLDER_NAME);
}

function getMetadataFile() {
  return new File(getScansDirectory(), METADATA_FILE_NAME);
}

function getMetadataEncFile() {
  return new File(getScansDirectory(), METADATA_ENC_FILE_NAME);
}

function getFoldersFile() {
  return new File(getScansDirectory(), FOLDERS_FILE_NAME);
}

function getFoldersEncFile() {
  return new File(getScansDirectory(), FOLDERS_ENC_FILE_NAME);
}

function ensureScansDirectory() {
  const scansDir = getScansDirectory();
  scansDir.create({ intermediates: true, idempotent: true });
  return scansDir;
}

function isSafeFileNameOnly(fileName) {
  return (
    typeof fileName === 'string' &&
    fileName.length > 0 &&
    !fileName.includes('/') &&
    !fileName.includes('\\') &&
    fileName !== '.' &&
    fileName !== '..'
  );
}

function isValidDocumentEntry(entry) {
  const hasValidBase =
    entry !== null &&
    typeof entry === 'object' &&
    typeof entry.id === 'string' &&
    entry.id.length > 0 &&
    typeof entry.name === 'string' &&
    isSafeFileNameOnly(entry.fileName) &&
    typeof entry.createdAt === 'string' &&
    typeof entry.pageCount === 'number' &&
    Number.isFinite(entry.pageCount) &&
    typeof entry.size === 'number' &&
    Number.isFinite(entry.size);

  if (!hasValidBase) {
    return false;
  }
  if (entry.jpgFileNames !== undefined && !Array.isArray(entry.jpgFileNames)) {
    return false;
  }
  if (
    entry.folderId !== undefined &&
    entry.folderId !== null &&
    typeof entry.folderId !== 'string'
  ) {
    return false;
  }
  if (entry.qrCodes !== undefined && !Array.isArray(entry.qrCodes)) {
    return false;
  }
  return true;
}

function isValidFolderEntry(entry) {
  return (
    entry !== null &&
    typeof entry === 'object' &&
    typeof entry.id === 'string' &&
    entry.id.length > 0 &&
    typeof entry.name === 'string' &&
    entry.name.trim().length > 0 &&
    typeof entry.createdAt === 'string'
  );
}

function sortNewestFirst(documents) {
  return [...documents].sort((a, b) => {
    const timeA = Date.parse(a.createdAt) || 0;
    const timeB = Date.parse(b.createdAt) || 0;
    return timeB - timeA;
  });
}

function sortFoldersByName(folders) {
  return [...folders].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  );
}

async function readMetadataSafe() {
  try {
    ensureScansDirectory();
    const encFile = getMetadataEncFile();
    if (encFile.exists && isCryptoAvailable()) {
      const b64 = await encFile.text();
      if (b64.trim()) {
        const decrypted = await decryptStringFromBase64(b64.trim());
        const parsed = JSON.parse(decrypted);
        if (Array.isArray(parsed)) {
          return parsed.filter(isValidDocumentEntry);
        }
      }
    }
    const metadataFile = getMetadataFile();
    if (!metadataFile.exists) {
      return [];
    }
    const rawText = await metadataFile.text();
    if (!rawText.trim()) {
      return [];
    }
    const parsed = JSON.parse(rawText);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const valid = parsed.filter(isValidDocumentEntry);
    // Migrate legacy plaintext metadata to encrypted storage once verified.
    if (isCryptoAvailable()) {
      try {
        await writeMetadata(valid);
        const verify = await decryptStringFromBase64((await getMetadataEncFile().text()).trim());
        if (Array.isArray(JSON.parse(verify))) {
          metadataFile.delete();
        }
      } catch {
        // Keep legacy file safe if migration fails.
      }
    }
    return valid;
  } catch {
    return [];
  }
}

async function writeMetadata(documents) {
  ensureScansDirectory();
  const payload = JSON.stringify(documents, null, 2);
  if (isCryptoAvailable()) {
    const encrypted = await encryptStringToBase64(payload);
    await getMetadataEncFile().write(encrypted);
    return;
  }
  await getMetadataFile().write(payload);
}

async function readFoldersSafe() {
  try {
    ensureScansDirectory();
    const encFile = getFoldersEncFile();
    if (encFile.exists && isCryptoAvailable()) {
      const b64 = await encFile.text();
      if (b64.trim()) {
        const decrypted = await decryptStringFromBase64(b64.trim());
        const parsed = JSON.parse(decrypted);
        if (Array.isArray(parsed)) {
          return parsed.filter(isValidFolderEntry);
        }
      }
    }
    const foldersFile = getFoldersFile();
    if (!foldersFile.exists) {
      return [];
    }
    const rawText = await foldersFile.text();
    if (!rawText.trim()) {
      return [];
    }
    const parsed = JSON.parse(rawText);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const valid = parsed.filter(isValidFolderEntry);
    if (isCryptoAvailable()) {
      try {
        await writeFolders(valid);
        const verify = await decryptStringFromBase64((await getFoldersEncFile().text()).trim());
        if (Array.isArray(JSON.parse(verify))) {
          foldersFile.delete();
        }
      } catch {
        // Keep legacy file safe if migration fails.
      }
    }
    return valid;
  } catch {
    return [];
  }
}

async function writeFolders(folders) {
  ensureScansDirectory();
  const payload = JSON.stringify(folders, null, 2);
  if (isCryptoAvailable()) {
    const encrypted = await encryptStringToBase64(payload);
    await getFoldersEncFile().write(encrypted);
    return;
  }
  await getFoldersFile().write(payload);
}

/**
 * Decrypts a stored PDF or JPG into private cache so viewers/OCR/editors can read it.
 */
export async function decryptStoredFileToTemp(fileName) {
  const sourceFile = getDocumentFile(fileName);
  if (!sourceFile.exists) {
    throw new Error('Stored file could not be found.');
  }
  const cleanExt = isEncryptedFileName(fileName)
    ? fileName.replace(/\.enc$/, '').split('.').pop() || 'tmp'
    : fileName.split('.').pop() || 'tmp';
  const tempFile = await decryptFileToTempCache(
    sourceFile,
    `docscan_dec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${cleanExt}`
  );
  return tempFile.uri;
}

function createId() {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `${Date.now()}-${randomPart}`;
}

function deleteFileQuietly(scansDir, fileName) {
  if (!isSafeFileNameOnly(fileName)) {
    return;
  }
  try {
    const file = new File(scansDir, fileName);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore file cleanup failures.
  }
}

function deleteDocumentFiles(scansDir, entry) {
  if (!entry) {
    return;
  }
  deleteFileQuietly(scansDir, entry.fileName);
  if (Array.isArray(entry.jpgFileNames)) {
    for (const jpgName of entry.jpgFileNames) {
      deleteFileQuietly(scansDir, jpgName);
    }
  }
}

/**
 * Returns a File reference for a stored PDF or JPG given its filename only.
 */
export function getDocumentFile(fileName) {
  if (!isSafeFileNameOnly(fileName)) {
    throw new Error('Invalid document file name.');
  }
  return new File(getScansDirectory(), fileName);
}

async function migrateLegacyFileToEncrypted(scansDir, plainName) {
  if (!isCryptoAvailable() || !isSafeFileNameOnly(plainName) || isEncryptedFileName(plainName)) {
    return plainName;
  }
  const plainFile = new File(scansDir, plainName);
  if (!plainFile.exists) {
    return plainName;
  }
  const encName = `${plainName}.enc`;
  const encFile = new File(scansDir, encName);
  try {
    await encryptFileToPath(plainFile.uri, encFile.uri);
    if (!encFile.exists || encFile.size <= 28) {
      deleteFileQuietly(scansDir, encName);
      return plainName;
    }
    // Verify the encrypted file decrypts cleanly before removing the original plaintext copy.
    const verifyTmp = await decryptFileToTempCache(
      encFile,
      `docscan_verify_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.tmp`
    );
    const verifiedOk = verifyTmp.exists && verifyTmp.size === plainFile.size;
    deleteTempFileQuietly(verifyTmp);
    if (!verifiedOk) {
      deleteFileQuietly(scansDir, encName);
      return plainName;
    }
    return encName;
  } catch {
    deleteFileQuietly(scansDir, encName);
    return plainName;
  }
}

/**
 * Loads all saved documents from encrypted metadata (migrating legacy plaintext files safely).
 */
export async function loadDocuments() {
  const entries = await readMetadataSafe();
  const scansDir = ensureScansDirectory();
  let migratedAny = false;
  const oldPlainFilesToRemove = [];
  const nextEntries = [];

  for (const entry of entries) {
    const pdfFile = new File(scansDir, entry.fileName);
    if (!pdfFile.exists) {
      continue;
    }
    let finalFileName = entry.fileName;
    if (isCryptoAvailable() && !isEncryptedFileName(entry.fileName)) {
      const migratedName = await migrateLegacyFileToEncrypted(scansDir, entry.fileName);
      if (migratedName !== entry.fileName) {
        oldPlainFilesToRemove.push(entry.fileName);
        finalFileName = migratedName;
        migratedAny = true;
      }
    }

    let finalJpgs = entry.jpgFileNames;
    if (Array.isArray(entry.jpgFileNames)) {
      finalJpgs = [];
      for (const name of entry.jpgFileNames) {
        if (!isSafeFileNameOnly(name) || !new File(scansDir, name).exists) {
          continue;
        }
        if (isCryptoAvailable() && !isEncryptedFileName(name)) {
          const migratedJpg = await migrateLegacyFileToEncrypted(scansDir, name);
          if (migratedJpg !== name) {
            oldPlainFilesToRemove.push(name);
            migratedAny = true;
          }
          finalJpgs.push(migratedJpg);
        } else {
          finalJpgs.push(name);
        }
      }
    }

    nextEntries.push({
      ...entry,
      fileName: finalFileName,
      folderId: typeof entry.folderId === 'string' && entry.folderId ? entry.folderId : null,
      ...(Array.isArray(finalJpgs) ? { jpgFileNames: finalJpgs } : {}),
    });
  }

  if (migratedAny) {
    await writeMetadata(nextEntries);
    for (const oldName of oldPlainFilesToRemove) {
      deleteFileQuietly(scansDir, oldName);
    }
  }

  return sortNewestFirst(nextEntries);
}

/**
 * Loads all folders from scans/folders.json sorted alphabetically.
 */
export async function loadFolders() {
  const folders = await readFoldersSafe();
  return sortFoldersByName(folders);
}

/**
 * Saves a scanned PDF (and optional page JPGs) inside scans/ and records metadata.
 */
export async function saveDocument({
  pdfUri,
  name,
  pageCount,
  pageJpgUris = [],
  folderId = null,
  qrCodes = [],
}) {
  if (typeof pdfUri !== 'string' || !pdfUri.trim()) {
    throw new Error('Missing PDF URI.');
  }

  const scansDir = ensureScansDirectory();
  const id = createId();
  const useEnc = isCryptoAvailable();
  const fileName = useEnc ? `${id}.pdf.enc` : `${id}.pdf`;
  const sourceFile = new File(pdfUri);
  const destinationFile = new File(scansDir, fileName);
  const savedJpgFileNames = [];

  if (useEnc) {
    await encryptFileToPath(sourceFile.uri, destinationFile.uri);
  } else {
    await sourceFile.copy(destinationFile, { overwrite: true });
  }

  const savedFile = new File(scansDir, fileName);
  if (!savedFile.exists || savedFile.size <= 0) {
    deleteFileQuietly(scansDir, fileName);
    throw new Error('Saved PDF file is missing or empty.');
  }

  if (Array.isArray(pageJpgUris)) {
    for (let i = 0; i < pageJpgUris.length; i += 1) {
      const jpgUri = pageJpgUris[i];
      if (typeof jpgUri !== 'string' || !jpgUri.trim()) {
        continue;
      }
      try {
        const jpgFileName = useEnc ? `${id}_p${i + 1}.jpg.enc` : `${id}_p${i + 1}.jpg`;
        const srcJpg = new File(jpgUri);
        if (!srcJpg.exists) {
          continue;
        }
        const destJpg = new File(scansDir, jpgFileName);
        if (useEnc) {
          await encryptFileToPath(srcJpg.uri, destJpg.uri);
        } else {
          await srcJpg.copy(destJpg, { overwrite: true });
        }
        const verifiedJpg = new File(scansDir, jpgFileName);
        if (verifiedJpg.exists && verifiedJpg.size > 0) {
          savedJpgFileNames.push(jpgFileName);
        } else {
          deleteFileQuietly(scansDir, jpgFileName);
        }
      } catch {
        // Keep PDF even if one JPG copy fails.
      } finally {
        deleteTempFileQuietly(jpgUri);
      }
    }
  }

  const cleanQrCodes = Array.isArray(qrCodes)
    ? Array.from(new Set(qrCodes.filter((c) => typeof c === 'string' && c.length > 0)))
    : [];

  const document = {
    id,
    name: typeof name === 'string' && name.trim() ? name.trim() : 'DocScan',
    fileName,
    createdAt: new Date().toISOString(),
    pageCount: Number.isFinite(pageCount) && pageCount > 0 ? Math.floor(pageCount) : 0,
    size: savedFile.size,
    folderId: typeof folderId === 'string' && folderId ? folderId : null,
    ...(savedJpgFileNames.length > 0 ? { jpgFileNames: savedJpgFileNames } : {}),
    ...(cleanQrCodes.length > 0 ? { qrCodes: cleanQrCodes } : {}),
  };

  const existing = await readMetadataSafe();
  const updated = sortNewestFirst([document, ...existing]);
  try {
    await writeMetadata(updated);
  } catch (writeError) {
    deleteDocumentFiles(scansDir, document);
    throw writeError;
  }

  // Option 1 (security default): no automatic unencrypted copy to public Documents/DocScan/.
  // Users can still export an unencrypted copy explicitly via Save to phone / Share.
  return document;
}

/**
 * Renames a saved document (updates metadata only; keeps PDF and JPGs untouched).
 */
export async function renameDocument(id, newName) {
  const trimmed = typeof newName === 'string' ? newName.trim() : '';
  if (!trimmed) {
    throw new Error('Document name cannot be empty.');
  }
  const entries = await readMetadataSafe();
  const updated = entries.map((entry) =>
    entry.id === id ? { ...entry, name: trimmed.slice(0, 100) } : entry
  );
  await writeMetadata(updated);
  return sortNewestFirst(updated);
}

/**
 * Moves a saved document to a folderId (or null for Unfiled).
 */
export async function moveDocumentToFolder(id, folderId) {
  const normalizedFolder = typeof folderId === 'string' && folderId ? folderId : null;
  const entries = await readMetadataSafe();
  const updated = entries.map((entry) =>
    entry.id === id ? { ...entry, folderId: normalizedFolder } : entry
  );
  await writeMetadata(updated);
  return sortNewestFirst(updated);
}

async function isValidPdfFile(file) {
  try {
    if (!file.exists || file.size < 16) {
      return false;
    }
    const bytes = await file.bytes();
    return (
      bytes.length >= 5 &&
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    );
  } catch {
    return false;
  }
}

/**
 * Safely replaces a saved document's PDF and saved page JPGs with newly built files.
 * Writes and verifies the new PDF and JPGs under fresh filenames first, updates metadata,
 * and deletes the old PDF/JPGs ONLY after the metadata write succeeds.
 */
export async function replaceDocumentPages({
  id,
  tempPdfUri,
  tempJpgUris = [],
  pageCount,
  didRedact = false,
  watermark = undefined,
}) {
  const scansDir = ensureScansDirectory();
  const entries = await readMetadataSafe();
  const existingDoc = entries.find((entry) => entry.id === id);
  if (!existingDoc) {
    throw new Error('Document could not be found.');
  }

  const stamp = Date.now();
  const useEnc = isCryptoAvailable();
  const newPdfName = useEnc ? `${id}_v${stamp}.pdf.enc` : `${id}_v${stamp}.pdf`;
  const newPdfFile = new File(scansDir, newPdfName);
  const newJpgNames = [];

  try {
    const srcPdf = new File(tempPdfUri);
    const valid = await isValidPdfFile(srcPdf);
    if (!valid) {
      throw new Error('Updated PDF failed verification.');
    }
    if (useEnc) {
      await encryptFileToPath(srcPdf.uri, newPdfFile.uri);
    } else {
      await srcPdf.copy(newPdfFile, { overwrite: true });
    }
    const copiedPdf = new File(scansDir, newPdfName);
    if (!copiedPdf.exists || copiedPdf.size <= 0) {
      throw new Error('Saved PDF file is missing or empty.');
    }

    for (let i = 0; i < tempJpgUris.length; i += 1) {
      const jpgUri = tempJpgUris[i];
      if (typeof jpgUri !== 'string' || !jpgUri.trim()) {
        continue;
      }
      const jpgName = useEnc ? `${id}_v${stamp}_p${i + 1}.jpg.enc` : `${id}_v${stamp}_p${i + 1}.jpg`;
      const srcJpg = new File(jpgUri);
      if (!srcJpg.exists) {
        throw new Error(`Missing image for page ${i + 1}.`);
      }
      const destJpg = new File(scansDir, jpgName);
      if (useEnc) {
        await encryptFileToPath(srcJpg.uri, destJpg.uri);
      } else {
        await srcJpg.copy(destJpg, { overwrite: true });
      }
      const verifiedJpg = new File(scansDir, jpgName);
      if (!verifiedJpg.exists || verifiedJpg.size <= 0) {
        throw new Error(`Saved image check failed for page ${i + 1}.`);
      }
      newJpgNames.push(jpgName);
    }

    const updatedDoc = {
      ...existingDoc,
      fileName: newPdfName,
      size: copiedPdf.size,
      pageCount: Number.isFinite(pageCount) && pageCount > 0 ? Math.floor(pageCount) : newJpgNames.length,
      jpgFileNames: newJpgNames,
      ...(watermark !== undefined ? { watermark } : {}),
      ...(didRedact ? { hasRedactions: true, qrCodes: [], ocrText: '', ocrPages: [] } : {}),
    };

    const updatedEntries = sortNewestFirst(
      entries.map((entry) => (entry.id === id ? updatedDoc : entry))
    );
    await writeMetadata(updatedEntries);

    // Only delete the old files AFTER the new files and metadata are safely saved.
    deleteDocumentFiles(scansDir, existingDoc);

    // On permanent redaction, purge cached thumbnails and any exported copies in cache.
    if (didRedact) {
      const oldJpgs = Array.isArray(existingDoc.jpgFileNames) ? existingDoc.jpgFileNames : [];
      purgeCachedFilesMatching([existingDoc.id, existingDoc.fileName, ...oldJpgs]);
      if (existingDoc.name) {
        purgeCachedFilesMatching([existingDoc.name.replace(/[^a-zA-Z0-9_-]/g, '_')]);
      }
    }

    return { document: updatedDoc, documents: updatedEntries };
  } catch (error) {
    // Roll back new files so the original document stays completely untouched.
    deleteFileQuietly(scansDir, newPdfName);
    for (const jpgName of newJpgNames) {
      deleteFileQuietly(scansDir, jpgName);
    }
    throw error;
  } finally {
    // Always clean up temp files in cache.
    if (tempPdfUri) {
      try {
        const f = new File(tempPdfUri);
        if (f.exists) f.delete();
      } catch {
        // Ignore temp cleanup failure.
      }
    }
    for (const jpgUri of tempJpgUris) {
      try {
        const f = new File(jpgUri);
        if (f.exists) f.delete();
      } catch {
        // Ignore temp cleanup failure.
      }
    }
  }
}

export async function setDocumentPassword(id, lockHash) {
  const entries = await readMetadataSafe();
  const updated = sortNewestFirst(
    entries.map((entry) =>
      entry.id === id ? { ...entry, lockHash: lockHash || null } : entry
    )
  );
  await writeMetadata(updated);
  return updated;
}

export async function setFolderPassword(id, lockHash) {
  const folders = await readFoldersSafe();
  const updated = sortFoldersByName(
    folders.map((folder) =>
      folder.id === id ? { ...folder, lockHash: lockHash || null } : folder
    )
  );
  await writeFolders(updated);
  return updated;
}

/**
 * Persists OCR text & word boxes on a saved document so document search includes OCR text.
 * Never logs document text.
 */
export async function saveDocumentOcr(id, { ocrText = '', ocrPages = [] }) {
  const entries = await readMetadataSafe();
  const updated = sortNewestFirst(
    entries.map((entry) =>
      entry.id === id
        ? {
            ...entry,
            ocrText: typeof ocrText === 'string' ? ocrText : '',
            ocrPages: Array.isArray(ocrPages) ? ocrPages : [],
          }
        : entry
    )
  );
  await writeMetadata(updated);
  return updated;
}

/**
 * Deletes a saved document's PDF, its saved JPGs, and its metadata entry.
 */
export async function deleteDocument(id) {
  const scansDir = ensureScansDirectory();
  const entries = await readMetadataSafe();
  const target = entries.find((entry) => entry.id === id);
  if (target) {
    deleteDocumentFiles(scansDir, target);
  }
  const remaining = sortNewestFirst(entries.filter((entry) => entry.id !== id));
  await writeMetadata(remaining);
  return remaining;
}

/**
 * Creates a new folder and returns the sorted list of folders plus the created folder.
 */
export async function createFolder(name) {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (!trimmed) {
    throw new Error('Folder name cannot be empty.');
  }
  const folders = await readFoldersSafe();
  const folder = {
    id: `folder-${createId()}`,
    name: trimmed.slice(0, 60),
    createdAt: new Date().toISOString(),
  };
  const updated = sortFoldersByName([...folders, folder]);
  await writeFolders(updated);
  return { folder, folders: updated };
}

/**
 * Renames an existing folder.
 */
export async function renameFolder(id, newName) {
  const trimmed = typeof newName === 'string' ? newName.trim() : '';
  if (!trimmed) {
    throw new Error('Folder name cannot be empty.');
  }
  const folders = await readFoldersSafe();
  const updated = sortFoldersByName(
    folders.map((folder) =>
      folder.id === id ? { ...folder, name: trimmed.slice(0, 60) } : folder
    )
  );
  await writeFolders(updated);
  return updated;
}

/**
 * Deletes a folder. Either moves its documents to Unfiled (deleteDocuments = false)
 * or deletes the folder's documents and their files (deleteDocuments = true).
 */
export async function deleteFolder(id, { deleteDocuments = false } = {}) {
  const scansDir = ensureScansDirectory();
  const entries = await readMetadataSafe();

  let remainingDocs;
  if (deleteDocuments) {
    const toDelete = entries.filter((entry) => entry.folderId === id);
    for (const doc of toDelete) {
      deleteDocumentFiles(scansDir, doc);
    }
    remainingDocs = sortNewestFirst(entries.filter((entry) => entry.folderId !== id));
  } else {
    remainingDocs = sortNewestFirst(
      entries.map((entry) =>
        entry.folderId === id ? { ...entry, folderId: null } : entry
      )
    );
  }
  await writeMetadata(remainingDocs);

  const folders = await readFoldersSafe();
  const remainingFolders = sortFoldersByName(folders.filter((folder) => folder.id !== id));
  await writeFolders(remainingFolders);

  return { folders: remainingFolders, documents: remainingDocs };
}
