// ArrangePagesModal.jsx - 2-column drag-to-reorder "Arrange pages" screen powered by react-native-sortables.
// Used by BOTH Preview (live pages list) and Saved documents (Edit pages).
// Wraps Modal content in GestureHandlerRootView so dragging works reliably on Android.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedRef } from 'react-native-reanimated';
import Sortable from 'react-native-sortables';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { TextPromptModal } from './TextPromptModal';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import { measureBlur } from '../services/blurService';
import { DEFAULT_FILTER } from '../services/filterService';
import { openDocumentScanner, openGalleryPicker } from '../services/scannerService';
import { getOrCreateThumbnail } from '../services/thumbnailService';

const GRID_GAP = 14;
const MAX_UNDO = 30;

function clonePageList(list) {
  return list.map((p) => ({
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
}

function createNewPageEntry(uri) {
  return {
    id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    originalUri: uri,
    cropCorners: null,
    filter: DEFAULT_FILTER,
    rotation: 0,
    isBlurry: false,
    blurScore: null,
    blurPartial: false,
    blurDismissed: false,
    isSavedJpg: false,
  };
}

function filterBadgeLabel(page) {
  if (!page || page.isSavedJpg) {
    return null;
  }
  if (page.filter === 'colour') return 'Col';
  if (page.filter === 'bw') return 'B&W';
  if (page.filter === 'greyscale') return 'Grey';
  if (page.filter === 'original') return 'Orig';
  return null;
}

export function ArrangePagesModal({
  visible,
  title = 'Arrange pages',
  pages = [],
  previewUriById = {},
  isSaving = false,
  onDone,
  onCancel,
}) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const insets = useSafeAreaInsets();
  const scrollableRef = useAnimatedRef();
  const mountedRef = useRef(true);

  const [draft, setDraft] = useState([]);
  const [undoStack, setUndoStack] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [thumbById, setThumbById] = useState({});
  const [isAdding, setIsAdding] = useState(false);
  const [movePromptVisible, setMovePromptVisible] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Initialize a fresh working copy each time the modal opens.
  useEffect(() => {
    if (!visible) {
      setThumbById({});
      return;
    }
    setDraft(clonePageList(pages));
    setUndoStack([]);
    setSelectedId(null);
    setMovePromptVisible(false);
    setThumbById({});
  }, [visible]);

  // Generate/load small (~300px) thumbnails one at a time without re-enhancing.
  useEffect(() => {
    if (!visible || draft.length === 0) {
      return;
    }
    let cancelled = false;
    (async () => {
      for (const page of draft) {
        if (cancelled || !mountedRef.current) {
          return;
        }
        if (thumbById[page.id]) {
          continue;
        }
        const source = previewUriById[page.id] || page.originalUri;
        if (!source) {
          continue;
        }
        const cropTag = page.cropCorners
          ? `${page.cropCorners.tl.x.toFixed(2)}_${page.cropCorners.br.y.toFixed(2)}`
          : 'full';
        const thumbUri = await getOrCreateThumbnail(
          source,
          `${page.id}_${page.filter || 'auto'}_${cropTag}`
        );
        if (!cancelled && mountedRef.current && thumbUri) {
          setThumbById((prev) => (prev[page.id] ? prev : { ...prev, [page.id]: thumbUri }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, draft, previewUriById, thumbById]);

  const pushUndo = useCallback((snapshotList) => {
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO - 1)), clonePageList(snapshotList)]);
  }, []);

  const pageNumberById = useMemo(() => {
    const map = {};
    draft.forEach((p, idx) => {
      map[p.id] = idx + 1;
    });
    return map;
  }, [draft]);

  const selectedIndex = selectedId ? draft.findIndex((p) => p.id === selectedId) : -1;
  const selectedPage = selectedIndex >= 0 ? draft[selectedIndex] : null;

  const handleDragEnd = useCallback(
    ({ data }) => {
      setDraft((prev) => {
        const changed =
          data.length !== prev.length || data.some((item, i) => item.id !== prev[i]?.id);
        if (!changed) {
          return prev;
        }
        pushUndo(prev);
        return data;
      });
    },
    [pushUndo]
  );

  const handleToggleSelect = useCallback((id) => {
    setSelectedId((prev) => (prev === id ? null : id));
  }, []);

  const handleRotateSelected = useCallback(() => {
    if (!selectedId) {
      return;
    }
    setDraft((prev) => {
      pushUndo(prev);
      return prev.map((p) =>
        p.id === selectedId ? { ...p, rotation: ((p.rotation ?? 0) + 90) % 360 } : p
      );
    });
  }, [pushUndo, selectedId]);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) {
      return;
    }
    if (draft.length <= 1) {
      Alert.alert('Cannot delete', 'A document must have at least one page.');
      return;
    }
    const pageNum = selectedIndex + 1;
    Alert.alert(
      `Delete page ${pageNum}?`,
      'You can press Undo to bring it back before pressing Done.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            setDraft((prev) => {
              if (prev.length <= 1) {
                return prev;
              }
              pushUndo(prev);
              return prev.filter((p) => p.id !== selectedId);
            });
            setSelectedId(null);
          },
        },
      ]
    );
  }, [draft.length, pushUndo, selectedId, selectedIndex]);

  const handleMoveToNumber = useCallback(
    (rawValue) => {
      setMovePromptVisible(false);
      if (!selectedId) {
        return;
      }
      const parsed = parseInt(String(rawValue).trim(), 10);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > draft.length) {
        Alert.alert('Invalid page number', `Enter a number between 1 and ${draft.length}.`);
        return;
      }
      const targetIndex = parsed - 1;
      setDraft((prev) => {
        const fromIndex = prev.findIndex((p) => p.id === selectedId);
        if (fromIndex < 0 || fromIndex === targetIndex) {
          return prev;
        }
        pushUndo(prev);
        const next = [...prev];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(targetIndex, 0, moved);
        return next;
      });
    },
    [draft.length, pushUndo, selectedId]
  );

  const insertNewEntries = useCallback(
    (newEntries, insertAfterSelected) => {
      setDraft((prev) => {
        pushUndo(prev);
        if (insertAfterSelected && selectedId) {
          const idx = prev.findIndex((p) => p.id === selectedId);
          if (idx >= 0) {
            const next = [...prev];
            next.splice(idx + 1, 0, ...newEntries);
            return next;
          }
        }
        return [...prev, ...newEntries];
      });
    },
    [pushUndo, selectedId]
  );

  const runBlurForAddedEntries = useCallback(async (entries) => {
    for (const entry of entries) {
      if (!mountedRef.current) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 16));
      const { isBlurry, partialBlur, score } = await measureBlur(entry.originalUri);
      if (!mountedRef.current) {
        return;
      }
      setDraft((prev) =>
        prev.map((p) =>
          p.id === entry.id
            ? {
                ...p,
                isBlurry: Boolean(isBlurry),
                blurPartial: Boolean(partialBlur),
                blurScore: score,
              }
            : p
        )
      );
    }
  }, []);

  const runAddSource = useCallback(
    async (source, insertAfterSelected) => {
      if (isAdding) {
        return;
      }
      setIsAdding(true);
      try {
        const result =
          source === 'camera' ? await openDocumentScanner() : await openGalleryPicker();
        if (!result?.pages?.length) {
          return;
        }
        const entries = result.pages.map((p) => createNewPageEntry(p.uri));
        insertNewEntries(entries, insertAfterSelected);
        runBlurForAddedEntries(entries);
      } catch {
        Alert.alert(
          'Could not add pages',
          source === 'camera'
            ? 'Check camera permission and try again.'
            : 'Check photo permission and try again.'
        );
      } finally {
        if (mountedRef.current) {
          setIsAdding(false);
        }
      }
    },
    [insertNewEntries, isAdding, runBlurForAddedEntries]
  );

  const handleAddPagesPress = useCallback(() => {
    const choosePosition = (source) => {
      if (!selectedPage) {
        runAddSource(source, false);
        return;
      }
      const afterLabel = `After page ${selectedIndex + 1}`;
      Alert.alert('Where should new pages go?', 'Choose where to insert the added pages.', [
        { text: 'Cancel', style: 'cancel' },
        { text: afterLabel, onPress: () => runAddSource(source, true) },
        { text: 'At the end', onPress: () => runAddSource(source, false) },
      ]);
    };

    Alert.alert('Add pages', 'Choose a source for the new pages.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Camera', onPress: () => choosePosition('camera') },
      { text: 'Gallery', onPress: () => choosePosition('gallery') },
    ]);
  }, [runAddSource, selectedIndex, selectedPage]);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) {
        return prev;
      }
      const previous = prev[prev.length - 1];
      setDraft(previous);
      setSelectedId((sel) => (sel && previous.some((p) => p.id === sel) ? sel : null));
      return prev.slice(0, -1);
    });
  }, []);

  const renderItem = useCallback(
    ({ item }) => {
      const pageNum = pageNumberById[item.id] ?? 1;
      const isSelected = item.id === selectedId;
      const rotation = item.rotation ?? 0;
      const thumbUri = thumbById[item.id] || null;
      const filterBadge = filterBadgeLabel(item);
      const showBlurBadge = Boolean(item.isBlurry) && !item.blurDismissed;

      return (
        <Sortable.Touchable
          onTap={() => handleToggleSelect(item.id)}
          style={[styles.card, isSelected && styles.cardSelected]}
        >
          <View style={styles.thumbFrame}>
            {thumbUri ? (
              <Image
                source={{ uri: thumbUri }}
                style={[
                  styles.thumbImage,
                  rotation !== 0 && { transform: [{ rotate: `${rotation}deg` }] },
                ]}
                resizeMode="contain"
              />
            ) : (
              <ActivityIndicator size="small" color={colors.textMuted} />
            )}

            <View style={[styles.numBadge, isSelected && styles.numBadgeSelected]}>
              <Text style={[styles.numText, isSelected && styles.numTextSelected]}>
                {pageNum}
              </Text>
            </View>

            {showBlurBadge ? (
              <View
                style={[styles.blurBadge, isSelected && styles.blurBadgeShifted]}
                accessibilityLabel="Page looks blurry"
              >
                <Ionicons name="warning" size={13} color={colors.warningText} />
              </View>
            ) : null}

            {rotation !== 0 ? (
              <View style={styles.rotBadge}>
                <Text style={styles.rotText}>{rotation}°</Text>
              </View>
            ) : null}

            {filterBadge ? (
              <View style={styles.filterBadge}>
                <Text style={styles.filterText}>{filterBadge}</Text>
              </View>
            ) : null}

            {isSelected ? (
              <View style={styles.checkBadge}>
                <Ionicons name="checkmark" size={14} color={colors.onPrimary} />
              </View>
            ) : null}
          </View>
        </Sortable.Touchable>
      );
    },
    [colors, handleToggleSelect, pageNumberById, selectedId, styles, thumbById]
  );

  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.md);
  const pageCountLabel = draft.length === 1 ? '1 page' : `${draft.length} pages`;

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onCancel}>
      <GestureHandlerRootView style={styles.root}>
        <View style={[styles.screen, { paddingTop: topPadding }]}>
          <View style={styles.header}>
            <Pressable
              style={({ pressed }) => [styles.cancelBtn, pressed && styles.chipPressed]}
              onPress={onCancel}
              disabled={isSaving || isAdding}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>

            <View style={styles.headerCenter}>
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
              <Text style={styles.subtitle}>{pageCountLabel}</Text>
            </View>

            <View style={styles.headerRight}>
              <Pressable
                style={({ pressed }) => [
                  styles.undoBtn,
                  pressed && undoStack.length > 0 && styles.chipPressed,
                  undoStack.length === 0 && styles.disabled,
                ]}
                onPress={handleUndo}
                disabled={undoStack.length === 0 || isSaving || isAdding}
                accessibilityRole="button"
                accessibilityLabel="Undo last change"
              >
                <Ionicons name="arrow-undo-outline" size={18} color={colors.textSecondary} />
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.doneBtn,
                  pressed && !isSaving && styles.donePressed,
                  (isSaving || isAdding || draft.length === 0) && styles.disabled,
                ]}
                onPress={() => onDone?.(draft)}
                disabled={isSaving || isAdding || draft.length === 0}
                accessibilityRole="button"
                accessibilityLabel="Done arranging pages"
              >
                <Text style={styles.doneText}>Done</Text>
              </Pressable>
            </View>
          </View>

          <Text style={styles.hint}>
            Hold and drag any page to reorder • Tap a page to select
          </Text>

          <Animated.ScrollView
            ref={scrollableRef}
            style={styles.scroll}
            contentContainerStyle={styles.gridContent}
            showsVerticalScrollIndicator
          >
            <Sortable.Grid
              data={draft}
              keyExtractor={(item) => item.id}
              renderItem={renderItem}
              columns={2}
              rowGap={GRID_GAP}
              columnGap={GRID_GAP}
              customHandle={false}
              scrollableRef={scrollableRef}
              autoScrollEnabled
              autoScrollActivationOffset={90}
              activeItemScale={1.04}
              dragActivationDelay={200}
              hapticsEnabled={false}
              onDragEnd={handleDragEnd}
              sortEnabled={!isSaving && !isAdding}
            />
          </Animated.ScrollView>

          <View style={[styles.footer, { paddingBottom: bottomPadding }]}>
            {selectedPage ? (
              <View style={styles.selectedBar}>
                <Pressable
                  style={({ pressed }) => [styles.actionChip, pressed && styles.chipPressed]}
                  onPress={handleRotateSelected}
                  disabled={isSaving || isAdding}
                  accessibilityRole="button"
                  accessibilityLabel="Rotate selected page 90 degrees"
                >
                  <Ionicons name="refresh-outline" size={18} color={colors.primary} />
                  <Text style={styles.actionText}>Rotate 90°</Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [styles.actionChip, pressed && styles.chipPressed]}
                  onPress={() => setMovePromptVisible(true)}
                  disabled={isSaving || isAdding || draft.length < 2}
                  accessibilityRole="button"
                  accessibilityLabel="Move to page number"
                >
                  <Ionicons name="swap-vertical-outline" size={18} color={colors.primary} />
                  <Text style={styles.actionText}>Move to #</Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.actionChip,
                    pressed && draft.length > 1 && styles.deletePressed,
                    draft.length <= 1 && styles.disabled,
                  ]}
                  onPress={handleDeleteSelected}
                  disabled={isSaving || isAdding}
                  accessibilityRole="button"
                  accessibilityLabel="Delete selected page"
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                  <Text style={styles.deleteText}>Delete</Text>
                </Pressable>
              </View>
            ) : null}

            <Pressable
              style={({ pressed }) => [
                styles.addBtn,
                pressed && !isAdding && styles.addPressed,
                (isAdding || isSaving) && styles.disabled,
              ]}
              onPress={handleAddPagesPress}
              disabled={isAdding || isSaving}
              accessibilityRole="button"
              accessibilityLabel="Add pages"
            >
              {isAdding ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
              )}
              <Text style={styles.addText}>
                {selectedPage ? `Add pages (end or after #${selectedIndex + 1})` : 'Add pages'}
              </Text>
            </Pressable>
          </View>

          <TextPromptModal
            visible={movePromptVisible}
            title="Move to page number"
            label={`Enter a position from 1 to ${draft.length}`}
            placeholder={String(selectedIndex + 1)}
            initialValue={String(selectedIndex + 1)}
            confirmLabel="Move"
            maxLength={3}
            onSubmit={handleMoveToNumber}
            onCancel={() => setMovePromptVisible(false)}
          />
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const createStyles = (colors, shadows) =>
  StyleSheet.create({
    root: {
      flex: 1,
    },
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      gap: SPACING.xs,
    },
    cancelBtn: {
      minHeight: 38,
      paddingHorizontal: SPACING.sm + 2,
      borderRadius: RADII.pill,
      justifyContent: 'center',
    },
    cancelText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    headerCenter: {
      flex: 1,
      alignItems: 'center',
    },
    title: {
      fontSize: 17,
      fontWeight: '700',
      color: colors.text,
    },
    subtitle: {
      fontSize: 12,
      fontWeight: '500',
      color: colors.textMuted,
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs + 2,
    },
    undoBtn: {
      width: 38,
      height: 38,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    doneBtn: {
      minHeight: 38,
      paddingHorizontal: SPACING.md + 2,
      borderRadius: RADII.pill,
      backgroundColor: colors.primaryBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    donePressed: {
      backgroundColor: colors.primaryPressed,
    },
    doneText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    hint: {
      fontSize: 12,
      color: colors.textSecondary,
      textAlign: 'center',
      paddingVertical: SPACING.xs + 2,
      paddingHorizontal: SPACING.md,
    },
    scroll: {
      flex: 1,
    },
    gridContent: {
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.sm,
      paddingBottom: 140,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: RADII.md,
      borderWidth: 2,
      borderColor: colors.border,
      padding: SPACING.xs + 2,
      ...shadows.card,
    },
    cardSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    thumbFrame: {
      width: '100%',
      aspectRatio: 0.75,
      borderRadius: RADII.sm,
      backgroundColor: colors.paper,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
    },
    thumbImage: {
      width: '100%',
      height: '100%',
    },
    numBadge: {
      position: 'absolute',
      top: 6,
      left: 6,
      minWidth: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: colors.badgeBg,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 6,
    },
    numBadgeSelected: {
      backgroundColor: colors.primaryBg,
    },
    numText: {
      color: colors.badgeText,
      fontSize: 13,
      fontWeight: '700',
    },
    numTextSelected: {
      color: colors.onPrimary,
    },
    blurBadge: {
      position: 'absolute',
      top: 6,
      right: 6,
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.warningSoft,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      alignItems: 'center',
      justifyContent: 'center',
    },
    blurBadgeShifted: {
      right: 34,
    },
    rotBadge: {
      position: 'absolute',
      bottom: 6,
      right: 6,
      backgroundColor: colors.primarySoft,
      borderRadius: RADII.pill,
      paddingHorizontal: 6,
      paddingVertical: 2,
    },
    rotText: {
      color: colors.primary,
      fontSize: 11,
      fontWeight: '700',
    },
    filterBadge: {
      position: 'absolute',
      bottom: 6,
      left: 6,
      backgroundColor: colors.badgeBg,
      borderRadius: RADII.pill,
      paddingHorizontal: 6,
      paddingVertical: 2,
    },
    filterText: {
      color: colors.badgeText,
      fontSize: 10,
      fontWeight: '700',
    },
    checkBadge: {
      position: 'absolute',
      top: 6,
      right: 6,
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.primaryBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    footer: {
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.sm + 2,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.background,
      gap: SPACING.sm,
    },
    selectedBar: {
      flexDirection: 'row',
      gap: SPACING.sm,
    },
    actionChip: {
      flex: 1,
      minHeight: SIZES.minTouchTarget - 4,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      paddingHorizontal: SPACING.xs,
    },
    actionText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.primary,
    },
    deleteText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.danger,
    },
    deletePressed: {
      backgroundColor: colors.dangerSoft,
      borderColor: colors.danger,
    },
    addBtn: {
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs + 2,
    },
    addPressed: {
      opacity: 0.78,
    },
    addText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.primary,
    },
    chipPressed: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    disabled: {
      opacity: 0.4,
    },
  });
