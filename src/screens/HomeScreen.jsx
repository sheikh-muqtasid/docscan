// HomeScreen.jsx - Main screen: search, sort, folders, saved PDFs, Scan menu, and Phase 1+2 flows.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AccountModal } from '../components/AccountModal';
import { ArrangePagesModal } from '../components/ArrangePagesModal';
import { CropModal } from '../components/CropModal';
import { DocumentActionsModal } from '../components/DocumentActionsModal';
import { DocumentCard } from '../components/DocumentCard';
import { EditToolsModal } from '../components/EditToolsModal';
import { EmptyState } from '../components/EmptyState';
import { FolderPickerModal } from '../components/FolderPickerModal';
import { IdCardPreviewModal } from '../components/IdCardPreviewModal';
import { JpgPickerModal } from '../components/JpgPickerModal';
import { LoadingOverlay } from '../components/LoadingOverlay';
import { LockSettingsModal } from '../components/LockSettingsModal';
import { OcrTextModal } from '../components/OcrTextModal';
import { PassportPreviewModal } from '../components/PassportPreviewModal';
import { PasswordPromptModal } from '../components/PasswordPromptModal';
import { PreviewModal } from '../components/PreviewModal';
import { QrListModal } from '../components/QrListModal';
import { QrResultModal } from '../components/QrResultModal';
import { QrScannerModal } from '../components/QrScannerModal';
import { SaveModal } from '../components/SaveModal';
import { ScanButton } from '../components/ScanButton';
import { ScanMenuModal } from '../components/ScanMenuModal';
import { SettingsModal } from '../components/SettingsModal';
import { SharePasswordModal } from '../components/SharePasswordModal';
import { TextPromptModal } from '../components/TextPromptModal';
import { TranslateModal } from '../components/TranslateModal';
import { UrduOcrTestModal } from '../components/UrduOcrTestModal';
import { RADII, SPACING, useTheme } from '../constants/theme';
import { useDocuments } from '../hooks/useDocuments';
import { useIdCardFlow } from '../hooks/useIdCardFlow';
import { usePassportFlow } from '../hooks/usePassportFlow';
import { useScanFlow } from '../hooks/useScanFlow';
import {
  clearQrHistory,
  loadQrHistoryState,
  saveQrToHistoryIfAllowed,
  setQrHistoryEnabled,
} from '../services/qrHistoryService';
import { clearTempCacheFiles, setSecureScreen } from '../services/cryptoService';
import { shareDocumentWithPassword } from '../services/shareService';
import { loadSettingsSync, saveSettings } from '../services/settingsService';
import { decryptStoredFileToTemp } from '../services/storageService';

const SORT_LABELS = {
  newest: 'Newest',
  oldest: 'Oldest',
  name_asc: 'A–Z',
  name_desc: 'Z–A',
};

const SORT_CYCLE = ['newest', 'oldest', 'name_asc', 'name_desc'];

function formatDocumentCount(count) {
  return count === 1 ? '1 document' : `${count} documents`;
}

