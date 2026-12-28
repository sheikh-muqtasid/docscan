// PreviewModal.jsx - Full-screen preview with filters, Apply to all, Rotate, Re-crop, Retake,
// Move up/down, Delete, Add pages, Undo, blur warning, Hold to compare, and Discard confirmation.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FilterBar } from './FilterBar';
import { PageToolbar } from './PageToolbar';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import { DEFAULT_FILTER } from '../services/filterService';

/**
 * Displays a swipeable preview of scanned pages with non-destructive Phase 1 editing controls.
 */
export function PreviewModal({
  visible,
  pages,
  previewUris,
  originalPreviewUris,
  activePageIndex,
  isPreviewLoading,
  isScanning = false,
  canUndo = false,
  onChangePage,
  onSelectFilter,
  onApplyFilterToAll,
  onRotatePage,
  onOpenCrop,
  onRetakePage,
  onMovePageUp,
  onMovePageDown,
  onDeletePage,
  onOpenReorder,
  onOpenEditTools,
  onAddPages,
  onUndo,
  onDismissBlur,
  onOpenQr,
  onSavePdf,
  onDiscard,
}) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const listRef = useRef(null);
  const [isComparing, setIsComparing] = useState(false);
  const [cardSize, setCardSize] = useState({ width: 0, height: 0 });
  const prevVisibleRef = useRef(false);

  useEffect(() => {
    if (visible && !prevVisibleRef.current && listRef.current && pages.length > 0) {
      listRef.current.scrollToOffset({ offset: 0, animated: false });
    }
    prevVisibleRef.current = visible;
    setIsComparing(false);
  }, [visible, pages.length]);

  useEffect(() => {
    setIsComparing(false);
    if (visible && listRef.current && pages.length > 0 && windowWidth > 0) {
      listRef.current.scrollToOffset({
        offset: activePageIndex * windowWidth,
        animated: true,
      });
    }
  }, [activePageIndex, visible, pages.length, windowWidth]);

  const activePage = pages[activePageIndex] ?? null;
  const activeFilter = activePage?.filter ?? DEFAULT_FILTER;
  const activeRotation = activePage?.rotation ?? 0;
  const showBlurWarning = Boolean(activePage?.isBlurry) && !activePage?.blurDismissed;
  const blurBannerMessage = activePage?.blurPartial
    ? 'Part of this page looks blurry. Retake?'
    : 'This page looks blurry. Retake?';
  const activeQrCodes = Array.isArray(activePage?.qrCodes) ? activePage.qrCodes : [];
  const canCompare =
    activeFilter !== 'original' && Boolean(previewUris[activePageIndex]) && !isPreviewLoading;
  const canMoveUp = activePageIndex > 0;
  const canMoveDown = activePageIndex < pages.length - 1;

  const confirmDiscard = () => {
    Alert.alert(
      'Discard this scan?',
      'Your unsaved pages will be lost.',
      [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: () => onDiscard?.() },
      ]
    );
  };

  const handleSavePress = () => {
    const blurryNumbers = [];
    pages.forEach((p, idx) => {
      if (p?.isBlurry && !p?.blurDismissed) {
        blurryNumbers.push(idx + 1);
      }
    });
    if (blurryNumbers.length > 0) {
      const msg =
        blurryNumbers.length === 1
          ? `Page ${blurryNumbers[0]} looks blurry. Do you want to go back and retake it, or save anyway?`
          : `Pages ${blurryNumbers.join(', ')} look blurry. Do you want to go back and retake them, or save anyway?`;
      Alert.alert('Blurry page reminder', msg, [
        { text: 'Go back', style: 'cancel' },
        { text: 'Save anyway', onPress: () => onSavePdf?.() },
      ]);
      return;
    }
    onSavePdf?.();
  };

  const handleMomentumScrollEnd = (event) => {
    const offsetX = event.nativeEvent.contentOffset.x;
    const nextIndex = Math.round(offsetX / windowWidth);
    const clampedIndex = Math.max(0, Math.min(pages.length - 1, nextIndex));
    if (clampedIndex !== activePageIndex) {
      onChangePage(clampedIndex);
    }
  };

  const handleDeletePress = () => {
    if (pages.length <= 1) {
      confirmDiscard();
      return;
    }
    onDeletePage?.(activePageIndex);
  };

  const handleCardLayout = (event) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0 && (width !== cardSize.width || height !== cardSize.height)) {
      setCardSize({ width, height });
    }
  };

  const renderPage = ({ item, index }) => {
    const rotation = item.rotation ?? 0;
    const swapDimensions =
      (rotation === 90 || rotation === 270) && cardSize.width > 0 && cardSize.height > 0;
    const imageStyle = [
      styles.pageImage,
      swapDimensions && { width: cardSize.height, height: cardSize.width },
      rotation !== 0 && { transform: [{ rotate: `${rotation}deg` }] },
    ];
    const showOriginalNow =
      isComparing && index === activePageIndex && item.filter !== 'original';
    const displayUri = showOriginalNow ? originalPreviewUris[index] : previewUris[index];
    const showEnhancing = isPreviewLoading && index === activePageIndex;
    const showDevScore = __DEV__ && index === activePageIndex && typeof item.blurScore === 'number';

    return (
      <View style={[styles.pageSlide, { width: windowWidth }]}>
        <View
          style={styles.imageCard}
          onLayout={index === activePageIndex ? handleCardLayout : undefined}
        >
          {displayUri ? (
            <Image source={{ uri: displayUri }} style={imageStyle} resizeMode="contain" />
          ) : (
            <View style={styles.placeholder} />
          )}

          {showDevScore ? (
            <View style={styles.debugBlurPill} pointerEvents="none">
              <Text style={styles.debugBlurText}>
                {`Blur: ${item.blurScore}${item.blurPartial ? ' (part)' : ''}`}
              </Text>
            </View>
          ) : null}

          {showOriginalNow ? (
            <View style={styles.statusBadge}>
              <Text style={styles.statusBadgeText}>Original</Text>
            </View>
          ) : null}

          {!showOriginalNow && index === activePageIndex && activeQrCodes.length > 0 ? (
            <Pressable
              style={({ pressed }) => [styles.qrFoundBtn, pressed && styles.addPressed]}
              onPress={() => onOpenQr?.(activeQrCodes)}
              accessibilityRole="button"
              accessibilityLabel="QR code found on page"
            >
              <Ionicons name="qr-code-outline" size={14} color={colors.primary} />
              <Text style={styles.qrFoundText}>
                {activeQrCodes.length > 1 ? `QR found (${activeQrCodes.length})` : 'QR found'}
              </Text>
            </Pressable>
          ) : null}

          {showEnhancing ? (
            <View style={styles.enhancingOverlay}>
              <View style={styles.enhancingBox}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.enhancingText}>
                  {item.filter === 'original' ? 'Loading...' : 'Enhancing...'}
                </Text>
              </View>
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.md);
  const totalPages = pages.length;
  const pageLabel = totalPages > 0 ? `${activePageIndex + 1} / ${totalPages}` : '';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent
      onRequestClose={confirmDiscard}
    >
      <View style={[styles.screen, { paddingTop: topPadding }]}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Pressable
              style={({ pressed }) => [styles.iconButton, pressed && styles.iconPressed]}
              onPress={confirmDiscard}
              disabled={isScanning}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Ionicons name="arrow-back" size={22} color={colors.text} />
            </Pressable>
            <View>
              <Text style={styles.title}>Preview</Text>
              <View style={styles.metaRow}>
                <Text style={styles.pageCounter}>Page {pageLabel}</Text>
                {activeRotation !== 0 ? (
                  <Text style={styles.rotationBadge}>{activeRotation}°</Text>
                ) : null}
              </View>
            </View>
          </View>

          <View style={styles.headerRight}>
            {canUndo ? (
              <Pressable
                style={({ pressed }) => [styles.headerChip, pressed && styles.iconPressed]}
                onPress={onUndo}
                disabled={isScanning}
                accessibilityRole="button"
                accessibilityLabel="Undo last edit"
              >
                <Ionicons name="arrow-undo-outline" size={16} color={colors.textSecondary} />
              </Pressable>
            ) : null}

            <Pressable
              style={({ pressed }) => [styles.headerChip, pressed && styles.iconPressed]}
              onPress={onOpenEditTools}
              disabled={isScanning}
              accessibilityRole="button"
              accessibilityLabel="Edit tools"
            >
              <Ionicons name="color-wand-outline" size={16} color={colors.primary} />
              <Text style={styles.arrangeText}>Edit</Text>
            </Pressable>

            {totalPages > 1 ? (
              <Pressable
                style={({ pressed }) => [styles.headerChip, pressed && styles.iconPressed]}
                onPress={onOpenReorder}
                disabled={isScanning}
                accessibilityRole="button"
                accessibilityLabel="Arrange pages"
              >
                <Ionicons name="grid-outline" size={16} color={colors.primary} />
                <Text style={styles.arrangeText}>Arrange</Text>
              </Pressable>
            ) : null}

            <Pressable
              style={({ pressed }) => [styles.addButton, pressed && styles.addPressed]}
              onPress={onAddPages}
              disabled={isScanning}
              accessibilityRole="button"
              accessibilityLabel="Add pages"
            >
              <Ionicons name="add" size={18} color={colors.primary} />
              <Text style={styles.addText}>Add</Text>
            </Pressable>
          </View>
        </View>

        {showBlurWarning ? (
          <View style={styles.blurBanner}>
            <Ionicons name="warning-outline" size={18} color={colors.warningText} />
            <Text style={styles.blurText}>{blurBannerMessage}</Text>
            <View style={styles.blurActions}>
              <Pressable
                style={({ pressed }) => [styles.blurBtn, pressed && styles.iconPressed]}
                onPress={() => onDismissBlur?.(activePageIndex)}
                accessibilityRole="button"
                accessibilityLabel="Keep blurry page"
              >
                <Text style={styles.blurKeepText}>Keep</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.blurBtnRetake, pressed && styles.blurRetakePressed]}
                onPress={() => onRetakePage?.(activePageIndex)}
                accessibilityRole="button"
                accessibilityLabel="Retake blurry page"
              >
                <Text style={styles.blurRetakeText}>Retake</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.carouselArea}>
          <FlatList
            ref={listRef}
            data={pages}
            keyExtractor={(item, index) => item.id || `${item.originalUri}-${index}`}
            renderItem={renderPage}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={handleMomentumScrollEnd}
            getItemLayout={(_, index) => ({
              length: windowWidth,
              offset: windowWidth * index,
              index,
            })}
            extraData={{
              previewUris,
              originalPreviewUris,
              activePageIndex,
              isPreviewLoading,
              isComparing,
              cardSize,
              colors,
            }}
          />
        </View>

        <View style={[styles.controls, { paddingBottom: bottomPadding }]}>
          <FilterBar
            activeFilter={activeFilter}
            onSelectFilter={(filterId) => onSelectFilter?.(activePageIndex, filterId)}
            onApplyToAll={() => onApplyFilterToAll?.(activeFilter)}
            showApplyAll={totalPages > 1}
            disabled={isScanning}
          />

          <PageToolbar
            canMoveUp={canMoveUp}
            canMoveDown={canMoveDown}
            disabled={isScanning}
            onRotate={() => onRotatePage?.(activePageIndex)}
            onCrop={() => onOpenCrop?.(activePageIndex)}
            onRetake={() => onRetakePage?.(activePageIndex)}
            onMoveUp={() => onMovePageUp?.(activePageIndex)}
            onMoveDown={() => onMovePageDown?.(activePageIndex)}
            onDelete={handleDeletePress}
          />

          <View style={styles.bottomActions}>
            <Pressable
              style={({ pressed }) => [
                styles.compareButton,
                pressed && canCompare && styles.comparePressed,
                !canCompare && styles.compareDisabled,
              ]}
              disabled={!canCompare}
              onPressIn={() => setIsComparing(true)}
              onPressOut={() => setIsComparing(false)}
              accessibilityRole="button"
              accessibilityLabel="Hold to compare with original"
            >
              <Ionicons name="eye-outline" size={18} color={colors.primary} />
              <Text style={styles.compareText}>Hold to compare</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.saveButton,
                pressed && !isScanning && styles.savePressed,
                isScanning && styles.saveDisabled,
              ]}
              onPress={handleSavePress}
              disabled={isScanning}
              accessibilityRole="button"
              accessibilityLabel="Save PDF"
            >
              <Text style={styles.saveText}>Save PDF</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors, shadows) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.md,
      paddingTop: SPACING.xs,
      paddingBottom: SPACING.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.background,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
    },
    iconButton: {
      width: SIZES.minTouchTarget - 4,
      height: SIZES.minTouchTarget - 4,
      borderRadius: RADII.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconPressed: {
      backgroundColor: colors.border,
    },
    title: {
      fontSize: 19,
      fontWeight: '700',
      color: colors.text,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
    },
    pageCounter: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    rotationBadge: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primary,
      backgroundColor: colors.primarySoft,
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: RADII.pill,
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs + 2,
    },
    headerChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: 36,
      paddingHorizontal: SPACING.sm + 2,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
    },
    arrangeText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primary,
    },
    addButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      minHeight: 36,
      paddingHorizontal: SPACING.md,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    addPressed: {
      opacity: 0.75,
    },
    addText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primary,
    },
    blurBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.warningSoft,
      borderBottomWidth: 1,
      borderBottomColor: colors.warningBorder,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      gap: SPACING.sm,
    },
    blurText: {
      flex: 1,
      fontSize: 13,
      fontWeight: '600',
      color: colors.warningText,
    },
    blurActions: {
      flexDirection: 'row',
      gap: SPACING.xs + 2,
    },
    blurBtn: {
      minHeight: 34,
      paddingHorizontal: SPACING.md,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.warning,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    blurKeepText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.warningText,
    },
    blurBtnRetake: {
      minHeight: 34,
      paddingHorizontal: SPACING.md,
      borderRadius: RADII.pill,
      backgroundColor: colors.warningStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    blurRetakePressed: {
      opacity: 0.85,
    },
    blurRetakeText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.onWarning,
    },
    carouselArea: {
      flex: 1,
    },
    pageSlide: {
      flex: 1,
      paddingHorizontal: SPACING.lg,
      paddingVertical: SPACING.md,
      justifyContent: 'center',
    },
    imageCard: {
      flex: 1,
      backgroundColor: colors.paper,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      ...shadows.card,
    },
    pageImage: {
      width: '100%',
      height: '100%',
    },
    placeholder: {
      flex: 1,
      backgroundColor: colors.paper,
    },
    debugBlurPill: {
      position: 'absolute',
      top: SPACING.sm,
      left: SPACING.sm,
      backgroundColor: colors.badgeBg,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
      borderRadius: RADII.pill,
    },
    debugBlurText: {
      color: colors.badgeText,
      fontSize: 11,
      fontWeight: '600',
    },
    statusBadge: {
      position: 'absolute',
      top: SPACING.md,
      alignSelf: 'center',
      backgroundColor: colors.badgeBg,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
      borderRadius: RADII.pill,
    },
    statusBadgeText: {
      color: colors.badgeText,
      fontSize: 13,
      fontWeight: '600',
    },
    qrFoundBtn: {
      position: 'absolute',
      bottom: SPACING.md,
      right: SPACING.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.primary,
      paddingHorizontal: SPACING.md,
      paddingVertical: 7,
      borderRadius: RADII.pill,
      ...shadows.card,
    },
    qrFoundText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primary,
    },
    enhancingOverlay: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
    },
    enhancingBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      backgroundColor: colors.card,
      paddingHorizontal: SPACING.lg,
      paddingVertical: SPACING.md,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.border,
      ...shadows.card,
    },
    enhancingText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.text,
    },
    controls: {
      paddingHorizontal: SPACING.md,
      paddingTop: SPACING.sm + 2,
      backgroundColor: colors.background,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      gap: SPACING.sm,
    },
    bottomActions: {
      flexDirection: 'row',
      gap: SPACING.sm + 2,
      paddingTop: 2,
    },
    compareButton: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs + 2,
      paddingHorizontal: SPACING.sm,
    },
    comparePressed: {
      opacity: 0.78,
    },
    compareDisabled: {
      opacity: 0.45,
    },
    compareText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.primary,
    },
    saveButton: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      backgroundColor: colors.primaryBg,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.md,
      ...shadows.button,
    },
    savePressed: {
      backgroundColor: colors.primaryPressed,
    },
    saveDisabled: {
      backgroundColor: colors.primaryDisabled,
      shadowOpacity: 0,
      elevation: 0,
    },
    saveText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.onPrimary,
    },
  });
