import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import { DEFAULT_CORNERS } from '../services/cropService';

const CORNER_KEYS = ['tl', 'tr', 'br', 'bl'];
const HANDLE_SIZE = 44;
const DOT_SIZE = 22;
const MIN_GAP = 0.06;

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function cloneCorners(corners) {
  const base = corners || DEFAULT_CORNERS;
  return {
    tl: { x: base.tl.x, y: base.tl.y },
    tr: { x: base.tr.x, y: base.tr.y },
    br: { x: base.br.x, y: base.br.y },
    bl: { x: base.bl.x, y: base.bl.y },
  };
}

function fitRect(containerW, containerH, imageW, imageH) {
  if (containerW <= 0 || containerH <= 0 || imageW <= 0 || imageH <= 0) {
    return { x: 0, y: 0, w: 0, h: 0 };
  }
  const scale = Math.min(containerW / imageW, containerH / imageH);
  const w = imageW * scale;
  const h = imageH * scale;
  return { x: (containerW - w) / 2, y: (containerH - h) / 2, w, h };
}

function EdgeLine({ a, b, styles }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const midX = (a.x + b.x) / 2;
  const midY = (a.y + b.y) / 2;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.edgeLine,
        {
          width: length,
          left: midX - length / 2,
          top: midY - 1.5,
          transform: [{ rotate: `${angle}rad` }],
        },
      ]}
    />
  );
}

function CornerHandle({ point, label, onStart, onMove, styles }) {
  const startRef = useRef({ x: 0, y: 0 });
  const onStartRef = useRef(onStart);
  const onMoveRef = useRef(onMove);
  onStartRef.current = onStart;
  onMoveRef.current = onMove;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          startRef.current = onStartRef.current();
        },
        onPanResponderMove: (_, gestureState) => {
          onMoveRef.current(startRef.current, gestureState.dx, gestureState.dy);
        },
      }),
    []
  );

  return (
    <View
      {...panResponder.panHandlers}
      style={[
        styles.handleTouch,
        { left: point.x - HANDLE_SIZE / 2, top: point.y - HANDLE_SIZE / 2 },
      ]}
      accessibilityRole="adjustable"
      accessibilityLabel={`${label} crop corner`}
    >
      <View style={styles.handleDot} />
    </View>
  );
}