export function HomeScreen({ account: propAccount = null, onAccountChange }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const [successMessage, setSuccessMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState('newest');
  const [selectedFolderFilter, setSelectedFolderFilter] = useState('all'); // 'all' | 'unfiled' | folderId
  const [pdfPageSize, setPdfPageSize] = useState(() => loadSettingsSync().pdfPageSize);
  const [watermarkIdentity, setWatermarkIdentity] = useState(() => {
    const s = loadSettingsSync();
    return {
      watermarkUserName: s.watermarkUserName || '',
      watermarkOffice: s.watermarkOffice || '',
    };
  });
  const [blockScreenshots, setBlockScreenshots] = useState(() => Boolean(loadSettingsSync().blockScreenshots));
  const [isScanMenuVisible, setIsScanMenuVisible] = useState(false);
  const [jpgPickerDoc, setJpgPickerDoc] = useState(null);
  const [actionMenuDoc, setActionMenuDoc] = useState(null);
  const [sharePasswordDoc, setSharePasswordDoc] = useState(null);
  const [isSharePasswordWorking, setIsSharePasswordWorking] = useState(false);
  const [sharePasswordError, setSharePasswordError] = useState('');
  const [ocrDoc, setOcrDoc] = useState(null);
  const [translateState, setTranslateState] = useState(null); // { text, source }
  const [isUrduTestVisible, setIsUrduTestVisible] = useState(false);
  const [isLockSettingsVisible, setIsLockSettingsVisible] = useState(false);
  const [passwordModalConfig, setPasswordModalConfig] = useState(null); // { mode, targetLabel, existingLockHash, onDone }
  const [editToolsConfig, setEditToolsConfig] = useState(null); // { mode: 'preview' | 'passport' } | { mode: 'saved', doc, pages }
  const [editToolsSaving, setEditToolsSaving] = useState(false);
  const [editToolsMessage, setEditToolsMessage] = useState('');
  const [cropPageIndex, setCropPageIndex] = useState(null);
  const [isPassportCropOpen, setIsPassportCropOpen] = useState(false);
  const [arrangeConfig, setArrangeConfig] = useState(null); // { mode: 'preview' } | { mode: 'saved', doc, pages }
  const [arrangeSavingMessage, setArrangeSavingMessage] = useState('');
  const [isArrangeSaving, setIsArrangeSaving] = useState(false);
  const [promptConfig, setPromptConfig] = useState(null);
  const [folderPickerConfig, setFolderPickerConfig] = useState(null);
  const [saveFolderId, setSaveFolderId] = useState(null);
  const [isQrScannerVisible, setIsQrScannerVisible] = useState(false);
  const [qrScanEnabled, setQrScanEnabled] = useState(true);
  const [qrListState, setQrListState] = useState(null);
  const [qrResultState, setQrResultState] = useState(null);
  const [isSettingsVisible, setIsSettingsVisible] = useState(false);
  const [isAccountVisible, setIsAccountVisible] = useState(false);
  const [qrHistoryState, setQrHistoryState] = useState({ historyEnabled: false, items: [] });
  const successTimerRef = useRef(null);
  const account = propAccount;

  useEffect(() => {
    loadQrHistoryState().then(setQrHistoryState);
  }, []);

  const handleChangePdfPageSize = useCallback(async (nextMode) => {
    setPdfPageSize(nextMode);
    try {
      await saveSettings({ pdfPageSize: nextMode });
    } catch (error) {
      console.warn('Could not save page size preference:', error?.message || 'unknown_error');
    }
  }, []);

  const handleToggleBlockScreenshots = useCallback(async (enabled) => {
    setBlockScreenshots(enabled);
    await setSecureScreen(enabled);
    try {
      await saveSettings({ blockScreenshots: enabled });
    } catch (error) {
      console.warn('Could not save screenshot setting:', error?.message || 'unknown_error');
    }
  }, []);

  const handleChangeWatermarkIdentity = useCallback(async (partial) => {
    setWatermarkIdentity((prev) => ({ ...prev, ...partial }));
    try {
      await saveSettings(partial);
    } catch (error) {
      console.warn('Could not save watermark identity:', error?.message || 'unknown_error');
    }
  }, []);

  const {
    documents,
    folders,
    isLoading,
    isBusy,
    error: documentsError,
    clearError: clearDocumentsError,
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
  } = useDocuments();

  const scanFlow = useScanFlow({ onSaveDocument: addDocument });
  const idCardFlow = useIdCardFlow({ onSaveDocument: addDocument });
  const passportFlow = usePassportFlow({ onSaveDocument: addDocument });

  const folderNameById = useMemo(() => {
    const map = {};
    folders.forEach((f) => {
      map[f.id] = f.name;
    });
    return map;
  }, [folders]);

  const activeFolderObj = useMemo(
    () =>
      selectedFolderFilter !== 'all' && selectedFolderFilter !== 'unfiled'
        ? folders.find((f) => f.id === selectedFolderFilter) || null
        : null,
    [folders, selectedFolderFilter]
  );

  // If the selected folder gets deleted elsewhere, fall back to All.
  useEffect(() => {
    if (
      selectedFolderFilter !== 'all' &&
      selectedFolderFilter !== 'unfiled' &&
      !folders.some((f) => f.id === selectedFolderFilter)
    ) {
      setSelectedFolderFilter('all');
    }
  }, [folders, selectedFolderFilter]);

  const visibleDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = documents.filter((doc) => {
      if (selectedFolderFilter === 'unfiled' && doc.folderId) {
        return false;
      }
      if (
        selectedFolderFilter !== 'all' &&
        selectedFolderFilter !== 'unfiled' &&
        doc.folderId !== selectedFolderFilter
      ) {
        return false;
      }
      if (q) {
        const nameMatch = String(doc.name || '').toLowerCase().includes(q);
        const ocrMatch = String(doc.ocrText || '').toLowerCase().includes(q);
        if (!nameMatch && !ocrMatch) {
          return false;
        }
      }
      return true;
    });

    const sorted = [...filtered];
    if (sortMode === 'oldest') {
      sorted.sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
    } else if (sortMode === 'name_asc') {
      sorted.sort((a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' })
      );
    } else if (sortMode === 'name_desc') {
      sorted.sort((a, b) =>
        String(b.name || '').localeCompare(String(a.name || ''), undefined, { sensitivity: 'base' })
      );
    } else {
      sorted.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
    }
    return sorted;
  }, [documents, searchQuery, selectedFolderFilter, sortMode]);

  const showSuccess = useCallback((message) => {
    if (successTimerRef.current) {
      clearTimeout(successTimerRef.current);
    }
    setSuccessMessage(message);
    successTimerRef.current = setTimeout(() => {
      setSuccessMessage('');
      successTimerRef.current = null;
    }, 2500);
  }, []);

  const handleAccountChange = useCallback(
    async (nextAccount) => {
      await onAccountChange?.(nextAccount);
      if (nextAccount?.name && !watermarkIdentity.watermarkUserName) {
        const partial = { watermarkUserName: nextAccount.name };
        setWatermarkIdentity((prev) => ({ ...prev, ...partial }));
        try {
          await saveSettings(partial);
        } catch {
          // Ignore settings write error.
        }
      }
      if (nextAccount?.email) {
        showSuccess('Signed in with Gmail.');
      }
    },
    [onAccountChange, watermarkIdentity.watermarkUserName, showSuccess]
  );

  useEffect(() => {
    return () => {
      if (successTimerRef.current) {
        clearTimeout(successTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (scanFlow.scanError) {
      Alert.alert('Scanner Error', scanFlow.scanError);
      scanFlow.clearScanError();
    }
  }, [scanFlow.scanError, scanFlow.clearScanError]);

  useEffect(() => {
    if (scanFlow.noticeMessage) {
      Alert.alert('Note', scanFlow.noticeMessage);
      scanFlow.clearNoticeMessage();
    }
  }, [scanFlow.noticeMessage, scanFlow.clearNoticeMessage]);

  useEffect(() => {
    if (idCardFlow.scanError) {
      Alert.alert('Scanner Error', idCardFlow.scanError);
      idCardFlow.clearScanError();
    }
  }, [idCardFlow.scanError, idCardFlow.clearScanError]);

  useEffect(() => {
    if (idCardFlow.noticeMessage) {
      Alert.alert('Note', idCardFlow.noticeMessage);
      idCardFlow.clearNoticeMessage();
    }
  }, [idCardFlow.noticeMessage, idCardFlow.clearNoticeMessage]);

  useEffect(() => {
    if (passportFlow.scanError) {
      Alert.alert('Scanner Error', passportFlow.scanError);
      passportFlow.clearScanError();
    }
  }, [passportFlow.scanError, passportFlow.clearScanError]);

  useEffect(() => {
    if (passportFlow.noticeMessage) {
      Alert.alert('Note', passportFlow.noticeMessage);
      passportFlow.clearNoticeMessage();
    }
  }, [passportFlow.noticeMessage, passportFlow.clearNoticeMessage]);

  useEffect(() => {
    if (documentsError) {
      Alert.alert('Something went wrong', documentsError);
      clearDocumentsError();
    }
  }, [documentsError, clearDocumentsError]);

  const anySaveModalVisible =
    (scanFlow.isSaveModalVisible && !scanFlow.isSaving) ||
    (idCardFlow.isSaveModalVisible && !idCardFlow.isSaving) ||
    (passportFlow.isSaveModalVisible && !passportFlow.isSaving);

  useEffect(() => {
    if (anySaveModalVisible) {
      setSaveFolderId(activeFolderObj ? activeFolderObj.id : null);
    }
  }, [anySaveModalVisible]);

  const handleConfirmSave = useCallback(
    async (payload) => {
      const didSave = await scanFlow.confirmSave(payload);
      if (didSave) {
        showSuccess('Document saved.');
      }
    },
    [scanFlow.confirmSave, showSuccess]
  );

  const handleConfirmIdCardSave = useCallback(
    async (payload) => {
      const didSave = await idCardFlow.confirmSave(payload);
      if (didSave) {
        showSuccess('ID Card saved.');
      }
    },
    [idCardFlow.confirmSave, showSuccess]
  );

  const handleConfirmPassportSave = useCallback(
    async (payload) => {
      const didSave = await passportFlow.confirmSave(payload);
      if (didSave) {
        showSuccess('Passport saved.');
      }
    },
    [passportFlow.confirmSave, showSuccess]
  );

  const handleDeletePress = useCallback(
    (document) => {
      Alert.alert(
        'Delete document?',
        `Are you sure you want to delete "${document.name}"?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              removeDocument(document.id);
            },
          },
        ]
      );
    },
    [removeDocument]
  );

  const handleOpenSavedEditTools = useCallback(async (document) => {
    const jpgs = Array.isArray(document?.jpgFileNames) ? document.jpgFileNames : [];
    if (jpgs.length === 0) {
      return;
    }
    const pages = [];
    for (const jpgFileName of jpgs) {
      try {
        const uri = await decryptStoredFileToTemp(jpgFileName);
        pages.push({
          id: jpgFileName,
          uri,
          rotation: 0,
        });
      } catch {
        // Skip invalid entry.
      }
    }
    if (pages.length === 0) {
      return;
    }
    setEditToolsConfig({ mode: 'saved', doc: document, pages });
  }, []);

  const handleSaveEditTools = useCallback(
    async ({ editsByPage, watermark, signatureImageById, mode, didRedact }) => {
      const cfg = editToolsConfig;
      if (!cfg) {
        return;
      }
      if (cfg.mode === 'preview') {
        scanFlow.applyEditsToScan({ editsByPage, watermark, signatureImageById });
        setEditToolsConfig(null);
        showSuccess(didRedact ? 'Redaction masks queued for PDF export.' : 'Edits applied.');
        return;
      }
      if (cfg.mode === 'passport') {
        passportFlow.applyEdits({ editsByPage, watermark, signatureImageById });
        setEditToolsConfig(null);
        showSuccess(didRedact ? 'Redaction masks queued for PDF export.' : 'Edits applied.');
        return;
      }

      setEditToolsSaving(true);
      setEditToolsMessage(didRedact ? 'Applying redactions...' : 'Applying edits...');
      const ok = await applyEditsToSavedDocument({
        document: cfg.doc,
        editsByPage,
        watermark,
        signatureImageById,
        mode,
        didRedact,
        pageSizeMode: pdfPageSize,
        onProgress: (cur, total) => {
          setEditToolsMessage(
            `${didRedact ? 'Redacting' : 'Updating'} page ${cur} of ${total}...`
          );
        },
      });
      setEditToolsSaving(false);
      setEditToolsMessage('');
      setEditToolsConfig(null);
      if (ok) {
        showSuccess(
          mode === 'redacted_copy'
            ? 'Redacted copy saved.'
            : didRedact
              ? 'Content permanently redacted.'
              : 'Document updated.'
        );
      }
    },
    [applyEditsToSavedDocument, editToolsConfig, passportFlow.applyEdits, pdfPageSize, scanFlow.applyEditsToScan, showSuccess]
  );

  const runIfUnlocked = useCallback((doc, action) => {
    if (!doc?.lockHash) {
      action();
      return;
    }
    setPasswordModalConfig({
      mode: 'unlock',
      targetLabel: doc.name,
      existingLockHash: doc.lockHash,
      onDone: action,
    });
  }, []);

  const handleDocumentMorePress = useCallback((document) => {
    setActionMenuDoc(document);
  }, []);

  const handleDeleteActiveFolder = useCallback(() => {
    if (!activeFolderObj) {
      return;
    }
    const docsInFolder = documents.filter((d) => d.folderId === activeFolderObj.id).length;
    if (docsInFolder === 0) {
      Alert.alert('Delete folder?', `Delete empty folder "${activeFolderObj.name}"?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete folder',
          style: 'destructive',
          onPress: () => {
            removeFolder(activeFolderObj.id, { deleteDocuments: false });
          },
        },
      ]);
      return;
    }

    Alert.alert(
      `Delete "${activeFolderObj.name}"?`,
      `This folder has ${formatDocumentCount(docsInFolder)}. What should happen to them?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Move to Unfiled',
          onPress: () => {
            removeFolder(activeFolderObj.id, { deleteDocuments: false });
          },
        },
        {
          text: 'Delete documents',
          style: 'destructive',
          onPress: () => {
            removeFolder(activeFolderObj.id, { deleteDocuments: true });
          },
        },
      ]
    );
  }, [activeFolderObj, documents, removeFolder]);

  const handlePromptSubmit = useCallback(
    async (value) => {
      const config = promptConfig;
      setPromptConfig(null);
      if (!config) {
        return;
      }
      if (config.type === 'create_folder') {
        const created = await addFolder(value);
        if (created) {
          showSuccess('Folder created.');
          if (config.assignToSave) {
            setSaveFolderId(created.id);
          }
        }
      } else if (config.type === 'rename_folder') {
        const ok = await renameSelectedFolder(config.targetId, value);
        if (ok) {
          showSuccess('Folder renamed.');
        }
      } else if (config.type === 'rename_doc') {
        const ok = await renameSelectedDocument(config.targetId, value);
        if (ok) {
          showSuccess('Document renamed.');
        }
      }
    },
    [addFolder, promptConfig, renameSelectedDocument, renameSelectedFolder, showSuccess]
  );

  const handleShareJpgPress = useCallback(
    (document) => {
      const jpgs = Array.isArray(document?.jpgFileNames) ? document.jpgFileNames : [];
      if (jpgs.length === 0) {
        return;
      }
      if (jpgs.length === 1) {
        shareSelectedDocumentAsJpg(document, jpgs[0], 1, 1);
        return;
      }
      setJpgPickerDoc(document);
    },
    [shareSelectedDocumentAsJpg]
  );

  const handleSelectJpgPage = useCallback(
    (jpgFileName, pageNumber, totalPages) => {
      const doc = jpgPickerDoc;
      setJpgPickerDoc(null);
      if (doc) {
        shareSelectedDocumentAsJpg(doc, jpgFileName, pageNumber, totalPages);
      }
    },
    [jpgPickerDoc, shareSelectedDocumentAsJpg]
  );

  const handleCycleSort = useCallback(() => {
    setSortMode((prev) => {
      const idx = SORT_CYCLE.indexOf(prev);
      return SORT_CYCLE[(idx + 1) % SORT_CYCLE.length];
    });
  }, []);

  const handleEditSavedPagesPress = useCallback(async (document) => {
    const jpgs = Array.isArray(document?.jpgFileNames) ? document.jpgFileNames : [];
    if (jpgs.length === 0) {
      return;
    }
    const pagesFromDoc = [];
    for (const jpgFileName of jpgs) {
      try {
        const uri = await decryptStoredFileToTemp(jpgFileName);
        pagesFromDoc.push({
          id: jpgFileName,
          originalUri: uri,
          cropCorners: null,
          filter: 'original',
          rotation: 0,
          isSavedJpg: true,
        });
      } catch {
        // Skip invalid entry.
      }
    }
    if (pagesFromDoc.length === 0) {
      return;
    }
    setArrangeConfig({ mode: 'saved', doc: document, pages: pagesFromDoc });
  }, []);

  const previewUriById = useMemo(() => {
    const map = {};
    scanFlow.pages.forEach((p, idx) => {
      if (scanFlow.previewUris[idx]) {
        map[p.id] = scanFlow.previewUris[idx];
      }
    });
    return map;
  }, [scanFlow.pages, scanFlow.previewUris]);

  const handleArrangeDone = useCallback(
    async (arrangedPages) => {
      const cfg = arrangeConfig;
      if (!cfg) {
        return;
      }
      if (cfg.mode === 'preview') {
        scanFlow.reorderPages(arrangedPages);
        setArrangeConfig(null);
        return;
      }
      setIsArrangeSaving(true);
      setArrangeSavingMessage(`Preparing page 1 of ${arrangedPages.length}...`);
      const ok = await editSavedDocumentPages(
        cfg.doc,
        arrangedPages,
        (cur, total) => {
          setArrangeSavingMessage(`Updating page ${cur} of ${total}...`);
        },
        pdfPageSize
      );
      setIsArrangeSaving(false);
      setArrangeSavingMessage('');
      setArrangeConfig(null);
      if (ok) {
        showSuccess('Pages updated.');
      }
    },
    [arrangeConfig, editSavedDocumentPages, pdfPageSize, scanFlow.reorderPages, showSuccess]
  );

  const handleOpenQrScanner = useCallback(() => {
    setQrScanEnabled(true);
    setIsQrScannerVisible(true);
  }, []);

  const handleOpenQrResult = useCallback(async (rawText, fromCamera = false) => {
    setQrResultState({ raw: rawText, fromCamera });
    if (fromCamera) {
      const updated = await saveQrToHistoryIfAllowed(rawText);
      setQrHistoryState(updated);
    }
  }, []);

  const handleQrCodesDetected = useCallback(
    async (codes, source) => {
      if (!Array.isArray(codes) || codes.length === 0) {
        return;
      }
      setQrScanEnabled(false);
      const fromCamera = source === 'camera' || source === 'gallery';
      if (codes.length === 1) {
        await handleOpenQrResult(codes[0], fromCamera);
        return;
      }
      setQrListState({ codes, fromCamera });
    },
    [handleOpenQrResult]
  );

  const handleDocumentQrFound = useCallback((codes) => {
    if (!Array.isArray(codes) || codes.length === 0) {
      return;
    }
    if (codes.length === 1) {
      setQrResultState({ raw: codes[0], fromCamera: false });
      return;
    }
    setQrListState({ codes, fromCamera: false });
  }, []);

  const handleToggleQrHistory = useCallback(async (enabled) => {
    const updated = await setQrHistoryEnabled(enabled);
    setQrHistoryState(updated);
  }, []);

  const handleClearQrHistory = useCallback(async () => {
    const updated = await clearQrHistory();
    setQrHistoryState(updated);
    showSuccess('QR history cleared.');
  }, [showSuccess]);

  const renderItem = useCallback(
    ({ item }) => (
      <DocumentCard
        document={item}
        folderName={selectedFolderFilter === 'all' && item.folderId ? folderNameById[item.folderId] || null : null}
        onPress={(doc) => runIfUnlocked(doc, () => previewSelectedDocument(doc))}
        onShare={(doc) => runIfUnlocked(doc, () => shareSelectedDocument(doc))}
        onShareJpg={(doc) => runIfUnlocked(doc, () => handleShareJpgPress(doc))}
        onEditPages={(doc) => runIfUnlocked(doc, () => handleEditSavedPagesPress(doc))}
        onPrint={(doc) => runIfUnlocked(doc, () => printSelectedDocument(doc))}
        onOpenQr={handleDocumentQrFound}
        onMore={(doc) => runIfUnlocked(doc, () => handleDocumentMorePress(doc))}
      />
    ),
    [
      folderNameById,
      handleDocumentMorePress,
      handleDocumentQrFound,
      handleEditSavedPagesPress,
      handleShareJpgPress,
      previewSelectedDocument,
      printSelectedDocument,
      runIfUnlocked,
      selectedFolderFilter,
      shareSelectedDocument,
    ]
  );

  const anyScanning = scanFlow.isScanning || idCardFlow.isScanning || passportFlow.isScanning;
  const anySaving = scanFlow.isSaving || idCardFlow.isSaving || passportFlow.isSaving;
  const anyModalOpen =
    scanFlow.isPreviewModalVisible ||
    scanFlow.isSaveModalVisible ||
    idCardFlow.isPreviewVisible ||
    idCardFlow.isSaveModalVisible ||
    passportFlow.isPreviewVisible ||
    passportFlow.isSaveModalVisible ||
    Boolean(arrangeConfig) ||
    Boolean(editToolsConfig) ||
    Boolean(ocrDoc) ||
    Boolean(translateState) ||
    isUrduTestVisible ||
    isLockSettingsVisible ||
    Boolean(actionMenuDoc) ||
    isQrScannerVisible ||
    Boolean(qrListState) ||
    Boolean(qrResultState) ||
    isSettingsVisible;

  const activeSaveProps = idCardFlow.isSaveModalVisible
    ? {
        defaultName: idCardFlow.defaultName,
        pageCount: 1,
        isSaving: idCardFlow.isSaving,
        showPageSizeOption: false,
        previewBase64Lengths: [],
        onSave: handleConfirmIdCardSave,
        onDiscard: idCardFlow.backToPreview,
      }
    : passportFlow.isSaveModalVisible
      ? {
          defaultName: passportFlow.defaultName,
          pageCount: passportFlow.pageCount,
          isSaving: passportFlow.isSaving,
          showPageSizeOption: false,
          previewBase64Lengths: passportFlow.previewBase64Lengths,
          onSave: handleConfirmPassportSave,
          onDiscard: passportFlow.backToPreview,
        }
      : {
          defaultName: scanFlow.defaultName,
          pageCount: scanFlow.pageCount,
          isSaving: scanFlow.isSaving,
          showPageSizeOption: true,
          previewBase64Lengths: scanFlow.previewBase64Lengths,
          onSave: handleConfirmSave,
          onDiscard: scanFlow.backToPreview,
        };

  const savingMessage = scanFlow.isSaving
    ? scanFlow.savingMessage
    : idCardFlow.isSaving
      ? idCardFlow.savingMessage
      : passportFlow.isSaving
        ? passportFlow.savingMessage
        : 'Please wait...';

  const bottomPadding = Math.max(insets.bottom, SPACING.lg);
  const topPadding = Math.max(insets.top, SPACING.md);

  return (
    <View style={[styles.screen, { paddingTop: topPadding }]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>DocScan</Text>
          <Text style={styles.subtitle}>{formatDocumentCount(visibleDocuments.length)}</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            style={({ pressed }) => [styles.sortBtn, pressed && styles.chipPressed]}
            onPress={handleCycleSort}
            accessibilityRole="button"
            accessibilityLabel={`Sort order: ${SORT_LABELS[sortMode]}. Tap to change.`}
          >
            <Ionicons name="swap-vertical-outline" size={16} color={colors.primary} />
            <Text style={styles.sortText}>{SORT_LABELS[sortMode]}</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.settingsBtn, pressed && styles.chipPressed]}
            onPress={() => setIsSettingsVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Settings"
          >
            <Ionicons name="settings-outline" size={18} color={colors.textSecondary} />
          </Pressable>
        </View>
      </View>

      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search by name..."
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            accessibilityLabel="Search documents by name"
          />
          {searchQuery.length > 0 ? (
            <Pressable
              onPress={() => setSearchQuery('')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.foldersWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.foldersContent}
        >
          <Pressable
            style={[
              styles.folderChip,
              selectedFolderFilter === 'all' && styles.folderChipSelected,
            ]}
            onPress={() => setSelectedFolderFilter('all')}
            accessibilityRole="button"
            accessibilityLabel="All documents"
          >
            <Text
              style={[
                styles.folderChipText,
                selectedFolderFilter === 'all' && styles.folderChipTextSelected,
              ]}
            >
              All
            </Text>
          </Pressable>

          <Pressable
            style={[
              styles.folderChip,
              selectedFolderFilter === 'unfiled' && styles.folderChipSelected,
            ]}
            onPress={() => setSelectedFolderFilter('unfiled')}
            accessibilityRole="button"
            accessibilityLabel="Unfiled documents"
          >
            <Text
              style={[
                styles.folderChipText,
                selectedFolderFilter === 'unfiled' && styles.folderChipTextSelected,
              ]}
            >
              Unfiled
            </Text>
          </Pressable>

          {folders.map((folder) => {
            const isActive = selectedFolderFilter === folder.id;
            return (
              <Pressable
                key={folder.id}
                style={[styles.folderChip, isActive && styles.folderChipSelected]}
                onPress={() => {
                  if (folder.lockHash && !isActive) {
                    setPasswordModalConfig({
                      mode: 'unlock',
                      targetLabel: folder.name,
                      existingLockHash: folder.lockHash,
                      onDone: () => setSelectedFolderFilter(folder.id),
                    });
                    return;
                  }
                  setSelectedFolderFilter(folder.id);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Folder ${folder.name}`}
              >
                <Ionicons
                  name={folder.lockHash ? 'lock-closed-outline' : 'folder-outline'}
                  size={14}
                  color={isActive ? colors.onPrimary : colors.textSecondary}
                />
                <Text
                  style={[styles.folderChipText, isActive && styles.folderChipTextSelected]}
                  numberOfLines={1}
                >
                  {folder.name}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            style={({ pressed }) => [styles.newFolderChip, pressed && styles.chipPressed]}
            onPress={() =>
              setPromptConfig({
                type: 'create_folder',
                title: 'New Folder',
                label: 'Folder name',
                placeholder: 'e.g. Bills, Office, CNIC',
                initialValue: '',
                confirmLabel: 'Create',
              })
            }
            accessibilityRole="button"
            accessibilityLabel="Create new folder"
          >
            <Ionicons name="add" size={16} color={colors.primary} />
            <Text style={styles.newFolderText}>Folder</Text>
          </Pressable>
        </ScrollView>

        {activeFolderObj ? (
          <View style={styles.activeFolderBar}>
            <Text style={styles.activeFolderLabel} numberOfLines={1}>
              {activeFolderObj.name}
            </Text>
            <View style={styles.activeFolderActions}>
              <Pressable
                style={({ pressed }) => [styles.smallActionBtn, pressed && styles.chipPressed]}
                onPress={() =>
                  setPasswordModalConfig({
                    mode: activeFolderObj.lockHash ? 'remove' : 'set',
                    targetLabel: activeFolderObj.name,
                    existingLockHash: activeFolderObj.lockHash || null,
                    onDone: async ({ lockHash }) => {
                      const ok = await updateFolderPassword(activeFolderObj.id, lockHash || null);
                      if (ok) {
                        showSuccess(lockHash ? 'Folder locked.' : 'Folder lock removed.');
                      }
                    },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={activeFolderObj.lockHash ? 'Remove folder password' : 'Set folder password'}
              >
                <Ionicons
                  name={activeFolderObj.lockHash ? 'lock-open-outline' : 'lock-closed-outline'}
                  size={15}
                  color={colors.primary}
                />
                <Text style={styles.smallActionText}>
                  {activeFolderObj.lockHash ? 'Unlock' : 'Lock'}
                </Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.smallActionBtn, pressed && styles.chipPressed]}
                onPress={() =>
                  setPromptConfig({
                    type: 'rename_folder',
                    title: 'Rename Folder',
                    label: 'New folder name',
                    placeholder: activeFolderObj.name,
                    initialValue: activeFolderObj.name,
                    confirmLabel: 'Rename',
                    targetId: activeFolderObj.id,
                  })
                }
                accessibilityRole="button"
                accessibilityLabel="Rename folder"
              >
                <Ionicons name="create-outline" size={15} color={colors.primary} />
                <Text style={styles.smallActionText}>Rename</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.smallActionBtn, pressed && styles.chipPressed]}
                onPress={handleDeleteActiveFolder}
                accessibilityRole="button"
                accessibilityLabel="Delete folder"
              >
                <Ionicons name="trash-outline" size={15} color={colors.danger} />
                <Text style={styles.smallActionDanger}>Delete</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>

      {successMessage ? (
        <View style={styles.successBanner} accessibilityLiveRegion="polite">
          <Ionicons name="checkmark-circle" size={18} color={colors.success} />
          <Text style={styles.successText}>{successMessage}</Text>
        </View>
      ) : null}

      <View style={styles.listArea}>
        {isLoading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <FlatList
            data={visibleDocuments}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={[
              styles.listContent,
              visibleDocuments.length === 0 && styles.emptyListContent,
            ]}
            ListEmptyComponent={
              searchQuery.trim() || selectedFolderFilter !== 'all' ? (
                <View style={styles.emptyFilterBox}>
                  <Ionicons name="folder-open-outline" size={38} color={colors.textMuted} />
                  <Text style={styles.emptyFilterText}>No documents match this view.</Text>
                </View>
              ) : (
                EmptyState
              )
            }
            showsVerticalScrollIndicator={false}
          />
        )}
      </View>

      <View style={[styles.footer, { paddingBottom: bottomPadding }]}>
        <ScanButton
          onPress={() => setIsScanMenuVisible(true)}
          onQrPress={handleOpenQrScanner}
          disabled={anyScanning || anySaving || isBusy || anyModalOpen}
          loading={anyScanning}
        />
      </View>

      <ScanMenuModal
        visible={isScanMenuVisible}
        onSelectDocument={() => {
          setIsScanMenuVisible(false);
          scanFlow.startScan();
        }}
        onSelectIdCard={() => {
          setIsScanMenuVisible(false);
          idCardFlow.startIdCardScan();
        }}
        onSelectPassport={() => {
          setIsScanMenuVisible(false);
          passportFlow.startPassportScan();
        }}
        onSelectGallery={() => {
          setIsScanMenuVisible(false);
          scanFlow.startGalleryImport();
        }}
        onSelectQr={() => {
          setIsScanMenuVisible(false);
          handleOpenQrScanner();
        }}
        onClose={() => setIsScanMenuVisible(false)}
      />

      <PreviewModal
        visible={scanFlow.isPreviewModalVisible}
        pages={scanFlow.pages}
        previewUris={scanFlow.previewUris}
        originalPreviewUris={scanFlow.originalPreviewUris}
        activePageIndex={scanFlow.activePageIndex}
        isPreviewLoading={scanFlow.isPreviewLoading}
        isScanning={scanFlow.isScanning}
        canUndo={scanFlow.canUndo}
        onChangePage={scanFlow.setActivePageIndex}
        onSelectFilter={scanFlow.setPageFilter}
        onApplyFilterToAll={scanFlow.applyFilterToAll}
        onRotatePage={scanFlow.rotatePage}
        onOpenCrop={(idx) => setCropPageIndex(idx)}
        onRetakePage={scanFlow.retakePage}
        onMovePageUp={scanFlow.movePageUp}
        onMovePageDown={scanFlow.movePageDown}
        onDeletePage={scanFlow.deletePage}
        onOpenReorder={() => setArrangeConfig({ mode: 'preview' })}
        onOpenEditTools={() => setEditToolsConfig({ mode: 'preview' })}
        onAddPages={scanFlow.addMorePages}
        onUndo={scanFlow.undoLastEdit}
        onDismissBlur={scanFlow.dismissBlurWarning}
        onOpenQr={handleDocumentQrFound}
        onSavePdf={scanFlow.continueToSave}
        onDiscard={scanFlow.discardScan}
      />

      <ArrangePagesModal
        visible={Boolean(arrangeConfig)}
        title={arrangeConfig?.mode === 'saved' ? 'Edit pages' : 'Arrange pages'}
        pages={
          arrangeConfig?.mode === 'preview'
            ? scanFlow.pages
            : arrangeConfig?.pages || []
        }
        previewUriById={arrangeConfig?.mode === 'preview' ? previewUriById : {}}
        isSaving={isArrangeSaving}
        onDone={handleArrangeDone}
        onCancel={() => {
          if (!isArrangeSaving) {
            setArrangeConfig(null);
          }
        }}
      />

      <CropModal
        visible={cropPageIndex !== null && Boolean(scanFlow.pages[cropPageIndex])}
        imageUri={cropPageIndex !== null ? scanFlow.pages[cropPageIndex]?.originalUri ?? null : null}
        initialCorners={cropPageIndex !== null ? scanFlow.pages[cropPageIndex]?.cropCorners ?? null : null}
        onApply={(corners) => {
          if (cropPageIndex !== null) {
            scanFlow.setPageCrop(cropPageIndex, corners);
          }
          setCropPageIndex(null);
        }}
        onCancel={() => setCropPageIndex(null)}
      />

      <IdCardPreviewModal
        visible={idCardFlow.isPreviewVisible}
        frontUri={idCardFlow.frontUri}
        backUri={idCardFlow.backUri}
        frontPreviewUri={idCardFlow.frontPreviewUri}
        backPreviewUri={idCardFlow.backPreviewUri}
        frontBlur={idCardFlow.frontBlur}
        backBlur={idCardFlow.backBlur}
        isFrontEnhancing={idCardFlow.isFrontEnhancing}
        isBackEnhancing={idCardFlow.isBackEnhancing}
        enhanced={idCardFlow.enhanced}
        isBusy={idCardFlow.isScanning || idCardFlow.isSaving}
        onToggleEnhanced={idCardFlow.setEnhanced}
        onRetakeFront={() => idCardFlow.retakeSide('front')}
        onRetakeBack={() => idCardFlow.retakeSide('back')}
        onDismissBlur={idCardFlow.dismissBlur}
        onSavePdf={idCardFlow.continueToSave}
        onDiscard={idCardFlow.discard}
      />

      <CropModal
        visible={isPassportCropOpen && Boolean(passportFlow.pageUri)}
        imageUri={passportFlow.pageUri}
        initialCorners={passportFlow.cropCorners}
        onApply={(corners) => {
          passportFlow.setCropCorners(corners);
          setIsPassportCropOpen(false);
        }}
        onCancel={() => setIsPassportCropOpen(false)}
      />

      <PassportPreviewModal
        visible={passportFlow.isPreviewVisible}
        previewUri={passportFlow.previewUri}
        originalPreviewUri={passportFlow.originalPreviewUri}
        filter={passportFlow.filter}
        blurInfo={passportFlow.blurInfo}
        rotation={passportFlow.rotation}
        isEnhancing={passportFlow.isEnhancing}
        isBusy={passportFlow.isScanning || passportFlow.isSaving}
        onSelectFilter={passportFlow.setFilter}
        onOpenCrop={() => setIsPassportCropOpen(true)}
        onOpenEditTools={() => setEditToolsConfig({ mode: 'passport' })}
        onRotate={passportFlow.rotate90}
        onRetake={passportFlow.retake}
        onAddPage={passportFlow.addPage}
        onGoToPage={passportFlow.goToPage}
        onDeletePage={passportFlow.deleteCurrentPage}
        pageCount={passportFlow.pageCount}
        activePageIndex={passportFlow.activePageIndex}
        onDismissBlur={passportFlow.dismissBlur}
        onSavePdf={passportFlow.continueToSave}
        onDiscard={passportFlow.discard}
      />

      <SaveModal
        visible={anySaveModalVisible}
        defaultName={activeSaveProps.defaultName}
        pageCount={activeSaveProps.pageCount}
        isSaving={activeSaveProps.isSaving}
        showPageSizeOption={activeSaveProps.showPageSizeOption}
        initialPageSizeMode={pdfPageSize}
        folders={folders}
        selectedFolderId={saveFolderId}
        previewBase64Lengths={activeSaveProps.previewBase64Lengths}
        onOpenFolderPicker={() => setFolderPickerConfig({ mode: 'save' })}
        onSave={activeSaveProps.onSave}
        onDiscard={activeSaveProps.onDiscard}
        secondaryLabel="Back"
      />

      <FolderPickerModal
        visible={Boolean(folderPickerConfig)}
        title={folderPickerConfig?.mode === 'save' ? 'Save in Folder' : 'Move to Folder'}
        folders={folders}
        selectedFolderId={
          folderPickerConfig?.mode === 'save'
            ? saveFolderId
            : folderPickerConfig?.doc?.folderId ?? null
        }
        onSelectFolder={async (folderId) => {
          const cfg = folderPickerConfig;
          setFolderPickerConfig(null);
          if (!cfg) {
            return;
          }
          if (cfg.mode === 'save') {
            setSaveFolderId(folderId);
          } else if (cfg.doc) {
            const ok = await moveSelectedDocument(cfg.doc.id, folderId);
            if (ok) {
              showSuccess('Document moved.');
            }
          }
        }}
        onCreateFolder={() => {
          const assignToSave = folderPickerConfig?.mode === 'save';
          setFolderPickerConfig(null);
          setPromptConfig({
            type: 'create_folder',
            title: 'New Folder',
            label: 'Folder name',
            placeholder: 'e.g. Bills, Office, CNIC',
            initialValue: '',
            confirmLabel: 'Create',
            assignToSave,
          });
        }}
        onClose={() => setFolderPickerConfig(null)}
      />

      <TextPromptModal
        visible={Boolean(promptConfig)}
        title={promptConfig?.title || ''}
        label={promptConfig?.label}
        placeholder={promptConfig?.placeholder}
        initialValue={promptConfig?.initialValue || ''}
        confirmLabel={promptConfig?.confirmLabel || 'Save'}
        maxLength={promptConfig?.type === 'rename_doc' ? 100 : 60}
        onSubmit={handlePromptSubmit}
        onCancel={() => setPromptConfig(null)}
      />

      <DocumentActionsModal
        visible={Boolean(actionMenuDoc)}
        document={actionMenuDoc}
        onOpenOcrExport={(doc) => {
          setActionMenuDoc(null);
          setOcrDoc(doc);
        }}
        onEditTools={(doc) => {
          setActionMenuDoc(null);
          handleOpenSavedEditTools(doc);
        }}
        onShareWithPassword={(doc) => {
          setActionMenuDoc(null);
          setSharePasswordError('');
          setSharePasswordDoc(doc);
        }}
        onManagePassword={(doc) => {
          setActionMenuDoc(null);
          setPasswordModalConfig({
            mode: doc.lockHash ? 'remove' : 'set',
            targetLabel: doc.name,
            existingLockHash: doc.lockHash || null,
            onDone: async ({ lockHash }) => {
              const ok = await updateDocumentPassword(doc.id, lockHash || null);
              if (ok) {
                showSuccess(lockHash ? 'Document password set.' : 'Document password removed.');
              }
            },
          });
        }}
        onRename={(doc) => {
          setActionMenuDoc(null);
          setPromptConfig({
            type: 'rename_doc',
            title: 'Rename Document',
            label: 'New name',
            placeholder: doc.name,
            initialValue: doc.name,
            confirmLabel: 'Rename',
            targetId: doc.id,
          });
        }}
        onMove={(doc) => {
          setActionMenuDoc(null);
          setFolderPickerConfig({ mode: 'move', doc });
        }}
        onDelete={(doc) => {
          setActionMenuDoc(null);
          handleDeletePress(doc);
        }}
        onClose={() => setActionMenuDoc(null)}
      />

      <JpgPickerModal
        visible={Boolean(jpgPickerDoc)}
        document={jpgPickerDoc}
        onSelectPage={handleSelectJpgPage}
        onClose={() => setJpgPickerDoc(null)}
      />

      <QrScannerModal
        visible={isQrScannerVisible && !qrResultState && !qrListState}
        scanEnabled={qrScanEnabled && !qrResultState && !qrListState}
        onCodesDetected={handleQrCodesDetected}
        onClose={() => {
          setIsQrScannerVisible(false);
          setQrScanEnabled(false);
        }}
      />

      <QrListModal
        visible={Boolean(qrListState)}
        codes={qrListState?.codes || []}
        onSelect={(raw) => {
          const fromCamera = Boolean(qrListState?.fromCamera);
          setQrListState(null);
          handleOpenQrResult(raw, fromCamera);
        }}
        onClose={() => {
          const fromCamera = Boolean(qrListState?.fromCamera);
          setQrListState(null);
          if (fromCamera && isQrScannerVisible) {
            setQrScanEnabled(true);
          }
        }}
      />

      <QrResultModal
        visible={Boolean(qrResultState)}
        rawText={qrResultState?.raw || ''}
        showScanAgain={Boolean(qrResultState?.fromCamera) && isQrScannerVisible}
        onScanAgain={() => {
          setQrResultState(null);
          setQrScanEnabled(true);
        }}
        onClose={() => {
          const fromCamera = Boolean(qrResultState?.fromCamera);
          setQrResultState(null);
          if (fromCamera) {
            setIsQrScannerVisible(false);
          }
        }}
      />

      <EditToolsModal
        visible={Boolean(editToolsConfig)}
        pages={
          editToolsConfig?.mode === 'preview'
            ? scanFlow.pages.map((p, idx) => ({
                id: p.id,
                uri: scanFlow.previewUris[idx] || p.originalUri,
                rotation: p.rotation || 0,
              }))
            : editToolsConfig?.mode === 'passport'
              ? [
                  {
                    id: 'passport',
                    uri: passportFlow.previewUri || passportFlow.pageUri,
                    rotation: passportFlow.rotation || 0,
                  },
                ]
              : editToolsConfig?.pages || []
        }
        initialPageIndex={editToolsConfig?.mode === 'preview' ? scanFlow.activePageIndex : 0}
        initialEditsByPage={
          editToolsConfig?.mode === 'preview'
            ? scanFlow.pages.map((p) => p.edits || null)
            : editToolsConfig?.mode === 'passport'
              ? [passportFlow.edits || null]
              : []
        }
        initialWatermark={
          editToolsConfig?.mode === 'preview'
            ? scanFlow.watermark
            : editToolsConfig?.mode === 'passport'
              ? passportFlow.watermark
              : editToolsConfig?.doc?.watermark || null
        }
        docId={
          editToolsConfig?.mode === 'saved'
            ? editToolsConfig.doc?.id || ''
            : editToolsConfig?.mode === 'passport'
              ? 'PASSPORT'
              : 'PREVIEW'
        }
        allowRedactedCopy={editToolsConfig?.mode === 'saved'}
        isSaving={editToolsSaving}
        onSave={handleSaveEditTools}
        onClose={() => {
          if (!editToolsSaving) {
            setEditToolsConfig(null);
          }
        }}
      />

      <OcrTextModal
        visible={Boolean(ocrDoc)}
        document={ocrDoc}
        pageSizeMode={pdfPageSize}
        onSaveOcrMetadata={async ({ docId, ocrText, ocrPages }) => {
          await saveSelectedDocumentOcr(docId, { ocrText, ocrPages });
          setOcrDoc((prev) =>
            prev && prev.id === docId ? { ...prev, ocrText, ocrPages } : prev
          );
        }}
        onSaveSearchablePdf={async (payload) => {
          const updatedDoc = await replaceSelectedDocumentSearchablePdf(payload);
          if (updatedDoc) {
            setOcrDoc(updatedDoc);
            showSuccess('Searchable PDF saved.');
          }
        }}
        onOpenTranslate={(text) => {
          setOcrDoc(null);
          setTranslateState({ text: text || '', source: 'en' });
        }}
        onClose={() => setOcrDoc(null)}
      />

      <TranslateModal
        visible={Boolean(translateState)}
        initialText={translateState?.text || ''}
        initialSource={translateState?.source || 'en'}
        onClose={() => {
          const fromSettings = Boolean(translateState?.fromSettings);
          setTranslateState(null);
          if (fromSettings) setIsSettingsVisible(true);
        }}
      />

      <UrduOcrTestModal
        visible={isUrduTestVisible}
        onClose={() => {
          setIsUrduTestVisible(false);
          setIsSettingsVisible(true);
        }}
      />

      <LockSettingsModal
        visible={isLockSettingsVisible}
        onClose={() => {
          setIsLockSettingsVisible(false);
          setIsSettingsVisible(true);
        }}
      />

      <AccountModal
        visible={isAccountVisible}
        account={account}
        onAccountChange={handleAccountChange}
        onClose={() => {
          setIsAccountVisible(false);
          setIsSettingsVisible(true);
        }}
      />

      <PasswordPromptModal
        visible={Boolean(passwordModalConfig)}
        mode={passwordModalConfig?.mode || 'unlock'}
        targetLabel={passwordModalConfig?.targetLabel || 'item'}
        existingLockHash={passwordModalConfig?.existingLockHash || null}
        onSuccess={(payload) => {
          const cb = passwordModalConfig?.onDone;
          setPasswordModalConfig(null);
          cb?.(payload || {});
        }}
        onCancel={() => setPasswordModalConfig(null)}
      />

      <SharePasswordModal
        visible={Boolean(sharePasswordDoc)}
        documentName={sharePasswordDoc?.name || ''}
        isWorking={isSharePasswordWorking}
        errorMessage={sharePasswordError}
        onConfirm={async (password) => {
          if (!sharePasswordDoc || isSharePasswordWorking) return;
          setIsSharePasswordWorking(true);
          setSharePasswordError('');
          try {
            await shareDocumentWithPassword(sharePasswordDoc, password);
            setSharePasswordDoc(null);
          } catch (err) {
            setSharePasswordError(err?.message || 'Could not encrypt PDF with password.');
          } finally {
            setIsSharePasswordWorking(false);
          }
        }}
        onCancel={() => {
          if (!isSharePasswordWorking) {
            setSharePasswordError('');
            setSharePasswordDoc(null);
          }
        }}
      />

      <SettingsModal
        visible={isSettingsVisible}
        pdfPageSize={pdfPageSize}
        onChangePdfPageSize={handleChangePdfPageSize}
        watermarkUserName={watermarkIdentity.watermarkUserName}
        watermarkOffice={watermarkIdentity.watermarkOffice}
        onChangeWatermarkIdentity={handleChangeWatermarkIdentity}
        historyEnabled={qrHistoryState.historyEnabled}
        historyItems={qrHistoryState.items}
        onToggleHistory={handleToggleQrHistory}
        onClearHistory={handleClearQrHistory}
        onSelectHistoryItem={(raw) => {
          setIsSettingsVisible(false);
          setQrResultState({ raw, fromCamera: false });
        }}
        onOpenTranslate={() => {
          setIsSettingsVisible(false);
          setTranslateState({ text: '', source: 'en', fromSettings: true });
        }}
        onOpenUrduTest={() => {
          setIsSettingsVisible(false);
          setIsUrduTestVisible(true);
        }}
        onOpenAppLock={() => {
          setIsSettingsVisible(false);
          setIsLockSettingsVisible(true);
        }}
        account={account}
        onOpenAccount={() => {
          setIsSettingsVisible(false);
          setIsAccountVisible(true);
        }}
        blockScreenshots={blockScreenshots}
        onToggleBlockScreenshots={handleToggleBlockScreenshots}
        onClose={() => setIsSettingsVisible(false)}
      />

      <LoadingOverlay
        visible={anySaving || isArrangeSaving || editToolsSaving || (isBusy && !anyModalOpen)}
        message={
          anySaving
            ? savingMessage
            : editToolsSaving && editToolsMessage
              ? editToolsMessage
              : isArrangeSaving && arrangeSavingMessage
                ? arrangeSavingMessage
                : 'Please wait...'
        }
      />
    </View>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.sm,
      paddingBottom: SPACING.sm,
      backgroundColor: colors.background,
    },
    title: {
      fontSize: 28,
      fontWeight: '800',
      color: colors.text,
      letterSpacing: -0.4,
    },
    subtitle: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.textMuted,
      marginTop: 1,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    settingsBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sortBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: 36,
      paddingHorizontal: SPACING.md,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
    },
    sortText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primary,
    },
    searchRow: {
      paddingHorizontal: SPACING.lg,
      paddingBottom: SPACING.sm,
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: RADII.md,
      paddingHorizontal: SPACING.md,
      minHeight: 42,
    },
    searchInput: {
      flex: 1,
      fontSize: 14,
      color: colors.text,
      paddingVertical: SPACING.xs,
    },
    foldersWrapper: {
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      paddingBottom: SPACING.sm,
    },
    foldersContent: {
      paddingHorizontal: SPACING.lg,
      gap: SPACING.xs + 2,
      alignItems: 'center',
    },
    folderChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 34,
      paddingHorizontal: SPACING.md,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      maxWidth: 150,
    },
    folderChipSelected: {
      backgroundColor: colors.primaryBg,
      borderColor: colors.primaryBg,
    },
    folderChipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    folderChipTextSelected: {
      color: colors.onPrimary,
    },
    newFolderChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      minHeight: 34,
      paddingHorizontal: SPACING.md,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    newFolderText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primary,
    },
    chipPressed: {
      backgroundColor: colors.primarySoft,
    },
    activeFolderBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.sm,
      gap: SPACING.sm,
    },
    activeFolderLabel: {
      flex: 1,
      fontSize: 13,
      fontWeight: '700',
      color: colors.text,
    },
    activeFolderActions: {
      flexDirection: 'row',
      gap: SPACING.sm,
    },
    smallActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: 32,
      paddingHorizontal: SPACING.sm + 2,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
    },
    smallActionText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.primary,
    },
    smallActionDanger: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.danger,
    },
    successBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.successSoft,
      marginHorizontal: SPACING.lg,
      marginTop: SPACING.sm,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      borderRadius: RADII.md,
      gap: SPACING.sm,
    },
    successText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.success,
    },
    listArea: {
      flex: 1,
    },
    loadingState: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    listContent: {
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.md,
      paddingBottom: SPACING.md,
    },
    emptyListContent: {
      flexGrow: 1,
    },
    emptyFilterBox: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
      padding: SPACING.xl,
    },
    emptyFilterText: {
      fontSize: 15,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    footer: {
      paddingHorizontal: SPACING.lg,
      backgroundColor: colors.background,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
  });
