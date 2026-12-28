// usePassportFlow.js - Scans the open passport photo page, previews/filters/crops/rotates/edits it,
// and saves it on one A4 page at real size (125 x 88 mm). Defaults to 'colour' filter.

import { useCallback, useEffect, useRef, useState } from 'react';
import { measureBlur } from '../services/blurService';
import {
  applyCropToTempFile,
  cleanupTempCrop,
  isDefaultCrop,
} from '../services/cropService';
import { applyFilterToPage } from '../services/filterService';
import { DEFAULT_FILE_SIZE, createPassportPdf } from '../services/pdfService';
import { openSinglePageScanner } from '../services/scannerService';
import { formatDefaultDocumentName } from '../utils/format';

const PREVIEW_MAX_SIDE = 1000;
const SCANNER_ERROR_MESSAGE =
  'Could not open the document scanner. Check camera permission and try again.';
const PDF_ERROR_MESSAGE =
  'Could not create your Passport PDF. Check free storage and try again.';

function cropKey(corners) {
  if (!corners || isDefaultCrop(corners)) {
    return 'full';
  }
  const f = (v) => v.toFixed(3);
  return `${f(corners.tl.x)},${f(corners.tl.y)}_${f(corners.br.x)},${f(corners.br.y)}`;
}

export function usePassportFlow({ onSaveDocument }) {
  const [step, setStep] = useState('idle'); // 'idle' | 'preview' | 'save'
  const [isScanning, setIsScanning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savingMessage, setSavingMessage] = useState('');
  const [pageUri, setPageUri] = useState(null);
  const [cropCorners, setCropCorners] = useState(null);
  const [filter, setFilter] = useState('colour'); // Passport always defaults to 'colour'.
  const [blurInfo, setBlurInfo] = useState({ isBlurry: false, partialBlur: false, score: null, dismissed: false });
  const [rotation, setRotation] = useState(0);
  const [edits, setEdits] = useState(null);
  const [watermark, setWatermark] = useState(null);
  const [signatureCache, setSignatureCache] = useState({});
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [previewBase64, setPreviewBase64] = useState(null);
  const [originalPreviewUri, setOriginalPreviewUri] = useState(null);
  const [defaultName, setDefaultName] = useState('');
  const [scanError, setScanError] = useState(null);
  const [noticeMessage, setNoticeMessage] = useState(null);
  const [allPages, setAllPages] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);

  const scanInProgressRef = useRef(false);
  const cacheRef = useRef({});
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearScanError = useCallback(() => setScanError(null), []);
  const clearNoticeMessage = useCallback(() => setNoticeMessage(null), []);

  const resetAll = useCallback(() => {
    cacheRef.current = {};
    setStep('idle');
    setPageUri(null);
    setCropCorners(null);
    setFilter('colour');
    setBlurInfo({ isBlurry: false, partialBlur: false, score: null, dismissed: false });
    setRotation(0);
    setEdits(null);
    setWatermark(null);
    setSignatureCache({});
    setIsEnhancing(false);
    setPreviewBase64(null);
    setOriginalPreviewUri(null);
    setDefaultName('');
    setAllPages([]);
    setActiveIndex(0);
  }, []);

  useEffect(() => {
    if (step !== 'preview' || !pageUri) {
      setIsEnhancing(false);
      return;
    }

    const cKey = cropKey(cropCorners);
    const cacheId = `${pageUri}|${cKey}|${filter}`;
    if (cacheRef.current[cacheId]) {
      setPreviewBase64(cacheRef.current[cacheId]);
      setIsEnhancing(false);
      return;
    }

    let cancelled = false;
    setIsEnhancing(true);
    let tempCrop = null;

    (async () => {
      await new Promise((r) => setTimeout(r, 16));
      if (cancelled || !mountedRef.current) return;
      try {
        tempCrop = await applyCropToTempFile(pageUri, cropCorners);
        if (!cancelled && mountedRef.current) {
          setOriginalPreviewUri(tempCrop.uri);
        }
        const { base64 } = await applyFilterToPage(tempCrop.uri, filter, PREVIEW_MAX_SIDE, null);
        if (!cancelled && mountedRef.current) {
          cacheRef.current[cacheId] = base64;
          setPreviewBase64(base64);
        }
      } catch {
        if (!cancelled && mountedRef.current) {
          setPreviewBase64(null);
        }
      } finally {
        cleanupTempCrop(tempCrop);
        if (!cancelled && mountedRef.current) {
          setIsEnhancing(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [step, pageUri, cropCorners, filter]);

  const previewUri = pageUri
    ? filter === 'original'
      ? originalPreviewUri || pageUri
      : previewBase64
        ? `data:image/jpeg;base64,${previewBase64}`
        : pageUri
    : null;

  const previewBase64Lengths = previewBase64 ? [previewBase64.length] : [];

  const runBlurCheck = useCallback(async (uri) => {
    setBlurInfo({ isBlurry: false, partialBlur: false, score: null, dismissed: false });
    await new Promise((r) => setTimeout(r, 16));
    const result = await measureBlur(uri);
    if (mountedRef.current) {
      setBlurInfo({
        isBlurry: Boolean(result.isBlurry),
        partialBlur: Boolean(result.partialBlur),
        score: result.score,
        dismissed: false,
      });
    }
  }, []);

  const dismissBlur = useCallback(() => {
    setBlurInfo((prev) => ({ ...prev, dismissed: true }));
  }, []);

  const startPassportScan = useCallback(async () => {
    if (scanInProgressRef.current || isSaving || step !== 'idle') {
      return;
    }
    scanInProgressRef.current = true;
    setIsScanning(true);
    setScanError(null);
    try {
      const result = await openSinglePageScanner('PASSPORT PHOTO PAGE (open flat)');
      if (!result?.uri) {
        return;
      }
      cacheRef.current = {};
      setPageUri(result.uri);
      setOriginalPreviewUri(result.uri);
      setCropCorners(null);
      setFilter('colour');
      setRotation(0);
      setEdits(null);
      setWatermark(null);
      setSignatureCache({});
      setPreviewBase64(null);
      setAllPages([
        {
          uri: result.uri,
          cropCorners: null,
          filter: 'colour',
          rotation: 0,
          blurInfo: { isBlurry: false, partialBlur: false, score: null, dismissed: false },
          edits: null,
        },
      ]);
      setActiveIndex(0);
      setDefaultName(formatDefaultDocumentName(new Date(), 'Passport'));
      setStep('preview');
      runBlurCheck(result.uri);
    } catch {
      setScanError(SCANNER_ERROR_MESSAGE);
    } finally {
      scanInProgressRef.current = false;
      setIsScanning(false);
    }
  }, [isSaving, runBlurCheck, step]);

  const retake = useCallback(async () => {
    if (scanInProgressRef.current || isSaving) {
      return;
    }
    scanInProgressRef.current = true;
    setIsScanning(true);
    setScanError(null);
    try {
      const result = await openSinglePageScanner('PASSPORT PHOTO PAGE (open flat)');
      if (!result?.uri) {
        return;
      }
      cacheRef.current = {};
      setPageUri(result.uri);
      setOriginalPreviewUri(result.uri);
      setCropCorners(null);
      setFilter('colour');
      setRotation(0);
      setEdits(null);
      setPreviewBase64(null);
      runBlurCheck(result.uri);
    } catch {
      setScanError(SCANNER_ERROR_MESSAGE);
    } finally {
      scanInProgressRef.current = false;
      setIsScanning(false);
    }
  }, [isSaving, runBlurCheck]);

  const rotate90 = useCallback(() => {
    setRotation((prev) => (prev + 90) % 360);
  }, []);

  const applyEdits = useCallback(
    ({ editsByPage, watermark: nextWatermark, signatureImageById }) => {
      if (signatureImageById && typeof signatureImageById === 'object') {
        setSignatureCache((prev) => ({ ...prev, ...signatureImageById }));
      }
      setEdits(editsByPage?.[0] || null);
      setWatermark(nextWatermark || null);
    },
    []
  );

  const buildCurrentSnapshot = useCallback(
    () => ({
      uri: pageUri,
      cropCorners,
      filter,
      rotation,
      blurInfo,
      edits,
    }),
    [blurInfo, cropCorners, edits, filter, pageUri, rotation]
  );

  const loadPageState = useCallback((entry) => {
    if (!entry) return;
    setPageUri(entry.uri);
    setOriginalPreviewUri(entry.uri);
    setCropCorners(entry.cropCorners || null);
    setFilter(entry.filter || 'colour');
    setRotation(entry.rotation || 0);
    setBlurInfo(
      entry.blurInfo || { isBlurry: false, partialBlur: false, score: null, dismissed: false }
    );
    setEdits(entry.edits || null);
    setPreviewBase64(null);
  }, []);

  const addPage = useCallback(async () => {
    if (scanInProgressRef.current || isSaving) {
      return;
    }
    scanInProgressRef.current = true;
    setIsScanning(true);
    setScanError(null);
    try {
      const result = await openSinglePageScanner('PASSPORT PAGE (open flat)');
      if (!result?.uri) {
        return;
      }
      const nextEntry = {
        uri: result.uri,
        cropCorners: null,
        filter: 'colour',
        rotation: 0,
        blurInfo: { isBlurry: false, partialBlur: false, score: null, dismissed: false },
        edits: null,
      };
      const base = allPages.length > 0 ? [...allPages] : [buildCurrentSnapshot()];
      base[activeIndex] = buildCurrentSnapshot();
      const nextIndex = base.length;
      base.push(nextEntry);
      setAllPages(base);
      setActiveIndex(nextIndex);
      loadPageState(nextEntry);
      runBlurCheck(result.uri);
    } catch {
      setScanError(SCANNER_ERROR_MESSAGE);
    } finally {
      scanInProgressRef.current = false;
      setIsScanning(false);
    }
  }, [activeIndex, allPages, buildCurrentSnapshot, isSaving, loadPageState, runBlurCheck]);

  const goToPage = useCallback(
    (targetIdx) => {
      const base = allPages.length > 0 ? [...allPages] : [buildCurrentSnapshot()];
      if (targetIdx < 0 || targetIdx >= base.length || targetIdx === activeIndex) {
        return;
      }
      base[activeIndex] = buildCurrentSnapshot();
      setAllPages(base);
      setActiveIndex(targetIdx);
      loadPageState(base[targetIdx]);
    },
    [activeIndex, allPages, buildCurrentSnapshot, loadPageState]
  );

  const deleteCurrentPage = useCallback(() => {
    const base = allPages.length > 0 ? [...allPages] : [buildCurrentSnapshot()];
    if (base.length <= 1) {
      return;
    }
    const next = base.filter((_, idx) => idx !== activeIndex);
    const nextIdx = Math.min(activeIndex, next.length - 1);
    setAllPages(next);
    setActiveIndex(nextIdx);
    loadPageState(next[nextIdx]);
  }, [activeIndex, allPages, buildCurrentSnapshot, loadPageState]);

  const continueToSave = useCallback(() => {
    if (!pageUri) {
      return;
    }
    setStep('save');
  }, [pageUri]);

  const backToPreview = useCallback(() => {
    setStep('preview');
  }, []);

  const confirmSave = useCallback(
    async ({ name, fileSizePreset = DEFAULT_FILE_SIZE, folderId = null }) => {
      if (!pageUri || isSaving) {
        return false;
      }
      const trimmed = typeof name === 'string' ? name.trim() : '';
      const finalName = trimmed.length > 0 ? trimmed : defaultName;

      const finalPages = allPages.length > 0 ? [...allPages] : [buildCurrentSnapshot()];
      finalPages[activeIndex] = buildCurrentSnapshot();

      setIsSaving(true);
      setSavingMessage(
        finalPages.length > 1
          ? `Preparing ${finalPages.length} passport pages...`
          : `${filter === 'original' ? 'Preparing' : 'Enhancing'} passport page...`
      );
      try {
        const pdfResult = await createPassportPdf({
          pages: finalPages,
          watermark,
          signatureImageById: signatureCache,
          fileSizePreset,
          onProgress: (msg) => {
            if (mountedRef.current) {
              setSavingMessage(msg);
            }
          },
        });
        if (mountedRef.current) {
          setSavingMessage('Saving PDF...');
        }
        const saved = await onSaveDocument({
          pdfUri: pdfResult.pdfUri,
          name: finalName,
          pageCount: pdfResult.pageCount,
          pageJpgUris: pdfResult.pageJpgUris,
          folderId,
        });
        if (saved) {
          if (pdfResult.fallbackCount > 0) {
            setNoticeMessage('One or more passport pages could not be enhanced and were saved as original.');
          }
          resetAll();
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
    [activeIndex, allPages, buildCurrentSnapshot, defaultName, filter, isSaving, onSaveDocument, pageUri, resetAll, signatureCache, watermark]
  );

  const discard = useCallback(() => {
    if (isSaving) {
      return;
    }
    resetAll();
  }, [isSaving, resetAll]);

  return {
    isScanning,
    isSaving,
    savingMessage,
    isPreviewVisible: step === 'preview',
    isSaveModalVisible: step === 'save',
    pageUri,
    cropCorners,
    setCropCorners,
    filter,
    setFilter,
    blurInfo,
    dismissBlur,
    previewUri,
    originalPreviewUri: originalPreviewUri || pageUri,
    previewBase64Lengths,
    rotation,
    enhanced: filter !== 'original',
    isEnhancing,
    edits,
    watermark,
    applyEdits,
    defaultName,
    scanError,
    noticeMessage,
    clearScanError,
    clearNoticeMessage,
    startPassportScan,
    retake,
    addPage,
    goToPage,
    deleteCurrentPage,
    pageCount: Math.max(1, allPages.length),
    activePageIndex: activeIndex,
    rotate90,
    setEnhanced: (val) => setFilter(val ? 'colour' : 'original'),
    continueToSave,
    backToPreview,
    confirmSave,
    discard,
  };
}