export function CropModal({ visible, imageUri, initialCorners, onApply, onCancel }) {
  const insets = useSafeAreaInsets();
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const [corners, setCorners] = useState(() => cloneCorners(initialCorners));
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const cornersRef = useRef(corners);
  cornersRef.current = corners;

  useEffect(() => {
    if (!visible) return;
    setCorners(cloneCorners(initialCorners));
    if (imageUri) {
      Image.getSize(
        imageUri,
        (w, h) => {
          if (w > 0 && h > 0) setImageSize({ width: w, height: h });
        },
        () => setImageSize({ width: 3, height: 4 })
      );
    }
  }, [visible, imageUri, initialCorners]);

  const rect = fitRect(stageSize.width, stageSize.height, imageSize.width, imageSize.height);
  const rectRef = useRef(rect);
  rectRef.current = rect;

  const pointsPx = {
    tl: { x: rect.x + corners.tl.x * rect.w, y: rect.y + corners.tl.y * rect.h },
    tr: { x: rect.x + corners.tr.x * rect.w, y: rect.y + corners.tr.y * rect.h },
    br: { x: rect.x + corners.br.x * rect.w, y: rect.y + corners.br.y * rect.h },
    bl: { x: rect.x + corners.bl.x * rect.w, y: rect.y + corners.bl.y * rect.h },
  };

  const moveCorner = (key, startNorm, dx, dy) => {
    const r = rectRef.current;
    if (r.w <= 0 || r.h <= 0) return;
    const nx = clamp01(startNorm.x + dx / r.w);
    const ny = clamp01(startNorm.y + dy / r.h);

    setCorners((prev) => {
      const next = cloneCorners(prev);
      if (key === 'tl') {
        next.tl.x = Math.min(nx, next.tr.x - MIN_GAP);
        next.tl.y = Math.min(ny, next.bl.y - MIN_GAP);
      } else if (key === 'tr') {
        next.tr.x = Math.max(nx, next.tl.x + MIN_GAP);
        next.tr.y = Math.min(ny, next.br.y - MIN_GAP);
      } else if (key === 'br') {
        next.br.x = Math.max(nx, next.bl.x + MIN_GAP);
        next.br.y = Math.max(ny, next.tr.y + MIN_GAP);
      } else if (key === 'bl') {
        next.bl.x = Math.min(nx, next.br.x - MIN_GAP);
        next.bl.y = Math.max(ny, next.tl.y + MIN_GAP);
      }
      return next;
    });
  };

  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);
  const labels = { tl: 'Top left', tr: 'Top right', br: 'Bottom right', bl: 'Bottom left' };

  return (
    <Modal visible={visible} animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
      <View style={[styles.screen, { paddingTop: topPadding }]}>
        <View style={styles.header}>
          <Pressable
            style={({ pressed }) => [styles.headerButton, pressed && styles.headerPressed]}
            onPress={onCancel}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>Re-crop Page</Text>
          <Pressable
            style={({ pressed }) => [styles.resetButton, pressed && styles.headerPressed]}
            onPress={() => setCorners(cloneCorners(DEFAULT_CORNERS))}
            accessibilityRole="button"
            accessibilityLabel="Reset crop corners"
          >
            <Text style={styles.resetText}>Reset</Text>
          </Pressable>
        </View>

        <Text style={styles.hint}>Drag the four corners around the page edges</Text>

        <View
          style={styles.stage}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            setStageSize({ width, height });
          }}
        >
          {imageUri && rect.w > 0 && rect.h > 0 ? (
            <>
              <Image
                source={{ uri: imageUri }}
                style={[styles.image, { left: rect.x, top: rect.y, width: rect.w, height: rect.h }]}
                resizeMode="stretch"
              />
              <EdgeLine a={pointsPx.tl} b={pointsPx.tr} styles={styles} />
              <EdgeLine a={pointsPx.tr} b={pointsPx.br} styles={styles} />
              <EdgeLine a={pointsPx.br} b={pointsPx.bl} styles={styles} />
              <EdgeLine a={pointsPx.bl} b={pointsPx.tl} styles={styles} />
              {CORNER_KEYS.map((key) => (
                <CornerHandle
                  key={key}
                  point={pointsPx[key]}
                  label={labels[key]}
                  onStart={() => cornersRef.current[key]}
                  onMove={(startNorm, dx, dy) => moveCorner(key, startNorm, dx, dy)}
                  styles={styles}
                />
              ))}
            </>
          ) : null}
        </View>

        <View style={[styles.footer, { paddingBottom: bottomPadding }]}>
          <Pressable
            style={({ pressed }) => [styles.button, styles.cancelButton, pressed && styles.headerPressed]}
            onPress={onCancel}
            accessibilityRole="button"
            accessibilityLabel="Cancel crop"
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.button, styles.applyButton, pressed && styles.applyPressed]}
            onPress={() => onApply(cornersRef.current)}
            accessibilityRole="button"
            accessibilityLabel="Apply crop"
          >
            <Text style={styles.applyText}>Apply crop</Text>
          </Pressable>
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
    headerButton: {
      width: SIZES.minTouchTarget,
      height: SIZES.minTouchTarget,
      borderRadius: RADII.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerPressed: {
      backgroundColor: colors.border,
    },
    title: {
      fontSize: 19,
      fontWeight: '700',
      color: colors.text,
    },
    resetButton: {
      minHeight: 36,
      paddingHorizontal: SPACING.md,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    resetText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    hint: {
      textAlign: 'center',
      fontSize: 13,
      color: colors.textSecondary,
      paddingVertical: SPACING.sm,
      paddingHorizontal: SPACING.lg,
    },
    stage: {
      flex: 1,
      marginHorizontal: SPACING.lg,
      marginVertical: SPACING.sm,
      position: 'relative',
    },
    image: {
      position: 'absolute',
      borderRadius: RADII.sm,
      backgroundColor: colors.paper,
    },
    edgeLine: {
      position: 'absolute',
      height: 3,
      backgroundColor: colors.primary,
    },
    handleTouch: {
      position: 'absolute',
      width: HANDLE_SIZE,
      height: HANDLE_SIZE,
      alignItems: 'center',
      justifyContent: 'center',
    },
    handleDot: {
      width: DOT_SIZE,
      height: DOT_SIZE,
      borderRadius: DOT_SIZE / 2,
      backgroundColor: colors.primaryBg,
      borderWidth: 3,
      borderColor: colors.onPrimary,
      ...shadows.button,
    },
    footer: {
      flexDirection: 'row',
      gap: SPACING.md,
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.md,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.background,
    },
    button: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelButton: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cancelText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    applyButton: {
      backgroundColor: colors.primaryBg,
      ...shadows.button,
    },
    applyPressed: {
      backgroundColor: colors.primaryPressed,
    },
    applyText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.onPrimary,
    },
  });
