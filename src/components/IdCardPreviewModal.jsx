// Full-screen guided preview modal for ID Card (CNIC) mode.
// Clearly labels Step 1 (FRONT — top on PDF) and Step 2 (BACK — bottom on PDF) with individual Retake buttons.

import { useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';

function CardPreviewSection({
  label,
  positionHint,
  isCurrentStep,
  previewUri,
  hasImage,
  isEnhancing,
  blur,
  disabled,
  colors,
  styles,
  onRetake,
  onDismissBlur,
}) {
  const showBlurBanner = hasImage && Boolean(blur?.isBlurry) && !blur?.dismissed;
  const showDevScore = __DEV__ && hasImage && typeof blur?.score === 'number';

  return (
    <View style={styles.cardSection}>
      <View style={styles.cardHeader}>
        <View style={styles.cardTitleGroup}>
          <View
            style={[
              styles.sideBadge,
              hasImage
                ? styles.sideBadgeDone
                : isCurrentStep
                  ? styles.sideBadgeActive
                  : styles.sideBadgeIdle,
            ]}
          >
            {hasImage ? (
              <Ionicons name="checkmark-circle" size={14} color={colors.success} />
            ) : null}
            <Text
              style={[
                styles.sideBadgeText,
                hasImage
                  ? styles.sideBadgeTextDone
                  : isCurrentStep
                    ? styles.sideBadgeTextActive
                    : styles.sideBadgeTextIdle,
              ]}
            >
              {label.toUpperCase()}
            </Text>
          </View>
          <Text style={styles.positionHint}>{positionHint}</Text>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.retakeButton,
            pressed && !disabled && styles.retakePressed,
            disabled && styles.disabledButton,
          ]}
          onPress={onRetake}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={hasImage ? `Retake ${label}` : `Scan ${label}`}
        >
          <Ionicons
            name={hasImage ? 'refresh-outline' : 'camera-outline'}
            size={16}
            color={colors.primary}
          />
          <Text style={styles.retakeText}>
            {hasImage ? `Retake ${label}` : `Scan ${label}`}
          </Text>
        </Pressable>
      </View>

      {showBlurBanner ? (
        <View style={styles.blurBanner}>
          <Ionicons name="warning-outline" size={16} color={colors.warningText} />
          <Text style={styles.blurText}>
            {blur?.partialBlur
              ? `Part of ${label.toLowerCase()} looks blurry. Retake?`
              : `${label} looks blurry. Retake?`}
          </Text>
          <Pressable
            style={({ pressed }) => [styles.blurBtn, pressed && styles.discardPressed]}
            onPress={onDismissBlur}
            accessibilityRole="button"
            accessibilityLabel={`Keep blurry ${label}`}
          >
            <Text style={styles.blurKeepText}>Keep</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.blurBtnRetake, pressed && styles.retakePressed]}
            onPress={onRetake}
            accessibilityRole="button"
            accessibilityLabel={`Retake blurry ${label}`}
          >
            <Text style={styles.blurRetakeText}>Retake</Text>
          </Pressable>
        </View>
      ) : null}

      <View
        style={[
          styles.imageBox,
          !hasImage && isCurrentStep && styles.imageBoxActive,
        ]}
      >
        {previewUri ? (
          <Image source={{ uri: previewUri }} style={styles.cardImage} resizeMode="contain" />
        ) : hasImage ? (
          <View style={styles.emptyBox} />
        ) : (
          <Pressable
            style={styles.emptyBox}
            onPress={onRetake}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={`Tap to scan ${label}`}
          >
            <Ionicons
              name="card-outline"
              size={34}
              color={isCurrentStep ? colors.primary : colors.textMuted}
            />
            <Text
              style={[
                styles.emptyTitle,
                isCurrentStep && styles.emptyTitleActive,
              ]}
            >
              {label.toUpperCase()} SIDE
            </Text>
            <Text style={styles.emptyText}>
              Tap to scan the {label.toLowerCase()} of your ID card
            </Text>
          </Pressable>
        )}

        {hasImage ? (
          <View style={styles.cornerSidePill} pointerEvents="none">
            <Text style={styles.cornerSideText}>{label.toUpperCase()}</Text>
          </View>
        ) : null}

        {showDevScore ? (
          <View style={styles.debugBlurPill} pointerEvents="none">
            <Text style={styles.debugBlurText}>
              {`Blur: ${blur.score}${blur.partialBlur ? ' (part)' : ''}`}
            </Text>
          </View>
        ) : null}

        {isEnhancing ? (
          <View style={styles.enhancingOverlay}>
            <View style={styles.enhancingBox}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.enhancingText}>Enhancing...</Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Displays guided Front (top) -> Back (bottom) ID card capture & preview with individual Retake
 * buttons, blur warnings, an Enhanced toggle, and context-aware Scan Front / Scan Back / Save PDF.
 */
export function IdCardPreviewModal({
  visible,
  frontUri,
  backUri,
  frontPreviewUri,
  backPreviewUri,
  frontBlur,
  backBlur,
  isFrontEnhancing,
  isBackEnhancing,
  enhanced,
  isBusy,
  onToggleEnhanced,
  onRetakeFront,
  onRetakeBack,
  onDismissBlur,
  onSavePdf,
  onDiscard,
}) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const insets = useSafeAreaInsets();
  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);

  const hasFront = Boolean(frontUri);
  const hasBack = Boolean(backUri);
  const currentStep = !hasFront ? 'front' : !hasBack ? 'back' : 'done';

  const confirmDiscard = () => {
    if (!hasFront && !hasBack) {
      onDiscard?.();
      return;
    }
    Alert.alert('Discard this scan?', 'Your unsaved ID card images will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => onDiscard?.() },
    ]);
  };

  const handleSavePress = () => {
    const blurrySides = [];
    if (frontBlur?.isBlurry && !frontBlur?.dismissed) {
      blurrySides.push('Front');
    }
    if (backBlur?.isBlurry && !backBlur?.dismissed) {
      blurrySides.push('Back');
    }
    if (blurrySides.length > 0) {
      Alert.alert(
        'Blurry page reminder',
        `${blurrySides.join(' and ')} ${blurrySides.length === 1 ? 'looks' : 'look'} blurry. Do you want to go back and retake, or save anyway?`,
        [
          { text: 'Go back', style: 'cancel' },
          { text: 'Save anyway', onPress: () => onSavePdf?.() },
        ]
      );
      return;
    }
    onSavePdf?.();
  };

  const primaryLabel =
    currentStep === 'front' ? 'Scan Front' : currentStep === 'back' ? 'Scan Back' : 'Save PDF';

  const handlePrimaryPress = () => {
    if (currentStep === 'front') {
      onRetakeFront?.();
    } else if (currentStep === 'back') {
      onRetakeBack?.();
    } else {
      handleSavePress();
    }
  };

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
              onPress={confirmDiscard}
              disabled={isBusy}
              style={({ pressed }) => [styles.backBtn, pressed && styles.discardPressed]}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Ionicons name="arrow-back" size={22} color={colors.text} />
            </Pressable>
            <Text style={styles.title}>ID Card (CNIC)</Text>
          </View>
          <Text style={styles.subtitle}>85.6 × 54 mm</Text>
        </View>

        <View style={styles.stepStrip}>
          <View
            style={[
              styles.stepPill,
              hasFront
                ? styles.stepPillDone
                : currentStep === 'front'
                  ? styles.stepPillActive
                  : styles.stepPillIdle,
            ]}
          >
            <Text
              style={[
                styles.stepPillText,
                hasFront
                  ? styles.stepPillTextDone
                  : currentStep === 'front'
                    ? styles.stepPillTextActive
                    : styles.stepPillTextIdle,
              ]}
            >
              {hasFront ? '✓ 1. Front' : '1. Front'}
            </Text>
          </View>

          <Ionicons name="arrow-forward" size={16} color={colors.textMuted} />

          <View
            style={[
              styles.stepPill,
              hasBack
                ? styles.stepPillDone
                : currentStep === 'back'
                  ? styles.stepPillActive
                  : styles.stepPillIdle,
            ]}
          >
            <Text
              style={[
                styles.stepPillText,
                hasBack
                  ? styles.stepPillTextDone
                  : currentStep === 'back'
                    ? styles.stepPillTextActive
                    : styles.stepPillTextIdle,
              ]}
            >
              {hasBack ? '✓ 2. Back' : '2. Back'}
            </Text>
          </View>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <CardPreviewSection
            label="Front"
            positionHint="Top on PDF"
            isCurrentStep={currentStep === 'front'}
            previewUri={frontPreviewUri}
            hasImage={hasFront}
            isEnhancing={isFrontEnhancing}
            blur={frontBlur}
            disabled={isBusy}
            colors={colors}
            styles={styles}
            onRetake={onRetakeFront}
            onDismissBlur={() => onDismissBlur?.('front')}
          />

          <CardPreviewSection
            label="Back"
            positionHint="Bottom on PDF"
            isCurrentStep={currentStep === 'back'}
            previewUri={backPreviewUri}
            hasImage={hasBack}
            isEnhancing={isBackEnhancing}
            blur={backBlur}
            disabled={isBusy}
            colors={colors}
            styles={styles}
            onRetake={onRetakeBack}
            onDismissBlur={() => onDismissBlur?.('back')}
          />

          <Text style={styles.note}>
            Saved centred on one A4 page at real CNIC size (85.6 × 54 mm): Front on top and Back on the bottom, without stretching.
          </Text>
        </ScrollView>

        <View style={[styles.controls, { paddingBottom: bottomPadding }]}>
          <View style={styles.enhanceRow}>
            <Text style={styles.switchLabel}>Enhanced</Text>
            <Switch
              value={enhanced}
              onValueChange={onToggleEnhanced}
              trackColor={{ false: colors.border, true: colors.primaryDisabled }}
              thumbColor={enhanced ? colors.primary : colors.card}
              accessibilityLabel="Enhanced"
            />
          </View>

          <View style={styles.actions}>
            <Pressable
              style={({ pressed }) => [
                styles.actionButton,
                styles.discardButton,
                pressed && styles.discardPressed,
              ]}
              onPress={confirmDiscard}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel={hasFront || hasBack ? 'Discard ID card scan' : 'Cancel'}
            >
              <Text style={styles.discardText}>{hasFront || hasBack ? 'Discard' : 'Cancel'}</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.actionButton,
                styles.saveButton,
                pressed && !isBusy && styles.savePressed,
                isBusy && styles.saveDisabled,
              ]}
              onPress={handlePrimaryPress}
              disabled={isBusy}
              accessibilityRole="button"
              accessibilityLabel={primaryLabel}
            >
              {currentStep !== 'done' ? (
                <Ionicons name="camera-outline" size={18} color={colors.onPrimary} />
              ) : null}
              <Text style={styles.saveText}>{primaryLabel}</Text>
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
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.sm,
      paddingBottom: SPACING.sm,
      backgroundColor: colors.background,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    backBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      fontSize: 22,
      fontWeight: '700',
      color: colors.text,
    },
    subtitle: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    stepStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
      paddingHorizontal: SPACING.lg,
      paddingBottom: SPACING.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.background,
    },
    stepPill: {
      paddingHorizontal: SPACING.md,
      paddingVertical: 6,
      borderRadius: RADII.pill,
      borderWidth: 1,
    },
    stepPillActive: {
      backgroundColor: colors.primaryBg,
      borderColor: colors.primaryBg,
    },
    stepPillDone: {
      backgroundColor: colors.successSoft,
      borderColor: colors.success,
    },
    stepPillIdle: {
      backgroundColor: colors.card,
      borderColor: colors.border,
    },
    stepPillText: {
      fontSize: 13,
      fontWeight: '700',
    },
    stepPillTextActive: {
      color: colors.onPrimary,
    },
    stepPillTextDone: {
      color: colors.success,
    },
    stepPillTextIdle: {
      color: colors.textSecondary,
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      padding: SPACING.lg,
      gap: SPACING.lg,
    },
    cardSection: {
      gap: SPACING.sm,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
    },
    cardTitleGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      flexShrink: 1,
    },
    sideBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: SPACING.sm + 2,
      paddingVertical: 4,
      borderRadius: RADII.pill,
      borderWidth: 1,
    },
    sideBadgeActive: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    sideBadgeDone: {
      backgroundColor: colors.successSoft,
      borderColor: colors.success,
    },
    sideBadgeIdle: {
      backgroundColor: colors.card,
      borderColor: colors.border,
    },
    sideBadgeText: {
      fontSize: 12,
      fontWeight: '800',
      letterSpacing: 0.4,
    },
    sideBadgeTextActive: {
      color: colors.primary,
    },
    sideBadgeTextDone: {
      color: colors.success,
    },
    sideBadgeTextIdle: {
      color: colors.textSecondary,
    },
    positionHint: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textMuted,
    },
    retakeButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs + 2,
      minHeight: 36,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    retakePressed: {
      opacity: 0.78,
    },
    retakeText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.primary,
    },
    disabledButton: {
      opacity: 0.5,
    },
    blurBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.warningSoft,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      borderRadius: RADII.md,
      paddingHorizontal: SPACING.sm + 2,
      paddingVertical: SPACING.xs + 2,
      gap: SPACING.xs + 2,
    },
    blurText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '600',
      color: colors.warningText,
    },
    blurBtn: {
      minHeight: 30,
      paddingHorizontal: SPACING.sm + 2,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.warning,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    blurKeepText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.warningText,
    },
    blurBtnRetake: {
      minHeight: 30,
      paddingHorizontal: SPACING.sm + 2,
      borderRadius: RADII.pill,
      backgroundColor: colors.warningStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    blurRetakeText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.onWarning,
    },
    imageBox: {
      width: '100%',
      aspectRatio: 1.586,
      backgroundColor: colors.paper,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
      ...shadows.card,
    },
    imageBoxActive: {
      borderWidth: 2,
      borderStyle: 'dashed',
      borderColor: colors.primary,
    },
    cardImage: {
      width: '100%',
      height: '100%',
    },
    cornerSidePill: {
      position: 'absolute',
      top: SPACING.sm,
      right: SPACING.sm,
      backgroundColor: colors.badgeBg,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
      borderRadius: RADII.pill,
    },
    cornerSideText: {
      color: colors.badgeText,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.5,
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
    emptyBox: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs + 2,
      backgroundColor: colors.card,
      paddingHorizontal: SPACING.lg,
    },
    emptyTitle: {
      fontSize: 15,
      fontWeight: '800',
      letterSpacing: 0.6,
      color: colors.textSecondary,
    },
    emptyTitleActive: {
      color: colors.primary,
    },
    emptyText: {
      fontSize: 13,
      color: colors.textMuted,
      fontWeight: '500',
      textAlign: 'center',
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
    note: {
      fontSize: 13,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 18,
    },
    controls: {
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.md,
      backgroundColor: colors.background,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      gap: SPACING.md,
    },
    enhanceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: SIZES.minTouchTarget,
      backgroundColor: colors.card,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: SPACING.lg,
    },
    switchLabel: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.text,
    },
    actions: {
      flexDirection: 'row',
      gap: SPACING.md,
    },
    actionButton: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs + 2,
      paddingHorizontal: SPACING.md,
    },
    discardButton: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
    },
    discardPressed: {
      backgroundColor: colors.border,
    },
    discardText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    saveButton: {
      backgroundColor: colors.primaryBg,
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
