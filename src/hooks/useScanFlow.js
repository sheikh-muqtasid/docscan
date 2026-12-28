// useScanFlow.js - Manages Phase 1 scan -> preview/edit (filter, crop, rotate, retake, reorder, delete, add pages, blur check, undo) -> PDF -> save flow.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { measureBlur } from '../services/blurService';
import {
  applyCropToTempFile,
  cleanupTempCrop,
  isDefaultCrop,
} from '../services/cropService';
import {
  DEFAULT_FILTER,
  applyFilterFromBase64,
  applyFilterToPage,
} from '../services/filterService';
import { enhanceImage } from '../services/enhanceService';
import { DEFAULT_FILE_SIZE, createPdfFromPages } from '../services/pdfService';
import { scanQrFromImageUri } from '../services/qrService';
import {
  openDocumentScanner,
  openGalleryPicker,
  openSinglePageScanner,
} from '../services/scannerService';
import { formatDefaultDocumentName } from '../utils/format';

const PREVIEW_MAX_SIDE = 1000;
const MAX_UNDO_STEPS = 25;
const SCANNER_ERROR_MESSAGE =
  'Could not open the document scanner. Check camera permission and try again.';
const PDF_ERROR_MESSAGE =
  'Could not create your PDF. Check free storage and try again.';

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cropCacheKey(corners) {
  if (!corners || isDefaultCrop(corners)) {
    return 'full';
  }
  const f = (v) => v.toFixed(4);
  return `${f(corners.tl.x)},${f(corners.tl.y)}_${f(corners.tr.x)},${f(corners.tr.y)}_${f(corners.br.x)},${f(corners.br.y)}_${f(corners.bl.x)},${f(corners.bl.y)}`;
}

function createPageEntry(uri) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    originalUri: uri,
    cropCorners: null,
    filter: DEFAULT_FILTER,
    rotation: 0,
    isBlurry: false,
    blurScore: null,
    blurPartial: false,
    blurDismissed: false,
    qrCodes: [],
  };
}

/**
 * Coordinates scanning, non-destructive per-page editing, preview rendering, PDF export, and saving.
 */
