// PassportPreviewModal.jsx - Preview screen for Passport mode (125 x 88 mm on A4).
// Includes Filters (default Colour), Re-crop, Rotate, Retake, Hold to compare, and Edit tools.

import { useMemo, useState } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FilterBar } from './FilterBar';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';

export function PassportPreviewModal({
  visible,
  previewUri,
  originalPreviewUri,
  filter = 'colour',
  blurInfo,
  rotation,
  isEnhancing,
  isBusy,
  onSelectFilter,
  onOpenCrop,
  onOpenEditTools,
  onRotate,
  onRetake,
  onAddPage,
  onGoToPage,
  onDeletePage,
  pageCount = 1,
  activePageIndex = 0,
  onDismissBlur,
  onSavePdf,
  onDiscard,
}) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const insets = useSafeAreaInsets();
  const [boxSize, setBoxSize] = useState({ width: 0, height: 0 });
  const [isComparing, setIsComparing] = useState(false);

  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);
  const showBlurBanner = Boolean(blurInfo?.isBlurry) && !blurInfo?.dismissed;
  const showDevScore = __DEV__ && typeof blurInfo?.score === 'number';
  const canCompare = filter !== 'original' && Boolean(previewUri) && !isEnhancing;
  const displayUri = isComparing && filter !== 'original' ? originalPreviewUri : previewUri;

  const confirmDiscard = () => {
    Alert.alert('Discard this scan?', 'Your unsaved passport page will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => onDiscard?.() },
    ]);
  };

  const handleSavePress = () => {
    if (showBlurBanner) {
      Alert.alert(
        'Blurry page reminder',
        'This passport page looks blurry. Do you want to go back and retake it, or save anyway?',
        [
          { text: 'Go back', style: 'cancel' },
          { text: 'Save anyway', onPress: () => onSavePdf?.() },
        ]
      );
      return;
    }
    onSavePdf?.();
  };

  const swapDimensions =
    (rotation === 90 || rotation === 270) && boxSize.width > 0 && boxSize.height > 0;

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={confirmDiscard}>
      <View style={[styles.screen, { paddingTop: topPadding }]}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Pressable
              style={({ pressed }) => [styles.iconBtn, pressed && styles.iconPressed]}
              onPress={confirmDiscard}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Ionicons name="arrow-back" size={22} color={colors.text} />
            </Pressable>
            <View>
              <Text style={styles.title}>
                {pageCount > 1 ? `Passport (${activePageIndex + 1}/${pageCount})` : 'Passport Preview'}
              </Text>
              <Text style={styles.subtitle}>
                Real size (125 × 88 mm){rotation !== 0 ? ` • ${rotation}°` : ''}
              </Text>
            </View>
          </View>

          <Pressable
            style={({ pressed }) => [styles.editChip, pressed && styles.toolPressed]}
            onPress={onOpenEditTools}
            disabled={isBusy}
            accessibilityRole="button"
            accessibilityLabel="Edit tools"
          >
            <Ionicons name="color-wand-outline" size={16} color={colors.primary} />
            <Text style={styles.editChipText}>Edit</Text>
          </Pressable>
        </View>

        {showBlurBanner ? (
          <View style={styles.blurBanner}>
            <Ionicons name="warning-outline" size={18} color={colors.warningText} />
            <Text style={styles.blurText}>
              {blurInfo?.partialBlur
                ? 'Part of this page looks blurry. Retake?'
                : 'This page looks blurry. Retake?'}
            </Text>
            <Pressable
              style={({ pressed }) => [styles.blurBtn, pressed && styles.iconPressed]}
              onPress={onDismissBlur}
              accessibilityRole="button"
              accessibilityLabel="Keep blurry page"
            >
              <Text style={styles.blurKeepText}>Keep</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.blurBtnRetake, pressed && styles.toolPressed]}
              onPress={onRetake}
              accessibilityRole="button"
              accessibilityLabel="Retake blurry page"
            >
              <Text style={styles.blurRetakeText}>Retake</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.body}>
          <View
            style={styles.imageBox}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              if (width > 0 && height > 0) {
                setBoxSize({ width, height });
              }
            }}
          >
            {displayUri ? (
              <Image
                source={{ uri: displayUri }}
                style={[
                  styles.image,
                  swapDimensions && { width: boxSize.height, height: boxSize.width },
                  rotation !== 0 && { transform: [{ rotate: `${rotation}deg` }] },
                ]}
                resizeMode="contain"
              />
            ) : null}

            {isComparing && filter !== 'original' ? (
              <View style={styles.statusBadge} pointerEvents="none">
                <Text style={styles.statusBadgeText}>Original</Text>
              </View>
            ) : null}

            {showDevScore ? (
              <View style={styles.debugBlurPill} pointerEvents="none">
                <Text style={styles.debugBlurText}>
                  {`Blur: ${blurInfo.score}${blurInfo.partialBlur ? ' (part)' : ''}`}
                </Text>
              </View>
            ) : null}

            {isEnhancing ? (
              <View style={styles.overlay}>
                <View style={styles.badge}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.badgeText}>
                    {filter === 'original' ? 'Loading...' : 'Enhancing...'}
                  </Text>
                </View>
              </View>
            ) : null}
          </View>

          <Text style={styles.note}>
            Saved centred on one A4 page at real passport size (125 × 88 mm) without stretching.
          </Text>
        </View>

        <View style={[styles.controls, { paddingBottom: bottomPadding }]}>
          <FilterBar
            activeFilter={filter}
            onSelectFilter={onSelectFilter}
            showApplyAll={false}
            disabled={isBusy}
          />

          <View style={styles.toolRow}>
            <Pressable
              style={({ pressed }) => [styles.toolBtn, pressed && styles.toolPressed]}
              onPress={onRotate}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel="Rotate 90 degrees"
            >
              <Ionicons name="refresh-outline" size={18} color={colors.primary} />
              <Text style={styles.toolText}>Rotate</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.toolBtn, pressed && styles.toolPressed]}
              onPress={onOpenCrop}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel="Re-crop with four corners"
            >
              <Ionicons name="crop-outline" size={18} color={colors.primary} />
              <Text style={styles.toolText}>Re-crop</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.toolBtn, pressed && styles.toolPressed]}
              onPress={onRetake}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel="Retake passport page"
            >
              <Ionicons name="camera-outline" size={18} color={colors.primary} />
              <Text style={styles.toolText}>Retake</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.toolBtn, pressed && styles.toolPressed]}
              onPress={onAddPage}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel="Add passport page"
            >
              <Ionicons name="add-circle-outline" size={18} color={colors.primary} />
              <Text style={styles.toolText}>Add</Text>
            </Pressable>
            {pageCount > 1 ? (
              <Pressable
                style={({ pressed }) => [styles.toolBtn, pressed && styles.toolPressed]}
                onPress={onDeletePage}
                disabled={isBusy}
                accessibilityRole="button"
                accessibilityLabel="Delete current passport page"
              >
                <Ionicons name="trash-outline" size={18} color={colors.danger} />
                <Text style={[styles.toolText, { color: colors.danger }]}>Delete</Text>
              </Pressable>
            ) : null}
          </View>

          {pageCount > 1 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
              <Pressable
                style={[styles.editChip, activePageIndex === 0 && styles.disabled]}
                disabled={activePageIndex === 0 || isBusy}
                onPress={() => onGoToPage?.(activePageIndex - 1)}
                accessibilityRole="button"
                accessibilityLabel="Previous passport page"
              >
                <Ionicons name="chevron-back" size={16} color={colors.primary} />
                <Text style={styles.editChipText}>Prev</Text>
              </Pressable>
              <Text style={styles.subtitle}>
                Page {activePageIndex + 1} of {pageCount}
              </Text>
              <Pressable
                style={[styles.editChip, activePageIndex >= pageCount - 1 && styles.disabled]}
                disabled={activePageIndex >= pageCount - 1 || isBusy}
                onPress={() => onGoToPage?.(activePageIndex + 1)}
                accessibilityRole="button"
                accessibilityLabel="Next passport page"
              >
                <Text style={styles.editChipText}>Next</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.primary} />
              </Pressable>
            </View>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              style={({ pressed }) => [
                styles.actionBtn,
                styles.compareBtn,
                pressed && canCompare && styles.toolPressed,
                !canCompare && styles.disabled,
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
              style={({ pressed }) => [styles.actionBtn, styles.saveBtn, pressed && styles.savePressed]}
              onPress={handleSavePress}
              disabled={isBusy}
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
      paddingVertical: SPACING.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
    },
    iconBtn: {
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
      fontSize: 20,
      fontWeight: '700',
      color: colors.text,
    },
    subtitle: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    editChip: {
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
    editChipText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primary,
    },
    blurBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.warningSoft,
      borderBottomWidth: 1,
      borderBottomColor: colors.warningBorder,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      gap: SPACING.xs + 2,
    },
    blurText: {
      flex: 1,
      fontSize: 13,
      fontWeight: '600',
      color: colors.warningText,
    },
    blurBtn: {
      minHeight: 32,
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
      minHeight: 32,
      paddingHorizontal: SPACING.md,
      borderRadius: RADII.pill,
      backgroundColor: colors.warningStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    blurRetakeText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.onWarning,
    },
    body: {
      flex: 1,
      justifyContent: 'center',
      padding: SPACING.lg,
      gap: SPACING.md,
    },
    imageBox: {
      flex: 1,
      maxHeight: 420,
      backgroundColor: colors.paper,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      ...shadows.card,
    },
    image: {
      width: '100%',
      height: '100%',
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
    overlay: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badge: {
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
    badgeText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.text,
    },
    note: {
      fontSize: 13,
      color: colors.textMuted,
      textAlign: 'center',
    },
    controls: {
      paddingHorizontal: SPACING.md,
      paddingTop: SPACING.sm + 2,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      gap: SPACING.sm,
    },
    toolRow: {
      flexDirection: 'row',
      gap: SPACING.sm,
    },
    toolBtn: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
    },
    toolPressed: {
      opacity: 0.78,
    },
    toolText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.primary,
    },
    actions: {
      flexDirection: 'row',
      gap: SPACING.sm + 2,
    },
    actionBtn: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    compareBtn: {
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    compareText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.primary,
    },
    saveBtn: {
      backgroundColor: colors.primaryBg,
      ...shadows.button,
    },
    savePressed: {
      backgroundColor: colors.primaryPressed,
    },
    saveText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    disabled: {
      opacity: 0.45,
    },
  });
