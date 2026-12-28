// EditToolsModal.jsx - Unified offline Phase 2 PDF Tools editor:
// Pen, Highlighter, Arrow, Text (English & Urdu/RTL), Signature image, Watermark, and permanent Mask/Redaction.
// Supports Zoom & Pan, Undo/Redo, move/resize/rotate/delete, and multi-page navigation.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { SignaturePadModal } from './SignaturePadModal';
import { TextPromptModal } from './TextPromptModal';
import { WatermarkModal } from './WatermarkModal';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import {
  ANNOTATION_COLORS,
  buildTraceableWatermarkText,
  buildWatermarkPlacements,
  clonePageEdits,
  createArrow,
  createEmptyPageEdits,
  createMaskRect,
  createSignaturePlacement,
  createStroke,
  createTextItem,
  formatWatermarkTimestamp,
  hasRedactions,
  isRtlText,
  normalizePageEdits,
} from '../services/editLayerService';
import { loadSignatureBase64Map, loadSignatures } from '../services/signatureService';

const TOOLS = [
  { id: 'select', label: 'Move', icon: 'move-outline' },
  { id: 'pen', label: 'Pen', icon: 'pencil-outline' },
  { id: 'highlighter', label: 'Highlight', icon: 'color-wand-outline' },
  { id: 'arrow', label: 'Arrow', icon: 'arrow-up-outline' },
  { id: 'text', label: 'Text', icon: 'text-outline' },
  { id: 'signature', label: 'Signature', icon: 'create-outline' },
  { id: 'watermark', label: 'Watermark', icon: 'water-outline' },
  { id: 'mask', label: 'Redact', icon: 'eye-off-outline' },
];

const PEN_WIDTHS = [
  { id: 0.004, label: 'Thin' },
  { id: 0.008, label: 'Med' },
  { id: 0.015, label: 'Thick' },
];

const HL_WIDTHS = [
  { id: 0.022, label: 'Thin' },
  { id: 0.036, label: 'Med' },
  { id: 0.055, label: 'Thick' },
];

const TEXT_SIZES = [
  { id: 0.024, label: 'S' },
  { id: 0.034, label: 'M' },
  { id: 0.05, label: 'L' },
];

const ZOOM_LEVELS = [1, 2, 3];

function renderLineSegment(key, x1, y1, x2, y2, width, color, opacity = 1) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return null;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return (
    <View
      key={key}
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: (x1 + x2) / 2 - len / 2,
        top: (y1 + y2) / 2 - width / 2,
        width: len + width * 0.4,
        height: width,
        borderRadius: width / 2,
        backgroundColor: color,
        opacity,
        transform: [{ rotate: `${angle}deg` }],
      }}
    />
  );
}

function renderArrowOverlay(arrow, w, h, keyPrefix) {
  const refSide = Math.min(w, h);
  const strokeW = Math.max(2, (arrow.thickness || 0.005) * refSide);
  const x1 = arrow.x1 * w;
  const y1 = arrow.y1 * h;
  const x2 = arrow.x2 * w;
  const y2 = arrow.y2 * h;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const headLen = Math.max(12, strokeW * 4);
  const spread = Math.PI / 6;
  const lx = x2 - headLen * Math.cos(angle - spread);
  const ly = y2 - headLen * Math.sin(angle - spread);
  const rx = x2 - headLen * Math.cos(angle + spread);
  const ry = y2 - headLen * Math.sin(angle + spread);

  return (
    <View key={keyPrefix} pointerEvents="none" style={StyleSheet.absoluteFill}>
      {renderLineSegment(`${keyPrefix}-shaft`, x1, y1, x2, y2, strokeW, arrow.color || '#DC2626')}
      {renderLineSegment(`${keyPrefix}-hl`, x2, y2, lx, ly, strokeW, arrow.color || '#DC2626')}
      {renderLineSegment(`${keyPrefix}-hr`, x2, y2, rx, ry, strokeW, arrow.color || '#DC2626')}
    </View>
  );
}

