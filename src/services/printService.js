// printService.js - Decrypts a saved PDF to private cache and opens the phone's print dialog.
// Never logs document names, file contents, or paths.

import * as Print from 'expo-print';
import { decryptFileToTempCache } from './cryptoService';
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
  // Keep docscan_share_* alive while Android Print Spooler reads it; DocScanCryptoModule
  // automatically removes expired share/print files after 2 minutes.
  await Print.printAsync({ uri: cachedFile.uri });
}
