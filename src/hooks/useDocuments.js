// useDocuments.js - Manages saved documents, folders, search/sort helpers, print, and sharing.
// Never logs document names, folder names, filenames, or file contents.

import { useCallback, useEffect, useState } from 'react';
import {
  createFolder,
  deleteDocument,
  deleteFolder,
  loadDocuments,
  loadFolders,
  moveDocumentToFolder,
  renameDocument,
  renameFolder,
  replaceDocumentPages,
  saveDocument,
  saveDocumentOcr,
  setDocumentPassword,
  setFolderPassword,
} from '../services/storageService';
import { rebuildPdfFromArrangedPages } from '../services/pdfService';
import {
  previewDocument,
  printDocument,
  shareDocument,
  shareDocumentAsJpg,
} from '../services/shareService';

function sortNewestFirst(list) {
  return [...list].sort((a, b) => {
    const timeA = Date.parse(a.createdAt) || 0;
    const timeB = Date.parse(b.createdAt) || 0;
    return timeB - timeA;
  });
}

export function useDocuments() {
  const [documents, setDocuments] = useState([]);
  const [folders, setFolders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState(null);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const refreshDocuments = useCallback(async () => {
    setIsLoading(true);
    try {
      const [loadedDocs, loadedFolders] = await Promise.all([
        loadDocuments(),
        loadFolders(),
      ]);
      setDocuments(loadedDocs);
      setFolders(loadedFolders);
    } catch {
      setError('Could not load your saved documents.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshDocuments();
  }, [refreshDocuments]);

  const addDocument = useCallback(
    async ({ pdfUri, name, pageCount, pageJpgUris = [], folderId = null, qrCodes = [] }) => {
      try {
        const saved = await saveDocument({
          pdfUri,
          name,
          pageCount,
          pageJpgUris,
          folderId,
          qrCodes,
        });
        setDocuments((prev) => sortNewestFirst([saved, ...prev]));
        return saved;
      } catch {
        setError('Could not save your PDF document. Check free storage and try again.');
        return null;
      }
    },
    []
  );

  const renameSelectedDocument = useCallback(async (id, newName) => {
    setIsBusy(true);
    try {
      const updated = await renameDocument(id, newName);
      setDocuments(updated);
      return true;
    } catch {
      setError('Could not rename this document.');
      return false;
    } finally {
      setIsBusy(false);
    }
  }, []);

  const moveSelectedDocument = useCallback(async (id, folderId) => {
    setIsBusy(true);
    try {
      const updated = await moveDocumentToFolder(id, folderId);
      setDocuments(updated);
      return true;
    } catch {
      setError('Could not move this document.');
      return false;
    } finally {
      setIsBusy(false);
    }
  }, []);

  const removeDocument = useCallback(async (id) => {
    setIsBusy(true);
    try {
      const remaining = await deleteDocument(id);
      setDocuments(remaining);
      return true;
    } catch {
      setError('Could not delete this document.');
      return false;
    } finally {
      setIsBusy(false);
    }
  }, []);

  const addFolder = useCallback(async (name) => {
    setIsBusy(true);
    try {
      const result = await createFolder(name);
      setFolders(result.folders);
      return result.folder;
    } catch {
      setError('Could not create folder.');
      return null;
    } finally {
      setIsBusy(false);
    }
  }, []);

  const renameSelectedFolder = useCallback(async (id, newName) => {
    setIsBusy(true);
    try {
      const updated = await renameFolder(id, newName);
      setFolders(updated);
      return true;
    } catch {
      setError('Could not rename folder.');
      return false;
    } finally {
      setIsBusy(false);
    }
  }, []);

  const removeFolder = useCallback(async (id, { deleteDocuments = false } = {}) => {
    setIsBusy(true);
    try {
      const result = await deleteFolder(id, { deleteDocuments });
      setFolders(result.folders);
      setDocuments(result.documents);
      return true;
    } catch {
      setError('Could not delete folder.');
      return false;
    } finally {
      setIsBusy(false);
    }
  }, []);

  const previewSelectedDocument = useCallback(async (document) => {
    setIsBusy(true);
    try {
      await previewDocument(document);
    } catch {
      setError('Could not open this PDF.');
    } finally {
      setIsBusy(false);
    }
  }, []);

  const shareSelectedDocument = useCallback(async (document) => {
    setIsBusy(true);
    try {
      await shareDocument(document);
    } catch {
      setError('Could not share this PDF.');
    } finally {
      setIsBusy(false);
    }
  }, []);

  const printSelectedDocument = useCallback(async (document) => {
    setIsBusy(true);
    try {
      await printDocument(document);
    } catch {
      setError('Could not open the print menu for this PDF.');
    } finally {
      setIsBusy(false);
    }
  }, []);

  const shareSelectedDocumentAsJpg = useCallback(
    async (document, jpgFileName, pageNumber, totalPages) => {
      setIsBusy(true);
      try {
        await shareDocumentAsJpg(document, jpgFileName, pageNumber, totalPages);
      } catch {
        setError('Could not share this page as JPG.');
      } finally {
        setIsBusy(false);
      }
    },
    []
  );

  const editSavedDocumentPages = useCallback(
    async (document, arrangedPages, onProgress, pageSizeMode) => {
      setIsBusy(true);
      try {
        const rebuilt = await rebuildPdfFromArrangedPages({
          pages: arrangedPages,
          pageSizeMode,
          onProgress,
        });
        const result = await replaceDocumentPages({
          id: document.id,
          tempPdfUri: rebuilt.tempPdfUri,
          tempJpgUris: rebuilt.pageJpgUris,
          pageCount: rebuilt.pageCount,
        });
        setDocuments(result.documents);
        return true;
      } catch {
        setError('Could not update document pages. Your original document was kept.');
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    []
  );

  const applyEditsToSavedDocument = useCallback(
    async ({
      document,
      editsByPage,
      watermark,
      signatureImageById,
      mode = 'apply',
      didRedact = false,
      pageSizeMode,
      onProgress,
    }) => {
      const jpgs = Array.isArray(document?.jpgFileNames) ? document.jpgFileNames : [];
      if (jpgs.length === 0) {
        setError('This document has no saved page images to edit.');
        return false;
      }
      setIsBusy(true);
      try {
        const { decryptStoredFileToTemp } = require('../services/storageService');
        const pages = [];
        for (const jpgFileName of jpgs) {
          const tempUri = await decryptStoredFileToTemp(jpgFileName);
          pages.push({
            id: jpgFileName,
            originalUri: tempUri,
            cropCorners: null,
            filter: 'original',
            rotation: 0,
            isSavedJpg: true,
          });
        }
        const traceableContext =
          watermark?.mode === 'traceable'
            ? {
                userName: watermark.userName,
                office: watermark.office,
                docId: document.id,
              }
            : null;
        const rebuilt = await rebuildPdfFromArrangedPages({
          pages,
          pageEditsByPage: editsByPage,
          watermark,
          traceableContext,
          signatureImageById,
          pageSizeMode,
          onProgress,
        });

        if (mode === 'redacted_copy') {
          const savedCopy = await saveDocument({
            pdfUri: rebuilt.tempPdfUri,
            name: `${document.name} (Redacted)`.slice(0, 100),
            pageCount: rebuilt.pageCount,
            pageJpgUris: rebuilt.pageJpgUris,
            folderId: document.folderId || null,
            qrCodes: [],
          });
          setDocuments((prev) => sortNewestFirst([savedCopy, ...prev]));
          return true;
        }

        const result = await replaceDocumentPages({
          id: document.id,
          tempPdfUri: rebuilt.tempPdfUri,
          tempJpgUris: rebuilt.pageJpgUris,
          pageCount: rebuilt.pageCount,
          didRedact,
          watermark: didRedact ? null : watermark,
        });
        setDocuments(result.documents);
        return true;
      } catch {
        setError('Could not save edits. Your original document was kept.');
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    []
  );

  const saveSelectedDocumentOcr = useCallback(async (id, { ocrText, ocrPages }) => {
    try {
      const updated = await saveDocumentOcr(id, { ocrText, ocrPages });
      setDocuments(updated);
      return true;
    } catch {
      setError('Could not save OCR text.');
      return false;
    }
  }, []);

  const replaceSelectedDocumentSearchablePdf = useCallback(
    async ({ doc, tempPdfUri, jpgUris, pageCount }) => {
      setIsBusy(true);
      try {
        const result = await replaceDocumentPages({
          id: doc.id,
          tempPdfUri,
          tempJpgUris: jpgUris,
          pageCount,
        });
        setDocuments(result.documents);
        return result.document;
      } catch {
        setError('Could not save searchable PDF. Your original document was kept.');
        return null;
      } finally {
        setIsBusy(false);
      }
    },
    []
  );

  const updateDocumentPassword = useCallback(async (id, lockHash) => {
    try {
      const updated = await setDocumentPassword(id, lockHash);
      setDocuments(updated);
      return true;
    } catch {
      setError('Could not update document password.');
      return false;
    }
  }, []);

  const updateFolderPassword = useCallback(async (id, lockHash) => {
    try {
      const updated = await setFolderPassword(id, lockHash);
      setFolders(updated);
      return true;
    } catch {
      setError('Could not update folder password.');
      return false;
    }
  }, []);

  return {
    documents,
    folders,
    isLoading,
    isBusy,
    error,
    clearError,
    addDocument,
    renameSelectedDocument,
    moveSelectedDocument,
    removeDocument,
    addFolder,
    renameSelectedFolder,
    removeFolder,
    previewSelectedDocument,
    shareSelectedDocument,
    printSelectedDocument,
    shareSelectedDocumentAsJpg,
    editSavedDocumentPages,
    applyEditsToSavedDocument,
    saveSelectedDocumentOcr,
    replaceSelectedDocumentSearchablePdf,
    updateDocumentPassword,
    updateFolderPassword,
    refreshDocuments,
  };
}