export function useScanFlow({ onSaveDocument }) {
  const [isScanning, setIsScanning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savingMessage, setSavingMessage] = useState('');
  const [pendingScan, setPendingScan] = useState(null);
  const [undoStack, setUndoStack] = useState([]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [watermark, setWatermark] = useState(null);
  const [signatureCache, setSignatureCache] = useState({});
  const [previewVersion, setPreviewVersion] = useState(0);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [scanError, setScanError] = useState(null);
  const [noticeMessage, setNoticeMessage] = useState(null);

  const scanInProgressRef = useRef(false);
  // Caches per "${originalUri}|${cropKey}": { autoBase64, originalBase64, byFilter: { [filter]: dataUrl } }
  const previewCacheRef = useRef({});
  const previewTokenRef = useRef(0);
  const previewChainRef = useRef(Promise.resolve());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      previewTokenRef.current += 1;
    };
  }, []);

  const clearScanError = useCallback(() => {
    setScanError(null);
  }, []);

  const clearNoticeMessage = useCallback(() => {
    setNoticeMessage(null);
  }, []);

  const resetPreviewState = useCallback(() => {
    previewTokenRef.current += 1;
    previewCacheRef.current = {};
    setUndoStack([]);
    setActivePageIndex(0);
    setIsPreviewLoading(false);
    setPreviewVersion((v) => v + 1);
  }, []);

  const pushUndoSnapshot = useCallback((currentPages) => {
    if (!Array.isArray(currentPages)) {
      return;
    }
    const snapshot = currentPages.map((p) => ({
      ...p,
      cropCorners: p.cropCorners
        ? {
            tl: { ...p.cropCorners.tl },
            tr: { ...p.cropCorners.tr },
            br: { ...p.cropCorners.br },
            bl: { ...p.cropCorners.bl },
          }
        : null,
    }));
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), snapshot]);
  }, []);

  const pages = pendingScan?.pages ?? [];
  const activePage = pages[activePageIndex] ?? null;
  const activeBaseKey = activePage
    ? `${activePage.originalUri}|${cropCacheKey(activePage.cropCorners)}`
    : null;
  const activeFilter = activePage?.filter ?? DEFAULT_FILTER;
  const isPreviewStep = pendingScan?.step === 'preview';

  // Run blur check once in background for newly added pages (original image, before filters).
  const checkBlurForPages = useCallback(async (newEntries) => {
    for (const entry of newEntries) {
      if (!mountedRef.current) {
        return;
      }
      await delay(16);
      const { isBlurry, partialBlur, score } = await measureBlur(entry.originalUri);
      if (!mountedRef.current) {
        continue;
      }
      setPendingScan((prev) => {
        if (!prev) {
          return prev;
        }
        return {
          ...prev,
          pages: prev.pages.map((p) =>
            p.id === entry.id
              ? { ...p, isBlurry, blurPartial: Boolean(partialBlur), blurScore: score }
              : p
          ),
        };
      });
    }
  }, []);

  // Check original cropped images in background for QR codes without slowing down scanning.
  const checkQrForPages = useCallback((entries) => {
    if (!Array.isArray(entries) || entries.length === 0) {
      return;
    }
    setTimeout(async () => {
      for (const entry of entries) {
        if (!mountedRef.current) {
          return;
        }
        let cropResult = null;
        try {
          cropResult = await applyCropToTempFile(entry.originalUri, entry.cropCorners);
          const found = await scanQrFromImageUri(cropResult.uri);
          if (!mountedRef.current) {
            return;
          }
          setPendingScan((prev) => {
            if (!prev) {
              return prev;
            }
            return {
              ...prev,
              pages: prev.pages.map((p) =>
                p.id === entry.id ? { ...p, qrCodes: found } : p
              ),
            };
          });
        } catch {
          // Never interrupt scanning if QR detection fails.
        } finally {
          cleanupTempCrop(cropResult);
        }
      }
    }, 60);
  }, []);

  // Build preview image for the active page whenever its crop or filter changes.
  useEffect(() => {
    if (!isPreviewStep || !activePage || !activeBaseKey) {
      setIsPreviewLoading(false);
      return;
    }

    const existing = previewCacheRef.current[activeBaseKey];
    if (existing?.byFilter?.[activeFilter]) {
      setIsPreviewLoading(false);
      return;
    }

    const requestToken = previewTokenRef.current + 1;
    previewTokenRef.current = requestToken;
    setIsPreviewLoading(true);

    previewChainRef.current = previewChainRef.current
      .catch(() => {})
      .then(async () => {
        if (!mountedRef.current || previewTokenRef.current !== requestToken) {
          return;
        }
        await delay(16);
        if (!mountedRef.current || previewTokenRef.current !== requestToken) {
          return;
        }

        let cropResult = null;
        try {
          let entry = previewCacheRef.current[activeBaseKey];
          if (!entry) {
            entry = { autoBase64: null, colourBase64: null, originalBase64: null, byFilter: {} };
            previewCacheRef.current[activeBaseKey] = entry;
          }

          if (activeFilter === 'original') {
            if (!entry.originalBase64) {
              cropResult = await applyCropToTempFile(activePage.originalUri, activePage.cropCorners);
              entry.originalBase64 = await enhanceImage(
                cropResult.uri,
                false,
                PREVIEW_MAX_SIDE,
                'auto'
              );
            }
            entry.byFilter.original = `data:image/jpeg;base64,${entry.originalBase64}`;
          } else if (activeFilter === 'colour') {
            if (!entry.colourBase64) {
              cropResult = await applyCropToTempFile(activePage.originalUri, activePage.cropCorners);
              entry.colourBase64 = await enhanceImage(
                cropResult.uri,
                true,
                PREVIEW_MAX_SIDE,
                'colour'
              );
            }
            entry.byFilter.colour = `data:image/jpeg;base64,${entry.colourBase64}`;
          } else if (entry.autoBase64) {
            const filtered = await applyFilterFromBase64(entry.autoBase64, activeFilter);
            entry.byFilter[activeFilter] = `data:image/jpeg;base64,${filtered}`;
          } else {
            cropResult = await applyCropToTempFile(activePage.originalUri, activePage.cropCorners);
            const result = await applyFilterToPage(
              cropResult.uri,
              activeFilter,
              PREVIEW_MAX_SIDE,
              null
            );
            entry.autoBase64 = result.autoBase64;
            if (result.autoBase64 && !entry.byFilter.auto) {
              entry.byFilter.auto = `data:image/jpeg;base64,${result.autoBase64}`;
            }
            entry.byFilter[activeFilter] = `data:image/jpeg;base64,${result.base64}`;
            if (!entry.originalBase64 && isDefaultCrop(activePage.cropCorners)) {
              entry.byFilter.original = activePage.originalUri;
            }
          }

          if (!mountedRef.current || previewTokenRef.current !== requestToken) {
            return;
          }
          setPreviewVersion((v) => v + 1);
        } catch {
          if (!mountedRef.current || previewTokenRef.current !== requestToken) {
            return;
          }
          let entry = previewCacheRef.current[activeBaseKey];
          if (!entry) {
            entry = { autoBase64: null, colourBase64: null, originalBase64: null, byFilter: {} };
            previewCacheRef.current[activeBaseKey] = entry;
          }
          entry.byFilter[activeFilter] = activePage.originalUri;
          setPreviewVersion((v) => v + 1);
        } finally {
          cleanupTempCrop(cropResult);
          if (mountedRef.current && previewTokenRef.current === requestToken) {
            setIsPreviewLoading(false);
          }
        }
      });
  }, [isPreviewStep, activeBaseKey, activeFilter, activePage]);

  const previewUris = useMemo(() => {
    void previewVersion;
    return pages.map((page) => {
      const key = `${page.originalUri}|${cropCacheKey(page.cropCorners)}`;
      return previewCacheRef.current[key]?.byFilter?.[page.filter] ?? null;
    });
  }, [pages, previewVersion]);

  const originalPreviewUris = useMemo(() => {
    void previewVersion;
    return pages.map((page) => {
      const key = `${page.originalUri}|${cropCacheKey(page.cropCorners)}`;
      const cached = previewCacheRef.current[key]?.byFilter?.original;
      return cached ?? page.originalUri;
    });
  }, [pages, previewVersion]);

  const previewBase64Lengths = useMemo(() => {
    void previewVersion;
    return pages
      .map((page) => {
        const key = `${page.originalUri}|${cropCacheKey(page.cropCorners)}`;
        const entry = previewCacheRef.current[key];
        const b64 =
          page.filter === 'colour'
            ? entry?.colourBase64 || entry?.autoBase64 || entry?.originalBase64 || null
            : entry?.autoBase64 || entry?.colourBase64 || entry?.originalBase64 || null;
        return b64 ? b64.length : 0;
      })
      .filter((len) => len > 0);
  }, [pages, previewVersion]);

  const startGalleryImport = useCallback(async () => {
    if (scanInProgressRef.current || isSaving || pendingScan) {
      return;
    }

    scanInProgressRef.current = true;
    setIsScanning(true);
    setScanError(null);

    try {
      const result = await openGalleryPicker();
      if (!result) {
        return;
      }
      const entries = result.pages.map((p) => createPageEntry(p.uri));
      resetPreviewState();
      setPendingScan({
        pages: entries,
        defaultName: formatDefaultDocumentName(new Date()),
        step: 'preview',
      });
      checkBlurForPages(entries);
      checkQrForPages(entries);
    } catch {
      setScanError('Could not open the gallery. Check photo permission and try again.');
    } finally {
      scanInProgressRef.current = false;
      setIsScanning(false);
    }
  }, [checkBlurForPages, isSaving, pendingScan, resetPreviewState]);

  const startScan = useCallback(async () => {
    if (scanInProgressRef.current || isSaving || pendingScan) {
      return;
    }

    scanInProgressRef.current = true;
    setIsScanning(true);
    setScanError(null);

    try {
      const result = await openDocumentScanner();
      if (!result) {
        return;
      }

      const entries = result.pages.map((p) => createPageEntry(p.uri));
      resetPreviewState();
      setPendingScan({
        pages: entries,
        defaultName: formatDefaultDocumentName(new Date()),
        step: 'preview',
      });
      checkBlurForPages(entries);
      checkQrForPages(entries);
    } catch {
      setScanError(SCANNER_ERROR_MESSAGE);
    } finally {
      scanInProgressRef.current = false;
      setIsScanning(false);
    }
  }, [checkBlurForPages, checkQrForPages, isSaving, pendingScan, resetPreviewState]);

  const addMorePages = useCallback(async () => {
    if (scanInProgressRef.current || isSaving || !pendingScan) {
      return;
    }

    scanInProgressRef.current = true;
    setIsScanning(true);
    setScanError(null);

    try {
      const result = await openDocumentScanner();
      if (!result) {
        return;
      }

      const newEntries = result.pages.map((p) => createPageEntry(p.uri));
      pushUndoSnapshot(pendingScan.pages);
      const firstNewIndex = pendingScan.pages.length;
      setPendingScan((prev) =>
        prev ? { ...prev, pages: [...prev.pages, ...newEntries] } : prev
      );
      setActivePageIndex(firstNewIndex);
      checkBlurForPages(newEntries);
      checkQrForPages(newEntries);
    } catch {
      setScanError(SCANNER_ERROR_MESSAGE);
    } finally {
      scanInProgressRef.current = false;
      setIsScanning(false);
    }
  }, [checkBlurForPages, checkQrForPages, isSaving, pendingScan, pushUndoSnapshot]);

  const retakePage = useCallback(
    async (index) => {
      if (scanInProgressRef.current || isSaving || !pendingScan) {
        return;
      }
      if (index < 0 || index >= pendingScan.pages.length) {
        return;
      }

      scanInProgressRef.current = true;
      setIsScanning(true);
      setScanError(null);

      try {
        const result = await openSinglePageScanner(`Page ${index + 1}`);
        if (!result?.uri) {
          return;
        }

        const replacement = createPageEntry(result.uri);
        pushUndoSnapshot(pendingScan.pages);
        setPendingScan((prev) => {
          if (!prev || index < 0 || index >= prev.pages.length) {
            return prev;
          }
          const nextPages = [...prev.pages];
          nextPages[index] = replacement;
          return { ...prev, pages: nextPages };
        });
        setPreviewVersion((v) => v + 1);
        checkBlurForPages([replacement]);
        checkQrForPages([replacement]);
      } catch {
        setScanError(SCANNER_ERROR_MESSAGE);
      } finally {
        scanInProgressRef.current = false;
        setIsScanning(false);
      }
    },
    [checkBlurForPages, checkQrForPages, isSaving, pendingScan, pushUndoSnapshot]
  );

  const setPageFilter = useCallback(
    (index, filterId) => {
      setPendingScan((prev) => {
        if (!prev || index < 0 || index >= prev.pages.length) {
          return prev;
        }
        if (prev.pages[index].filter === filterId) {
          return prev;
        }
        pushUndoSnapshot(prev.pages);
        const nextPages = [...prev.pages];
        nextPages[index] = { ...nextPages[index], filter: filterId };
        return { ...prev, pages: nextPages };
      });
    },
    [pushUndoSnapshot]
  );

  const applyFilterToAll = useCallback(
    (filterId) => {
      setPendingScan((prev) => {
        if (!prev || prev.pages.length === 0) {
          return prev;
        }
        pushUndoSnapshot(prev.pages);
        return {
          ...prev,
          pages: prev.pages.map((p) => ({ ...p, filter: filterId })),
        };
      });
      setPreviewVersion((v) => v + 1);
    },
    [pushUndoSnapshot]
  );

  const setPageCrop = useCallback(
    (index, corners) => {
      const normalized = corners && !isDefaultCrop(corners) ? corners : null;
      let targetEntry = null;
      setPendingScan((prev) => {
        if (!prev || index < 0 || index >= prev.pages.length) {
          return prev;
        }
        pushUndoSnapshot(prev.pages);
        const nextPages = [...prev.pages];
        targetEntry = { ...nextPages[index], cropCorners: normalized, qrCodes: [] };
        nextPages[index] = targetEntry;
        return { ...prev, pages: nextPages };
      });
      setPreviewVersion((v) => v + 1);
      if (targetEntry) {
        checkQrForPages([targetEntry]);
      }
    },
    [checkQrForPages, pushUndoSnapshot]
  );

  const rotatePage = useCallback(
    (index) => {
      setPendingScan((prev) => {
        if (!prev || index < 0 || index >= prev.pages.length) {
          return prev;
        }
        pushUndoSnapshot(prev.pages);
        const nextPages = [...prev.pages];
        nextPages[index] = {
          ...nextPages[index],
          rotation: ((nextPages[index].rotation ?? 0) + 90) % 360,
        };
        return { ...prev, pages: nextPages };
      });
    },
    [pushUndoSnapshot]
  );

  const movePageUp = useCallback(
    (index) => {
      if (!pendingScan || index <= 0 || index >= pendingScan.pages.length) {
        return;
      }
      pushUndoSnapshot(pendingScan.pages);
      setPendingScan((prev) => {
        if (!prev || index <= 0 || index >= prev.pages.length) {
          return prev;
        }
        const nextPages = [...prev.pages];
        const temp = nextPages[index - 1];
        nextPages[index - 1] = nextPages[index];
        nextPages[index] = temp;
        return { ...prev, pages: nextPages };
      });
      setActivePageIndex(index - 1);
    },
    [pendingScan, pushUndoSnapshot]
  );

  const movePageDown = useCallback(
    (index) => {
      if (!pendingScan || index < 0 || index >= pendingScan.pages.length - 1) {
        return;
      }
      pushUndoSnapshot(pendingScan.pages);
      setPendingScan((prev) => {
        if (!prev || index < 0 || index >= prev.pages.length - 1) {
          return prev;
        }
        const nextPages = [...prev.pages];
        const temp = nextPages[index + 1];
        nextPages[index + 1] = nextPages[index];
        nextPages[index] = temp;
        return { ...prev, pages: nextPages };
      });
      setActivePageIndex(index + 1);
    },
    [pendingScan, pushUndoSnapshot]
  );

  const deletePage = useCallback(
    (index) => {
      if (!pendingScan || index < 0 || index >= pendingScan.pages.length) {
        return;
      }
      if (pendingScan.pages.length <= 1) {
        setPendingScan(null);
        resetPreviewState();
        return;
      }
      pushUndoSnapshot(pendingScan.pages);
      const nextLength = pendingScan.pages.length - 1;
      setPendingScan((prev) => {
        if (!prev || index < 0 || index >= prev.pages.length) {
          return prev;
        }
        return {
          ...prev,
          pages: prev.pages.filter((_, i) => i !== index),
        };
      });
      setActivePageIndex((prevIdx) => Math.max(0, Math.min(prevIdx, nextLength - 1)));
      setPreviewVersion((v) => v + 1);
    },
    [pendingScan, pushUndoSnapshot, resetPreviewState]
  );

  const dismissBlurWarning = useCallback((index) => {
    setPendingScan((prev) => {
      if (!prev || index < 0 || index >= prev.pages.length) {
        return prev;
      }
      const nextPages = [...prev.pages];
      nextPages[index] = { ...nextPages[index], blurDismissed: true };
      return { ...prev, pages: nextPages };
    });
  }, []);

  const undoLastEdit = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) {
        return prev;
      }
      const restored = prev[prev.length - 1];
      setPendingScan((scan) => (scan ? { ...scan, pages: restored } : scan));
      setActivePageIndex((idx) => Math.max(0, Math.min(idx, restored.length - 1)));
      setPreviewVersion((v) => v + 1);
      return prev.slice(0, -1);
    });
  }, []);

  const reorderPages = useCallback(
    (newOrder) => {
      if (!pendingScan || !Array.isArray(newOrder) || newOrder.length === 0) {
        return;
      }
      pushUndoSnapshot(pendingScan.pages);
      setPendingScan((prev) => (prev ? { ...prev, pages: newOrder } : prev));
      setActivePageIndex((idx) => Math.max(0, Math.min(idx, newOrder.length - 1)));
      setPreviewVersion((v) => v + 1);
    },
    [pendingScan, pushUndoSnapshot]
  );

  const applyEditsToScan = useCallback(
    ({ editsByPage, watermark: nextWatermark, signatureImageById }) => {
      if (signatureImageById && typeof signatureImageById === 'object') {
        setSignatureCache((prev) => ({ ...prev, ...signatureImageById }));
      }
      setWatermark(nextWatermark || null);
      setPendingScan((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          pages: prev.pages.map((p, idx) => ({
            ...p,
            edits: editsByPage?.[idx] || p.edits || null,
          })),
        };
      });
    },
    []
  );

  const continueToSave = useCallback(() => {
    setPendingScan((prev) => (prev ? { ...prev, step: 'save' } : null));
  }, []);

  const backToPreview = useCallback(() => {
    setPendingScan((prev) => (prev ? { ...prev, step: 'preview' } : null));
  }, []);

  const confirmSave = useCallback(
    async (payload) => {
      if (!pendingScan || isSaving) {
        return false;
      }

      const rawName = typeof payload === 'string' ? payload : payload?.name;
      const fileSizePreset =
        typeof payload === 'object' && payload?.fileSizePreset
          ? payload.fileSizePreset
          : DEFAULT_FILE_SIZE;
      const pageSizeMode =
        typeof payload === 'object' && payload?.pageSizeMode
          ? payload.pageSizeMode
          : undefined;
      const folderId =
        typeof payload === 'object' && payload?.folderId ? payload.folderId : null;

      const trimmedName = typeof rawName === 'string' ? rawName.trim() : '';
      const finalName = trimmedName.length > 0 ? trimmedName : pendingScan.defaultName;
      const totalPages = pendingScan.pages.length;

      setIsSaving(true);
      setSavingMessage(`Preparing page 1 of ${totalPages}...`);

      try {
        const pdfResult = await createPdfFromPages({
          pages: pendingScan.pages,
          pageEditsByPage: pendingScan.pages.map((p) => p.edits || null),
          watermark,
          signatureImageById: signatureCache,
          fileSizePreset,
          pageSizeMode,
          onProgress: (currentPage, count) => {
            if (mountedRef.current) {
              const filter = pendingScan.pages[currentPage - 1]?.filter ?? DEFAULT_FILTER;
              const verb = filter === 'original' ? 'Preparing' : 'Enhancing';
              setSavingMessage(`${verb} page ${currentPage} of ${count}...`);
            }
          },
        });

        if (mountedRef.current) {
          setSavingMessage('Saving PDF...');
        }

        const docQrCodes = [];
        const seenQr = new Set();
        for (const p of pendingScan.pages) {
          if (Array.isArray(p.qrCodes)) {
            for (const code of p.qrCodes) {
              if (code && !seenQr.has(code)) {
                seenQr.add(code);
                docQrCodes.push(code);
              }
            }
          }
        }

        const saved = await onSaveDocument({
          pdfUri: pdfResult.pdfUri,
          name: finalName,
          pageCount: pdfResult.pageCount,
          pageJpgUris: pdfResult.pageJpgUris,
          folderId,
          qrCodes: docQrCodes,
        });

        if (saved) {
          if (pdfResult.fallbackCount > 0) {
            const msg =
              pdfResult.fallbackCount === 1
                ? '1 page could not be enhanced and was saved using the original image.'
                : `${pdfResult.fallbackCount} pages could not be enhanced and were saved using the original image.`;
            setNoticeMessage(msg);
          }
          setPendingScan(null);
          setWatermark(null);
          setSignatureCache({});
          resetPreviewState();
          return true;
        }
        return false;
      } catch {
        setScanError(PDF_ERROR_MESSAGE);
        return false;
      } finally {
        setIsSaving(false);
        setSavingMessage('');
      }
    },
    [isSaving, onSaveDocument, pendingScan, resetPreviewState, signatureCache, watermark]
  );

  const discardScan = useCallback(() => {
    if (isSaving) {
      return;
    }
    setPendingScan(null);
    setWatermark(null);
    setSignatureCache({});
    resetPreviewState();
  }, [isSaving, resetPreviewState]);

  return {
    isScanning,
    isSaving,
    savingMessage,
    isPreviewModalVisible: isPreviewStep,
    isSaveModalVisible: pendingScan?.step === 'save',
    pages,
    previewUris,
    originalPreviewUris,
    previewBase64Lengths,
    activePageIndex,
    isPreviewLoading,
    canUndo: undoStack.length > 0,
    defaultName: pendingScan?.defaultName ?? '',
    pageCount: pages.length,
    scanError,
    noticeMessage,
    clearScanError,
    clearNoticeMessage,
    startScan,
    startGalleryImport,
    addMorePages,
    retakePage,
    setActivePageIndex,
    setPageFilter,
    applyFilterToAll,
    setPageCrop,
    rotatePage,
    deletePage,
    movePageUp,
    movePageDown,
    reorderPages,
    watermark,
    applyEditsToScan,
    dismissBlurWarning,
    undoLastEdit,
    continueToSave,
    backToPreview,
    confirmSave,
    discardScan,
  };
}
