// shareService.js - Decrypts encrypted PDFs/JPGs to private cache only while sharing/previewing.
// Never logs document names, file contents, or paths.

import * as Sharing from 'expo-sharing';
import { decryptFileToTempCache } from './cryptoService';
import { encryptDocumentPdfForShare } from './pdfEncryptService';
import { getDocumentFile } from './storageService';
import { toSafeFileName, toSafeJpgFileName } from '../utils/format';
export { printDocument } from './printService';

async function prepareCachedPdf(document) {
  if (!document || typeof document.fileName !== 'string') {
    throw new Error('Invalid document.');
  }
  const sourceFile = getDocumentFile(document.fileName);
  if (!sourceFile.exists) {
    throw new Error('PDF file could not be found.');
  }
  const safeName = toSafeFileName(document.name).replace(/\s+/g, '_');
  return decryptFileToTempCache(sourceFile, `docscan_share_${safeName}`);
}

export async function previewDocument(document) {
  const cachedFile = await prepareCachedPdf(document);
  const canPreview = await cachedFile.canPreview({ mimeType: 'application/pdf' });
  if (canPreview) {
    await cachedFile.preview({
      mimeType: 'application/pdf',
      title: document.name || 'PDF',
    });
    return;
  }

  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('No PDF viewer or sharing option is available on this device.');
  }
  await Sharing.shareAsync(cachedFile.uri, {
    mimeType: 'application/pdf',
    dialogTitle: document.name || 'Open PDF',
  });
}

export async function shareDocument(document) {
  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('Sharing is not available on this device.');
  }
  const cachedFile = await prepareCachedPdf(document);
  await Sharing.shareAsync(cachedFile.uri, {
    mimeType: 'application/pdf',
    dialogTitle: document.name || 'Share PDF',
  });
}

export async function shareDocumentWithPassword(document, password) {
  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('Sharing is not available on this device.');
  }
  const encryptedFile = await encryptDocumentPdfForShare(document, password);
  await Sharing.shareAsync(encryptedFile.uri, {
    mimeType: 'application/pdf',
    dialogTitle: document.name || 'Share protected PDF',
  });
}

export async function shareDocumentAsJpg(document, jpgFileName, pageNumber = 1, totalPages = 1) {
  const isAvailable = await Sharing.isAvailableAsync();
  if (!isAvailable) {
    throw new Error('Sharing is not available on this device.');
  }
  const sourceFile = getDocumentFile(jpgFileName);
  if (!sourceFile.exists) {
    throw new Error('JPG image could not be found.');
  }
  const safeName = toSafeJpgFileName(document?.name, pageNumber, totalPages).replace(/\s+/g, '_');
  const cachedFile = await decryptFileToTempCache(sourceFile, `docscan_share_${safeName}`);

  await Sharing.shareAsync(cachedFile.uri, {
    mimeType: 'image/jpeg',
    dialogTitle:
      totalPages > 1
        ? `${document?.name || 'DocScan'} - Page ${pageNumber}`
        : document?.name || 'Share JPG',
  });
}
