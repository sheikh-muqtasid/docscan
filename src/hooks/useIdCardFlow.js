// Coordinates the ID Card (CNIC) flow: scan front -> scan back -> preview/retake -> name -> save 1 A4 PDF.

import { useCallback, useEffect, useRef, useState } from 'react';
import { measureBlur } from '../services/blurService';
import { enhanceImage } from '../services/enhanceService';
import { DEFAULT_FILE_SIZE, createIdCardPdf } from '../services/pdfService';
import { openSinglePageScanner } from '../services/scannerService';
import { formatDefaultDocumentName } from '../utils/format';

const PREVIEW_MAX_SIDE = 1000;
const SCANNER_ERROR_MESSAGE =
  'The document scanner is not ready. Check your internet connection and try again.';
const PDF_ERROR_MESSAGE = 'Could not create your ID card PDF. Please try again.';

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Manages ID card (CNIC) front/back scanning, preview enhancement, retake, PDF build, and save modal.
 * Input: { onSaveDocument: ({ pdfUri, name, pageCount }) => Promise<object | null> }.
 * Returns state and actions for IdCardPreviewModal and SaveModal.
 */
export function useIdCardFlow({ onSaveDocument }) {
  const [step, setStep] = useState('idle'); // 'idle' | 'preview' | 'save'
  const [isScanning, setIsScanning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savingMessage, setSavingMessage] = useState('');
  const [frontUri, setFrontUri] = useState(null);
  const [backUri, setBackUri] = useState(null);
  const [frontBlur, setFrontBlur] = useState({ isBlurry: false, partialBlur: false, score: null, dismissed: false });
  const [backBlur, setBackBlur] = useState({ isBlurry: false, partialBlur: false, score: null, dismissed: false });
  const [enhanced, setEnhanced] = useState(true);
  const [previewVersion, setPreviewVersion] = useState(0);
  const [isFrontEnhancing, setIsFrontEnhancing] = useState(false);
  const [isBackEnhancing, setIsBackEnhancing] = useState(false);
  const [defaultName, setDefaultName] = useState('');
  const [scanError, setScanError] = useState(null);
  const [noticeMessage, setNoticeMessage] = useState(null);

  const scanInProgressRef = useRef(false);
  const previewCacheRef = useRef({});
  const enhanceChainRef = useRef(Promise.resolve());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearScanError = useCallback(() => {
    setScanError(null);
  }, []);

  const clearNoticeMessage = useCallback(() => {
    setNoticeMessage(null);
  }, []);

  const resetAll = useCallback(() => {
    previewCacheRef.current = {};
    setStep('idle');
    setFrontUri(null);
    setBackUri(null);
    setFrontBlur({ isBlurry: false, partialBlur: false, score: null, dismissed: false });
    setBackBlur({ isBlurry: false, partialBlur: false, score: null, dismissed: false });
    setEnhanced(true);
    setIsFrontEnhancing(false);
    setIsBackEnhancing(false);
    setDefaultName('');
    setPreviewVersion((v) => v + 1);
  }, []);

  // Automatically enhance preview for any side that does not yet have a cached preview.
  useEffect(() => {
    if (step !== 'preview' || !enhanced) {
      setIsFrontEnhancing(false);
      setIsBackEnhancing(false);
      return;
    }

    const targets = [
      { key: 'front', uri: frontUri, setBusy: setIsFrontEnhancing },
      { key: 'back', uri: backUri, setBusy: setIsBackEnhancing },
    ].filter((item) => Boolean(item.uri) && !previewCacheRef.current[item.uri]);

    if (targets.length === 0) {
      return;
    }

    let cancelled = false;
    targets.forEach((item) => item.setBusy(true));

    // Process one side at a time so Skia temporary images never overlap.
    enhanceChainRef.current = enhanceChainRef.current
      .catch(() => {})
      .then(async () => {
        for (const item of targets) {
          if (cancelled || !mountedRef.current) {
            return;
          }
          if (previewCacheRef.current[item.uri]) {
            item.setBusy(false);
            continue;
          }
          await delay(16);
          if (cancelled || !mountedRef.current) {
            return;
          }
          try {
            const base64Jpeg = await enhanceImage(item.uri, true, PREVIEW_MAX_SIDE, 'colour');
            if (!mountedRef.current) {
              return;
            }
            previewCacheRef.current[item.uri] = `data:image/jpeg;base64,${base64Jpeg}`;
            setPreviewVersion((v) => v + 1);
          } catch {
            if (!mountedRef.current) {
              return;
            }
            previewCacheRef.current[item.uri] = item.uri;
            setPreviewVersion((v) => v + 1);
          } finally {
            if (mountedRef.current) {
              item.setBusy(false);
            }
          }
        }
      });

    return () => {
      cancelled = true;
    };
  }, [step, enhanced, frontUri, backUri]);

  const frontPreviewUri = frontUri
    ? enhanced
      ? previewCacheRef.current[frontUri] ?? null
      : frontUri
    : null;

  const backPreviewUri = backUri
    ? enhanced
      ? previewCacheRef.current[backUri] ?? null
      : backUri
    : null;

  // Keeps previewVersion referenced so ESLint/react compiler never drops re-renders.
  void previewVersion;

  const runBlurCheck = useCallback(async (side, uri) => {
    const setter = side === 'front' ? setFrontBlur : setBackBlur;
    setter({ isBlurry: false, partialBlur: false, score: null, dismissed: false });
    await delay(16);
    const result = await measureBlur(uri);
    if (mountedRef.current) {
      setter({
        isBlurry: Boolean(result.isBlurry),
        partialBlur: Boolean(result.partialBlur),
        score: result.score,
        dismissed: false,
      });
    }
  }, []);

  const dismissBlur = useCallback((side) => {
    const setter = side === 'front' ? setFrontBlur : setBackBlur;
    setter((prev) => ({ ...prev, dismissed: true }));
  }, []);

  const startIdCardScan = useCallback(() => {
    if (scanInProgressRef.current || isSaving || step !== 'idle') {
      return;
    }

    // Open the guided Front -> Back screen first so the user always sees which side to scan.
    previewCacheRef.current = {};
    setFrontUri(null);
    setBackUri(null);
    setFrontBlur({ isBlurry: false, partialBlur: false, score: null, dismissed: false });
    setBackBlur({ isBlurry: false, partialBlur: false, score: null, dismissed: false });
    setEnhanced(true);
    setIsFrontEnhancing(false);
    setIsBackEnhancing(false);
    setScanError(null);
    setDefaultName(formatDefaultDocumentName(new Date(), 'ID Card'));
    setStep('preview');
  }, [isSaving, step]);

  const retakeSide = useCallback(
    async (side) => {
      if (scanInProgressRef.current || isSaving) {
        return;
      }

      scanInProgressRef.current = true;
      setIsScanning(true);
      setScanError(null);

      try {
        const label = side === 'front' ? 'Front' : 'Back';
        const result = await openSinglePageScanner(label);
        if (!result?.uri) {
          return;
        }
        const previousUri = side === 'front' ? frontUri : backUri;
        if (previousUri && previousUri !== result.uri) {
          delete previewCacheRef.current[previousUri];
        }
        delete previewCacheRef.current[result.uri];
        if (side === 'front') {
          setFrontUri(result.uri);
          runBlurCheck('front', result.uri);
        } else {
          setBackUri(result.uri);
          runBlurCheck('back', result.uri);
        }
      } catch {
        setScanError(SCANNER_ERROR_MESSAGE);
      } finally {
        scanInProgressRef.current = false;
        setIsScanning(false);
      }
    },
    [backUri, frontUri, isSaving, runBlurCheck]
  );

  const continueToSave = useCallback(() => {
    if (!frontUri || !backUri) {
      return;
    }
    setStep('save');
  }, [frontUri, backUri]);

  const backToPreview = useCallback(() => {
    setStep('preview');
  }, []);

  const confirmSave = useCallback(
    async (payload) => {
      if (!frontUri || !backUri || isSaving) {
        return false;
      }

      const rawName = typeof payload === 'string' ? payload : payload?.name;
      const fileSizePreset =
        typeof payload === 'object' && payload?.fileSizePreset
          ? payload.fileSizePreset
          : DEFAULT_FILE_SIZE;
      const folderId =
        typeof payload === 'object' && payload?.folderId ? payload.folderId : null;

      const trimmedName = typeof rawName === 'string' ? rawName.trim() : '';
      const finalName = trimmedName.length > 0 ? trimmedName : defaultName;

      setIsSaving(true);
      setSavingMessage(`${enhanced ? 'Enhancing' : 'Preparing'} front side...`);

      try {
        const pdfResult = await createIdCardPdf({
          frontUri,
          backUri,
          enhanced,
          fileSizePreset,
          onProgress: (message) => {
            if (mountedRef.current) {
              setSavingMessage(message);
            }
          },
        });

        if (mountedRef.current) {
          setSavingMessage('Saving PDF...');
        }

        const saved = await onSaveDocument({
          pdfUri: pdfResult.pdfUri,
          name: finalName,
          pageCount: 1,
          pageJpgUris: pdfResult.pageJpgUris,
          folderId,
        });

        if (saved) {
          if (pdfResult.fallbackCount > 0) {
            const msg =
              pdfResult.fallbackCount === 1
                ? '1 side could not be enhanced and was saved using the original image.'
                : 'Both sides could not be enhanced and were saved using the original images.';
            setNoticeMessage(msg);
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
    [backUri, defaultName, enhanced, frontUri, isSaving, onSaveDocument, resetAll]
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
    frontUri,
    backUri,
    frontBlur,
    backBlur,
    dismissBlur,
    frontPreviewUri,
    backPreviewUri,
    isFrontEnhancing,
    isBackEnhancing,
    enhanced,
    defaultName,
    scanError,
    noticeMessage,
    clearScanError,
    clearNoticeMessage,
    startIdCardScan,
    retakeSide,
    setEnhanced,
    continueToSave,
    backToPreview,
    confirmSave,
    discard,
  };
}