export function EditToolsModal({
  visible,
  pages = [], // [{ id, uri, rotation? }]
  initialPageIndex = 0,
  initialEditsByPage = [],
  initialWatermark = null,
  docId = '',
  allowRedactedCopy = false,
  isSaving = false,
  onSave, // ({ editsByPage, watermark, mode: 'apply' | 'redacted_copy', didRedact })
  onClose,
}) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const insets = useSafeAreaInsets();
  const topPadding = Math.max(insets.top, SPACING.sm);
  const bottomPadding = Math.max(insets.bottom, SPACING.sm);

  const [pageIndex, setPageIndex] = useState(0);
  const [editsByPage, setEditsByPage] = useState([]);
  const [watermark, setWatermark] = useState(null);
  const [tool, setTool] = useState('pen');
  const [color, setColor] = useState('#1D4ED8');
  const [penWidth, setPenWidth] = useState(0.008);
  const [hlWidth, setHlWidth] = useState(0.036);
  const [textSize, setTextSize] = useState(0.034);
  const [zoom, setZoom] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [panMode, setPanMode] = useState(false);

  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [selectedItem, setSelectedItem] = useState(null); // { kind: 'signature' | 'text' | 'mask', id }
  const [activeDraft, setActiveDraft] = useState(null); // stroke/arrow/mask being dragged
  const [sigMap, setSigMap] = useState({});
  const [imgAspect, setImgAspect] = useState(0.75);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });

  const [sigModalVisible, setSigModalVisible] = useState(false);
  const [wmModalVisible, setWmModalVisible] = useState(false);
  const [textPromptVisible, setTextPromptVisible] = useState(false);

  const pageBoxRef = useRef({ width: 1, height: 1 });
  const stateRef = useRef({});
  const dragStartRef = useRef(null);
  const draftPtsRef = useRef([]);

  const currentPage = pages[pageIndex] || pages[0] || null;
  const currentEdits = normalizePageEdits(editsByPage[pageIndex]);

  useEffect(() => {
    if (!visible) return;
    const init = pages.map((_, idx) => clonePageEdits(initialEditsByPage?.[idx] || createEmptyPageEdits()));
    setEditsByPage(init);
    setWatermark(initialWatermark ? { ...initialWatermark } : null);
    setPageIndex(Math.max(0, Math.min(pages.length - 1, initialPageIndex)));
    setUndoStack([]);
    setRedoStack([]);
    setSelectedItem(null);
    setActiveDraft(null);
    setZoom(1);
    setPanOffset({ x: 0, y: 0 });
    setPanMode(false);
    setTool('pen');
    setColor('#1D4ED8');
    (async () => {
      try {
        const list = await loadSignatures();
        const map = await loadSignatureBase64Map(list);
        setSigMap(map);
      } catch {
        // Ignore signature preload error.
      }
    })();
  }, [visible]);

  useEffect(() => {
    if (!visible || !currentPage?.uri) return;
    Image.getSize(
      currentPage.uri,
      (w, h) => {
        if (w > 0 && h > 0) {
          const rot = ((currentPage.rotation || 0) % 360 + 360) % 360;
          const swapped = rot === 90 || rot === 270;
          setImgAspect(swapped ? h / w : w / h);
        }
      },
      () => setImgAspect(0.75)
    );
  }, [visible, currentPage?.uri, currentPage?.rotation]);

  const pushHistory = useCallback((snapshot) => {
    setUndoStack((prev) => [...prev.slice(-29), snapshot.map((e) => clonePageEdits(e))]);
    setRedoStack([]);
  }, []);

  const updateCurrentEdits = useCallback(
    (updater, recordUndo = true) => {
      setEditsByPage((prev) => {
        if (recordUndo) {
          pushHistory(prev);
        }
        const next = [...prev];
        const curr = clonePageEdits(next[pageIndex] || createEmptyPageEdits());
        next[pageIndex] = updater(curr);
        return next;
      });
    },
    [pageIndex, pushHistory]
  );

  // Keep fresh refs for PanResponder without recreating it on every drag pixel.
  stateRef.current = {
    tool,
    color,
    penWidth,
    hlWidth,
    panMode,
    zoom,
    panOffset,
    selectedItem,
    currentEdits,
    editsByPage,
    pageIndex,
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => {
          const s = stateRef.current;
          if (s.panMode) return true;
          return ['pen', 'highlighter', 'arrow', 'mask', 'select'].includes(s.tool);
        },
        onMoveShouldSetPanResponder: () => {
          const s = stateRef.current;
          if (s.panMode) return true;
          return ['pen', 'highlighter', 'arrow', 'mask', 'select'].includes(s.tool);
        },
        onPanResponderGrant: (evt) => {
          const s = stateRef.current;
          const { locationX, locationY } = evt.nativeEvent;
          if (s.panMode) {
            dragStartRef.current = {
              mode: 'pan',
              x: locationX,
              y: locationY,
              baseX: s.panOffset.x,
              baseY: s.panOffset.y,
            };
            return;
          }
          const w = Math.max(1, pageBoxRef.current.width);
          const h = Math.max(1, pageBoxRef.current.height);
          const nx = Math.max(0, Math.min(1, locationX / w));
          const ny = Math.max(0, Math.min(1, locationY / h));

          if (s.tool === 'select' && s.selectedItem) {
            dragStartRef.current = {
              mode: 'move',
              nx,
              ny,
              item: s.selectedItem,
              snapshot: s.editsByPage.map((e) => clonePageEdits(e)),
              baseEdits: clonePageEdits(s.currentEdits),
            };
            return;
          }
          if (s.tool === 'pen' || s.tool === 'highlighter') {
            draftPtsRef.current = [{ x: nx, y: ny }];
            setActiveDraft({
              kind: s.tool,
              color: s.tool === 'highlighter' && s.color === '#0F172A' ? '#FACC15' : s.color,
              thickness: s.tool === 'highlighter' ? s.hlWidth : s.penWidth,
              points: [{ x: nx, y: ny }],
            });
            return;
          }
          if (s.tool === 'arrow') {
            dragStartRef.current = { mode: 'arrow', x1: nx, y1: ny };
            setActiveDraft({
              kind: 'arrow',
              x1: nx,
              y1: ny,
              x2: nx,
              y2: ny,
              color: s.color,
              thickness: s.penWidth,
            });
            return;
          }
          if (s.tool === 'mask') {
            dragStartRef.current = { mode: 'mask', x1: nx, y1: ny };
            setActiveDraft({ kind: 'mask', x: nx, y: ny, width: 0.01, height: 0.01 });
          }
        },
        onPanResponderMove: (evt, gestureState) => {
          const s = stateRef.current;
          const ds = dragStartRef.current;
          if (ds?.mode === 'pan') {
            setPanOffset({
              x: ds.baseX + gestureState.dx,
              y: ds.baseY + gestureState.dy,
            });
            return;
          }
          const w = Math.max(1, pageBoxRef.current.width);
          const h = Math.max(1, pageBoxRef.current.height);
          const nx = Math.max(0, Math.min(1, evt.nativeEvent.locationX / w));
          const ny = Math.max(0, Math.min(1, evt.nativeEvent.locationY / h));

          if (ds?.mode === 'move' && ds.item) {
            const z = Math.max(1, s.zoom || 1);
            const dx = gestureState.dx / (w * z);
            const dy = gestureState.dy / (h * z);
            const listKey =
              ds.item.kind === 'signature'
                ? 'signatures'
                : ds.item.kind === 'text'
                  ? 'texts'
                  : 'masks';
            setEditsByPage((prev) => {
              const next = [...prev];
              const copy = clonePageEdits(ds.baseEdits);
              copy[listKey] = copy[listKey].map((it) => {
                if (it.id !== ds.item.id) return it;
                return {
                  ...it,
                  x: Math.max(0, Math.min(1 - (it.width || 0.05), it.x + dx)),
                  y: Math.max(0, Math.min(1 - (it.height || 0.04), it.y + dy)),
                };
              });
              next[s.pageIndex] = copy;
              return next;
            });
            return;
          }
          if (s.tool === 'pen' || s.tool === 'highlighter') {
            const pts = draftPtsRef.current;
            const last = pts[pts.length - 1];
            if (last && Math.hypot(nx - last.x, ny - last.y) < 0.005) return;
            const updated = [...pts, { x: nx, y: ny }];
            draftPtsRef.current = updated;
            setActiveDraft({
              kind: s.tool,
              color: s.tool === 'highlighter' && s.color === '#0F172A' ? '#FACC15' : s.color,
              thickness: s.tool === 'highlighter' ? s.hlWidth : s.penWidth,
              points: updated,
            });
            return;
          }
          if (ds?.mode === 'arrow') {
            setActiveDraft({
              kind: 'arrow',
              x1: ds.x1,
              y1: ds.y1,
              x2: nx,
              y2: ny,
              color: s.color,
              thickness: s.penWidth,
            });
            return;
          }
          if (ds?.mode === 'mask') {
            setActiveDraft({
              kind: 'mask',
              x: Math.min(ds.x1, nx),
              y: Math.min(ds.y1, ny),
              width: Math.abs(nx - ds.x1),
              height: Math.abs(ny - ds.y1),
            });
          }
        },
        onPanResponderRelease: (evt) => {
          const s = stateRef.current;
          const ds = dragStartRef.current;
          dragStartRef.current = null;
          if (ds?.mode === 'pan') return;
          if (ds?.mode === 'move') {
            if (ds.snapshot) {
              setUndoStack((prev) => [...prev.slice(-29), ds.snapshot]);
              setRedoStack([]);
            }
            return;
          }
          const w = Math.max(1, pageBoxRef.current.width);
          const h = Math.max(1, pageBoxRef.current.height);
          const nx = Math.max(0, Math.min(1, evt.nativeEvent.locationX / w));
          const ny = Math.max(0, Math.min(1, evt.nativeEvent.locationY / h));

          if (s.tool === 'pen' || s.tool === 'highlighter') {
            const pts = draftPtsRef.current;
            draftPtsRef.current = [];
            setActiveDraft(null);
            if (pts.length >= 1) {
              const stroke = createStroke({
                kind: s.tool,
                points: pts,
                color: s.tool === 'highlighter' && s.color === '#0F172A' ? '#FACC15' : s.color,
                thickness: s.tool === 'highlighter' ? s.hlWidth : s.penWidth,
              });
              updateCurrentEdits((e) => ({ ...e, strokes: [...e.strokes, stroke] }));
            }
            return;
          }
          if (ds?.mode === 'arrow') {
            setActiveDraft(null);
            if (Math.hypot(nx - ds.x1, ny - ds.y1) > 0.025) {
              const arrow = createArrow({
                x1: ds.x1,
                y1: ds.y1,
                x2: nx,
                y2: ny,
                color: s.color,
                thickness: s.penWidth,
              });
              updateCurrentEdits((e) => ({ ...e, arrows: [...e.arrows, arrow] }));
            }
            return;
          }
          if (ds?.mode === 'mask') {
            setActiveDraft(null);
            const mw = Math.abs(nx - ds.x1);
            const mh = Math.abs(ny - ds.y1);
            if (mw > 0.015 && mh > 0.015) {
              const mask = createMaskRect({
                x: Math.min(ds.x1, nx),
                y: Math.min(ds.y1, ny),
                width: mw,
                height: mh,
              });
              updateCurrentEdits((e) => ({ ...e, masks: [...e.masks, mask] }));
            }
          }
        },
        onPanResponderTerminate: () => {
          dragStartRef.current = null;
          draftPtsRef.current = [];
          setActiveDraft(null);
        },
      }),
    [updateCurrentEdits]
  );

  const handleUndo = () => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-29), editsByPage.map((e) => clonePageEdits(e))]);
      setEditsByPage(previous);
      setSelectedItem(null);
      return prev.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const nextState = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-29), editsByPage.map((e) => clonePageEdits(e))]);
      setEditsByPage(nextState);
      setSelectedItem(null);
      return prev.slice(0, -1);
    });
  };

  const handleSelectTool = (toolId) => {
    setPanMode(false);
    if (toolId === 'signature') {
      setSigModalVisible(true);
      return;
    }
    if (toolId === 'watermark') {
      setWmModalVisible(true);
      return;
    }
    if (toolId === 'text') {
      setTextPromptVisible(true);
      return;
    }
    setTool(toolId);
    if (toolId === 'highlighter' && color === '#0F172A') {
      setColor('#FACC15');
    }
  };

  const handleAddText = (rawText) => {
    setTextPromptVisible(false);
    const clean = String(rawText || '').trim();
    if (!clean) return;
    const item = createTextItem({
      text: clean,
      x: 0.12,
      y: 0.18,
      width: 0.65,
      fontSize: textSize,
      color,
    });
    updateCurrentEdits((e) => ({ ...e, texts: [...e.texts, item] }));
    setSelectedItem({ kind: 'text', id: item.id });
    setTool('select');
  };

  const handlePlaceSignature = ({ signature, pngBase64, color: sigColor }) => {
    setSigModalVisible(false);
    setSigMap((prev) => ({ ...prev, [signature.id]: pngBase64 }));
    const ratio = signature.aspectRatio || 2.5;
    const width = 0.3;
    const height = Math.max(0.06, Math.min(0.28, (width * imgAspect) / ratio));
    const placed = createSignaturePlacement({
      signatureId: signature.id,
      x: 0.55,
      y: 0.72,
      width,
      height,
      rotation: 0,
      color: sigColor,
    });
    updateCurrentEdits((e) => ({ ...e, signatures: [...e.signatures, placed] }));
    setSelectedItem({ kind: 'signature', id: placed.id });
    setTool('select');
  };

  const handleResizeSelected = (factor) => {
    if (!selectedItem) return;
    const key =
      selectedItem.kind === 'signature'
        ? 'signatures'
        : selectedItem.kind === 'text'
          ? 'texts'
          : 'masks';
    updateCurrentEdits((e) => ({
      ...e,
      [key]: e[key].map((it) => {
        if (it.id !== selectedItem.id) return it;
        if (selectedItem.kind === 'text') {
          return { ...it, fontSize: Math.max(0.016, Math.min(0.11, it.fontSize * factor)) };
        }
        return {
          ...it,
          width: Math.max(0.06, Math.min(0.95, it.width * factor)),
          height: Math.max(0.03, Math.min(0.75, it.height * factor)),
        };
      }),
    }));
  };

  const handleRotateSelected = () => {
    if (selectedItem?.kind !== 'signature') return;
    updateCurrentEdits((e) => ({
      ...e,
      signatures: e.signatures.map((it) =>
        it.id === selectedItem.id ? { ...it, rotation: ((it.rotation || 0) + 90) % 360 } : it
      ),
    }));
  };

  const handleDeleteSelected = () => {
    if (!selectedItem) return;
    const key =
      selectedItem.kind === 'signature'
        ? 'signatures'
        : selectedItem.kind === 'text'
          ? 'texts'
          : 'masks';
    updateCurrentEdits((e) => ({
      ...e,
      [key]: e[key].filter((it) => it.id !== selectedItem.id),
    }));
    setSelectedItem(null);
  };

  const handleCycleZoom = () => {
    const idx = ZOOM_LEVELS.indexOf(zoom);
    const next = ZOOM_LEVELS[(idx + 1) % ZOOM_LEVELS.length];
    setZoom(next);
    if (next === 1) {
      setPanOffset({ x: 0, y: 0 });
      setPanMode(false);
    }
  };

  const anyRedactionPresent = editsByPage.some((e) => hasRedactions(e));

  const handleSavePress = () => {
    if (!anyRedactionPresent) {
      onSave?.({
        editsByPage,
        watermark,
        signatureImageById: sigMap,
        mode: 'apply',
        didRedact: false,
      });
      return;
    }

    const buttons = [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Apply permanently',
        style: 'destructive',
        onPress: () =>
          onSave?.({
            editsByPage,
            watermark,
            signatureImageById: sigMap,
            mode: 'apply',
            didRedact: true,
          }),
      },
    ];
    if (allowRedactedCopy) {
      buttons.splice(1, 0, {
        text: 'Save as redacted copy',
        onPress: () =>
          Alert.alert(
            'Original still exists',
            'A new redacted document will be saved. The original unredacted document will remain on your phone.',
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Save copy',
                onPress: () =>
                  onSave?.({
                    editsByPage,
                    watermark,
                    signatureImageById: sigMap,
                    mode: 'redacted_copy',
                    didRedact: true,
                  }),
              },
            ]
          ),
      });
    }

    Alert.alert(
      'This permanently removes the content.',
      'Masked areas will be burned into the page pixels with no undo after saving. Check the result carefully before sharing.',
      buttons
    );
  };

  // Compute fitted page rectangle inside the stage container.
  const boxW = stageSize.width > 0 ? stageSize.width - 24 : 320;
  const boxH = stageSize.height > 0 ? stageSize.height - 24 : 420;
  let fittedW = boxW;
  let fittedH = fittedW / imgAspect;
  if (fittedH > boxH) {
    fittedH = boxH;
    fittedW = fittedH * imgAspect;
  }
  fittedW = Math.max(100, Math.round(fittedW));
  fittedH = Math.max(100, Math.round(fittedH));
  pageBoxRef.current = { width: fittedW, height: fittedH };

  const activeWmForPage =
    watermark?.enabled && (watermark.scope !== 'page' || watermark.targetPageIndex === pageIndex)
      ? watermark
      : null;

  const wmPlacements = activeWmForPage
    ? buildWatermarkPlacements(activeWmForPage, fittedW, fittedH)
    : [];
  const wmDisplayText = activeWmForPage
    ? activeWmForPage.mode === 'traceable'
      ? buildTraceableWatermarkText({
          userName: activeWmForPage.userName,
          office: activeWmForPage.office,
          docId,
          timestamp: formatWatermarkTimestamp(),
        })
      : activeWmForPage.text
    : '';

  const refSide = Math.min(fittedW, fittedH);
  const strokesToRender =
    activeDraft?.kind === 'pen' || activeDraft?.kind === 'highlighter'
      ? [...currentEdits.strokes, activeDraft]
      : currentEdits.strokes;
  const arrowsToRender =
    activeDraft?.kind === 'arrow'
      ? [...currentEdits.arrows, activeDraft]
      : currentEdits.arrows;
  const masksToRender =
    activeDraft?.kind === 'mask'
      ? [...currentEdits.masks, activeDraft]
      : currentEdits.masks;

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.root}>
        <View style={[styles.screen, { paddingTop: topPadding }]}>
          <View style={styles.header}>
            <Pressable style={styles.headerBtn} onPress={onClose} disabled={isSaving}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>

            <View style={styles.pageNav}>
              {pages.length > 1 ? (
                <Pressable
                  style={styles.navIcon}
                  disabled={pageIndex === 0}
                  onPress={() => {
                    setSelectedItem(null);
                    setPageIndex((i) => Math.max(0, i - 1));
                  }}
                >
                  <Ionicons
                    name="chevron-back"
                    size={18}
                    color={pageIndex === 0 ? colors.textMuted : colors.text}
                  />
                </Pressable>
              ) : null}
              <Text style={styles.title}>
                {pages.length > 1 ? `Page ${pageIndex + 1}/${pages.length}` : 'Edit tools'}
              </Text>
              {pages.length > 1 ? (
                <Pressable
                  style={styles.navIcon}
                  disabled={pageIndex >= pages.length - 1}
                  onPress={() => {
                    setSelectedItem(null);
                    setPageIndex((i) => Math.min(pages.length - 1, i + 1));
                  }}
                >
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={pageIndex >= pages.length - 1 ? colors.textMuted : colors.text}
                  />
                </Pressable>
              ) : null}
            </View>

            <Pressable style={styles.doneBtn} onPress={handleSavePress} disabled={isSaving}>
              <Text style={styles.doneText}>Save</Text>
            </Pressable>
          </View>

          <View style={styles.subBar}>
            <Pressable
              style={[styles.subChip, undoStack.length === 0 && styles.disabled]}
              onPress={handleUndo}
              disabled={undoStack.length === 0}
            >
              <Ionicons name="arrow-undo-outline" size={16} color={colors.text} />
            </Pressable>
            <Pressable
              style={[styles.subChip, redoStack.length === 0 && styles.disabled]}
              onPress={handleRedo}
              disabled={redoStack.length === 0}
            >
              <Ionicons name="arrow-redo-outline" size={16} color={colors.text} />
            </Pressable>
            <Pressable style={styles.subChip} onPress={handleCycleZoom}>
              <Ionicons name="search-outline" size={15} color={colors.primary} />
              <Text style={styles.subChipText}>{zoom}×</Text>
            </Pressable>
            {zoom > 1 ? (
              <Pressable
                style={[styles.subChip, panMode && styles.subChipActive]}
                onPress={() => setPanMode((p) => !p)}
              >
                <Ionicons
                  name="hand-left-outline"
                  size={15}
                  color={panMode ? colors.onPrimary : colors.text}
                />
                <Text style={[styles.subChipText, panMode && styles.subChipTextActive]}>Pan</Text>
              </Pressable>
            ) : null}
            {anyRedactionPresent ? (
              <View style={styles.redactPill}>
                <Text style={styles.redactPillText}>Redaction pending</Text>
              </View>
            ) : null}
          </View>

          <View
            style={styles.stage}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              if (width > 0 && height > 0) setStageSize({ width, height });
            }}
          >
            {currentPage ? (
              <View
                style={[
                  styles.pageSurface,
                  {
                    width: fittedW,
                    height: fittedH,
                    transform: [
                      { translateX: panOffset.x },
                      { translateY: panOffset.y },
                      { scale: zoom },
                    ],
                  },
                ]}
                {...panResponder.panHandlers}
              >
                <Image
                  source={{ uri: currentPage.uri }}
                  style={[
                    styles.baseImage,
                    (currentPage.rotation || 0) !== 0 && {
                      transform: [{ rotate: `${currentPage.rotation}deg` }],
                    },
                  ]}
                  resizeMode="contain"
                />

                {/* Strokes (Pen & transparent Highlighter) */}
                {strokesToRender.map((stroke, sIdx) => {
                  const pts = stroke.points || [];
                  const sw = Math.max(2, (stroke.thickness || 0.005) * refSide);
                  const op = stroke.kind === 'highlighter' ? 0.34 : 1;
                  if (pts.length === 1) {
                    return (
                      <View
                        key={stroke.id || `st-${sIdx}`}
                        pointerEvents="none"
                        style={{
                          position: 'absolute',
                          left: pts[0].x * fittedW - sw / 2,
                          top: pts[0].y * fittedH - sw / 2,
                          width: sw,
                          height: sw,
                          borderRadius: sw / 2,
                          backgroundColor: stroke.color || '#1D4ED8',
                          opacity: op,
                        }}
                      />
                    );
                  }
                  const isHighlighter = stroke.kind === 'highlighter';
                  return (
                    <View
                      key={stroke.id || `st-${sIdx}`}
                      pointerEvents="none"
                      collapsable={false}
                      needsOffscreenAlphaCompositing={isHighlighter}
                      style={[
                        StyleSheet.absoluteFill,
                        isHighlighter ? { opacity: 0.34 } : null,
                      ]}
                    >
                      {pts.slice(1).map((p, i) =>
                        renderLineSegment(
                          `s-${sIdx}-${i}`,
                          pts[i].x * fittedW,
                          pts[i].y * fittedH,
                          p.x * fittedW,
                          p.y * fittedH,
                          sw,
                          stroke.color || '#1D4ED8',
                          1
                        )
                      )}
                    </View>
                  );
                })}

                {/* Arrows */}
                {arrowsToRender.map((a, idx) => renderArrowOverlay(a, fittedW, fittedH, a.id || `arr-${idx}`))}

                {/* Watermark preview */}
                {wmPlacements.map((pos, idx) => {
                  const refScale = Math.max(fittedW, fittedH) / 1000;
                  const fz = Math.max(10, (activeWmForPage.size || 42) * refScale);
                  return (
                    <View
                      key={`wm-${idx}`}
                      pointerEvents="none"
                      style={{
                        position: 'absolute',
                        left: pos.x - fittedW * 0.4,
                        top: pos.y - fz,
                        width: fittedW * 0.8,
                        alignItems: 'center',
                        transform: [{ rotate: `${activeWmForPage.angle ?? -35}deg` }],
                      }}
                    >
                      <Text
                        style={{
                          color: activeWmForPage.color || '#64748B',
                          opacity: activeWmForPage.opacity ?? 0.25,
                          fontSize: fz,
                          fontWeight: '700',
                          textAlign: 'center',
                        }}
                      >
                        {wmDisplayText}
                      </Text>
                    </View>
                  );
                })}

                {/* Signature images */}
                {currentEdits.signatures.map((sig) => {
                  const b64 = sigMap[sig.signatureId];
                  const isSel = selectedItem?.kind === 'signature' && selectedItem.id === sig.id;
                  return (
                    <Pressable
                      key={sig.id}
                      pointerEvents={tool === 'select' && isSel ? 'none' : 'auto'}
                      onPress={() => {
                        setSelectedItem({ kind: 'signature', id: sig.id });
                        setTool('select');
                      }}
                      style={[
                        {
                          position: 'absolute',
                          left: sig.x * fittedW,
                          top: sig.y * fittedH,
                          width: sig.width * fittedW,
                          height: sig.height * fittedH,
                          transform: [{ rotate: `${sig.rotation || 0}deg` }],
                        },
                        isSel && styles.selectedBox,
                      ]}
                    >
                      {b64 ? (
                        <Image
                          source={{ uri: `data:image/png;base64,${b64}` }}
                          style={styles.fill}
                          tintColor={sig.color || '#0F172A'}
                          resizeMode="contain"
                        />
                      ) : null}
                    </Pressable>
                  );
                })}

                {/* Text boxes (native RTL/Urdu shaping) */}
                {currentEdits.texts.map((t) => {
                  const isSel = selectedItem?.kind === 'text' && selectedItem.id === t.id;
                  const rtl = t.rtl || isRtlText(t.text);
                  return (
                    <Pressable
                      key={t.id}
                      pointerEvents={tool === 'select' && isSel ? 'none' : 'auto'}
                      onPress={() => {
                        setSelectedItem({ kind: 'text', id: t.id });
                        setTool('select');
                      }}
                      style={[
                        {
                          position: 'absolute',
                          left: t.x * fittedW,
                          top: t.y * fittedH,
                          maxWidth: (t.width || 0.55) * fittedW,
                          padding: 2,
                        },
                        isSel && styles.selectedBox,
                      ]}
                    >
                      <Text
                        style={{
                          color: t.color || '#0F172A',
                          fontSize: Math.max(10, (t.fontSize || 0.034) * refSide),
                          fontWeight: '600',
                          textAlign: rtl ? 'right' : 'left',
                          writingDirection: rtl ? 'rtl' : 'ltr',
                        }}
                      >
                        {t.text}
                      </Text>
                    </Pressable>
                  );
                })}

                {/* Redaction masks */}
                {masksToRender.map((m, idx) => {
                  const isSel = m.id && selectedItem?.kind === 'mask' && selectedItem.id === m.id;
                  return (
                    <Pressable
                      key={m.id || `mask-${idx}`}
                      onPress={() => {
                        if (m.id) {
                          setSelectedItem({ kind: 'mask', id: m.id });
                          setTool('select');
                        }
                      }}
                      style={[
                        {
                          position: 'absolute',
                          left: m.x * fittedW,
                          top: m.y * fittedH,
                          width: Math.max(4, m.width * fittedW),
                          height: Math.max(4, m.height * fittedH),
                          backgroundColor: '#000000',
                        },
                        isSel && styles.selectedBox,
                      ]}
                    />
                  );
                })}
              </View>
            ) : null}
          </View>

          <View style={[styles.footer, { paddingBottom: bottomPadding }]}>
            {selectedItem ? (
              <View style={styles.selectedBar}>
                <Pressable style={styles.selBtn} onPress={() => handleResizeSelected(0.85)}>
                  <Ionicons name="remove-outline" size={16} color={colors.primary} />
                  <Text style={styles.selText}>Smaller</Text>
                </Pressable>
                <Pressable style={styles.selBtn} onPress={() => handleResizeSelected(1.18)}>
                  <Ionicons name="add-outline" size={16} color={colors.primary} />
                  <Text style={styles.selText}>Larger</Text>
                </Pressable>
                {selectedItem.kind === 'signature' ? (
                  <Pressable style={styles.selBtn} onPress={handleRotateSelected}>
                    <Ionicons name="refresh-outline" size={16} color={colors.primary} />
                    <Text style={styles.selText}>Rotate</Text>
                  </Pressable>
                ) : null}
                <Pressable style={styles.selBtn} onPress={handleDeleteSelected}>
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                  <Text style={[styles.selText, { color: colors.danger }]}>Delete</Text>
                </Pressable>
              </View>
            ) : ['pen', 'highlighter', 'arrow', 'text'].includes(tool) ? (
              <View style={styles.optionsRow}>
                <View style={styles.colorDots}>
                  {ANNOTATION_COLORS.map((c) => (
                    <Pressable
                      key={c.id}
                      onPress={() => setColor(c.hex)}
                      style={[
                        styles.colorDotWrap,
                        color === c.hex && { borderColor: colors.primary },
                      ]}
                    >
                      <View style={[styles.colorDot, { backgroundColor: c.hex }]} />
                    </Pressable>
                  ))}
                </View>

                <View style={styles.widthGroup}>
                  {(tool === 'highlighter' ? HL_WIDTHS : tool === 'text' ? TEXT_SIZES : PEN_WIDTHS).map((opt) => {
                    const active =
                      tool === 'highlighter'
                        ? hlWidth === opt.id
                        : tool === 'text'
                          ? textSize === opt.id
                          : penWidth === opt.id;
                    return (
                      <Pressable
                        key={opt.label}
                        style={[styles.sizeChip, active && styles.sizeChipActive]}
                        onPress={() => {
                          if (tool === 'highlighter') setHlWidth(opt.id);
                          else if (tool === 'text') setTextSize(opt.id);
                          else setPenWidth(opt.id);
                        }}
                      >
                        <Text style={[styles.sizeText, active && styles.sizeTextActive]}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.toolsRow}
            >
              {TOOLS.map((t) => {
                const active = !panMode && tool === t.id;
                return (
                  <Pressable
                    key={t.id}
                    style={[styles.toolBtn, active && styles.toolBtnActive]}
                    onPress={() => handleSelectTool(t.id)}
                  >
                    <Ionicons
                      name={t.icon}
                      size={18}
                      color={active ? colors.onPrimary : t.id === 'mask' ? colors.danger : colors.text}
                    />
                    <Text
                      style={[
                        styles.toolLabel,
                        active && styles.toolLabelActive,
                        !active && t.id === 'mask' && { color: colors.danger },
                      ]}
                    >
                      {t.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <SignaturePadModal
            visible={sigModalVisible}
            onSelectSignature={handlePlaceSignature}
            onClose={() => setSigModalVisible(false)}
          />

          <WatermarkModal
            visible={wmModalVisible}
            initialWatermark={watermark}
            activePageIndex={pageIndex}
            totalPages={pages.length}
            docId={docId}
            onApply={(wm) => {
              setWatermark(wm);
              setWmModalVisible(false);
            }}
            onRemove={() => {
              setWatermark(null);
              setWmModalVisible(false);
            }}
            onClose={() => setWmModalVisible(false)}
          />

          <TextPromptModal
            visible={textPromptVisible}
            title="Add text box"
            label="Type English or Urdu text"
            placeholder="e.g. Approved / منظور شدہ"
            initialValue=""
            confirmLabel="Add"
            maxLength={120}
            onSubmit={handleAddText}
            onCancel={() => setTextPromptVisible(false)}
          />
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const createStyles = (colors, shadows) =>
  StyleSheet.create({
    root: { flex: 1 },
    screen: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs + 2,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerBtn: { minHeight: 38, paddingHorizontal: SPACING.sm, justifyContent: 'center' },
    cancelText: { fontSize: 15, fontWeight: '600', color: colors.textSecondary },
    pageNav: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    navIcon: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
    title: { fontSize: 16, fontWeight: '700', color: colors.text },
    doneBtn: {
      minHeight: 36,
      paddingHorizontal: SPACING.md + 2,
      borderRadius: RADII.pill,
      backgroundColor: colors.primaryBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    doneText: { fontSize: 14, fontWeight: '700', color: colors.onPrimary },
    subBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs + 2,
      paddingHorizontal: SPACING.md,
      paddingVertical: 6,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    subChip: {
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
    subChipActive: { backgroundColor: colors.primaryBg, borderColor: colors.primaryBg },
    subChipText: { fontSize: 12, fontWeight: '700', color: colors.text },
    subChipTextActive: { color: colors.onPrimary },
    redactPill: {
      marginLeft: 'auto',
      backgroundColor: colors.dangerSoft,
      borderRadius: RADII.pill,
      paddingHorizontal: SPACING.sm + 2,
      paddingVertical: 4,
    },
    redactPillText: { fontSize: 11, fontWeight: '700', color: colors.danger },
    stage: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    pageSurface: {
      backgroundColor: colors.paper,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.border,
      ...shadows.card,
    },
    baseImage: { width: '100%', height: '100%' },
    fill: { width: '100%', height: '100%' },
    selectedBox: {
      borderWidth: 1.5,
      borderColor: '#2563EB',
      borderStyle: 'dashed',
    },
    footer: {
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.background,
      paddingTop: SPACING.xs + 2,
      gap: SPACING.xs + 2,
    },
    selectedBar: {
      flexDirection: 'row',
      gap: SPACING.xs + 2,
      paddingHorizontal: SPACING.md,
    },
    selBtn: {
      flex: 1,
      minHeight: 34,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
    },
    selText: { fontSize: 11, fontWeight: '700', color: colors.primary },
    optionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.md,
      gap: SPACING.sm,
    },
    colorDots: { flexDirection: 'row', gap: 6 },
    colorDotWrap: {
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: 2,
      borderColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    colorDot: { width: 20, height: 20, borderRadius: 10 },
    widthGroup: { flexDirection: 'row', gap: 4 },
    sizeChip: {
      minHeight: 28,
      paddingHorizontal: 9,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sizeChipActive: { backgroundColor: colors.primaryBg, borderColor: colors.primaryBg },
    sizeText: { fontSize: 11, fontWeight: '700', color: colors.text },
    sizeTextActive: { color: colors.onPrimary },
    toolsRow: {
      paddingHorizontal: SPACING.md,
      gap: SPACING.xs + 2,
      alignItems: 'center',
    },
    toolBtn: {
      minWidth: 64,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.sm,
      gap: 2,
    },
    toolBtnActive: { backgroundColor: colors.primaryBg, borderColor: colors.primaryBg },
    toolLabel: { fontSize: 10, fontWeight: '700', color: colors.text },
    toolLabelActive: { color: colors.onPrimary },
    disabled: { opacity: 0.4 },
  });
