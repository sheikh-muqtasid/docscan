// printService.js - Decrypts a saved PDF to private cache and opens the phone's print dialog.
// Never logs document names, file contents, or paths.

import * as Print from 'expo-print';
import { decryptFileToTempCache, deleteTempFileQuietly } from './cryptoService';
import { getDocumentFile } from './storageService';
import { toSafeFileName } from '../utils/format';

export async function printDocument(document) {
  if (!document || typeof document.fileName !== 'string') {
    throw new Error('Invalid document.');
  }
  const sourceFile = getDocumentFile(document.fileName);
  if (!sourceFile.exists) {
    throw new Error('PDF file could not be found.');
  }
  const safeName = toSafeFileName(document.name).replace(/\s+/g, '_');
  const cachedFile = await decryptFileToTempCache(sourceFile, `docscan_share_${safeName}`);
  try {
    await Print.printAsync({ uri: cachedFile.uri });
  } finally {
    deleteTempFileQuietly(cachedFile);
  }
}
