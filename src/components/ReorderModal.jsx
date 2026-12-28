// ReorderModal.jsx - Drag-to-reorder page list with Move up / Move down buttons as a simple alternative.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII, SHADOWS, SIZES, SPACING } from '../constants/theme';

const ROW_HEIGHT = 84;
const ROW_GAP = 10;
const STEP_HEIGHT = ROW_HEIGHT + ROW_GAP;

function DraggableRow({
  item,
  index,
  total,
  previewUri,
  isDragging,
  dragOffsetY,
  onDragStart,
  onDragMove,
  onDragEnd,
  onMoveUp,
  onMoveDown,
}) {
  const indexRef = useRef(index);
  indexRef.current = index;
  const onStartRef = useRef(onDragStart);
  const onMoveRef = useRef(onDragMove);
  const onEndRef = useRef(onDragEnd);
  onStartRef.current = onDragStart;
  onMoveRef.current = onDragMove;
  onEndRef.current = onDragEnd;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          onStartRef.current(indexRef.current);
        },
        onPanResponderMove: (_, gestureState) => {
          onMoveRef.current(indexRef.current, gestureState.dy);
        },
        onPanResponderRelease: (_, gestureState) => {
          onEndRef.current(indexRef.current, gestureState.dy);
        },
        onPanResponderTerminate: () => {
          onEndRef.current(indexRef.current, 0);
        },
      }),
    []
  );

  const rotation = item.rotation ?? 0;

  return (
    <View
      style={[
        styles.row,
        isDragging && styles.rowDragging,
        isDragging && { transform: [{ translateY: dragOffsetY }], zIndex: 20 },
      ]}
    >
      <View
        {...panResponder.panHandlers}
        style={styles.dragHandle}
        accessibilityRole="adjustable"
        accessibilityLabel={`Drag page ${index + 1} to reorder`}
      >
        <Ionicons name="reorder-three-outline" size={26} color={COLORS.textSecondary} />
      </View>

      <View style={styles.thumbBox}>
        {previewUri ? (
          <Image
            source={{ uri: previewUri }}
            style={[styles.thumb, rotation !== 0 && { transform: [{ rotate: `${rotation}deg` }] }]}
            resizeMode="contain"
          />
        ) : (
          <Ionicons name="document-outline" size={24} color={COLORS.textMuted} />
        )}
      </View>

      <Text style={styles.pageLabel}>Page {index + 1}</Text>

      <View style={styles.arrows}>
        <Pressable
          style={({ pressed }) => [
            styles.arrowBtn,
            pressed && index > 0 && styles.arrowPressed,
            index === 0 && styles.arrowDisabled,
          ]}
          onPress={onMoveUp}
          disabled={index === 0}
          accessibilityRole="button"
          accessibilityLabel={`Move page ${index + 1} up`}
        >
          <Ionicons name="arrow-up" size={18} color={COLORS.text} />
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.arrowBtn,
            pressed && index < total - 1 && styles.arrowPressed,
            index === total - 1 && styles.arrowDisabled,
          ]}
          onPress={onMoveDown}
          disabled={index === total - 1}
          accessibilityRole="button"
          accessibilityLabel={`Move page ${index + 1} down`}
        >
          <Ionicons name="arrow-down" size={18} color={COLORS.text} />
        </Pressable>
      </View>
    </View>
  );
}

export function ReorderModal({ visible, pages, previewUris, onApply, onClose }) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState([]);
  const [draggingIndex, setDraggingIndex] = useState(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const draggingIndexRef = useRef(null);

  const uriById = useMemo(() => {
    const map = {};
    pages.forEach((p, idx) => {
      map[p.id] = previewUris[idx] || p.originalUri;
    });
    return map;
  }, [pages, previewUris]);

  useEffect(() => {
    if (visible) {
      setDraft([...pages]);
      setDraggingIndex(null);
      setDragOffsetY(0);
    }
  }, [visible, pages]);

  const swapItems = (fromIndex, toIndex) => {
    setDraft((prev) => {
      if (toIndex < 0 || toIndex >= prev.length || fromIndex === toIndex) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  const handleDragStart = (index) => {
    draggingIndexRef.current = index;
    setDraggingIndex(index);
    setDragOffsetY(0);
  };

  const handleDragMove = (index, dy) => {
    if (draggingIndexRef.current !== index) {
      return;
    }
    setDragOffsetY(dy);
  };

  const handleDragEnd = (fromIndex, dy) => {
    const deltaSlots = Math.round(dy / STEP_HEIGHT);
    const toIndex = Math.max(0, Math.min(draft.length - 1, fromIndex + deltaSlots));
    draggingIndexRef.current = null;
    setDraggingIndex(null);
    setDragOffsetY(0);
    if (toIndex !== fromIndex) {
      swapItems(fromIndex, toIndex);
    }
  };

  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: topPadding }]}>
        <View style={styles.header}>
          <Pressable
            style={({ pressed }) => [styles.headerBtn, pressed && styles.headerPressed]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={22} color={COLORS.text} />
          </Pressable>
          <Text style={styles.title}>Reorder Pages</Text>
          <Pressable
            style={({ pressed }) => [styles.doneBtn, pressed && styles.donePressed]}
            onPress={() => onApply?.(draft)}
            accessibilityRole="button"
            accessibilityLabel="Done reordering"
          >
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        </View>

        <Text style={styles.hint}>Drag the handle to move a page, or use the arrows</Text>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomPadding }]}
          scrollEnabled={draggingIndex === null}
          showsVerticalScrollIndicator={false}
        >
          {draft.map((item, index) => (
            <DraggableRow
              key={item.id || `${item.originalUri}-${index}`}
              item={item}
              index={index}
              total={draft.length}
              previewUri={uriById[item.id] || item.originalUri}
              isDragging={draggingIndex === index}
              dragOffsetY={draggingIndex === index ? dragOffsetY : 0}
              onDragStart={handleDragStart}
              onDragMove={handleDragMove}
              onDragEnd={handleDragEnd}
              onMoveUp={() => swapItems(index, index - 1)}
              onMoveDown={() => swapItems(index, index + 1)}
            />
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerBtn: {
    width: SIZES.minTouchTarget,
    height: SIZES.minTouchTarget,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerPressed: {
    backgroundColor: COLORS.border,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    color: COLORS.text,
  },
  doneBtn: {
    minHeight: 38,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donePressed: {
    backgroundColor: COLORS.primaryPressed,
  },
  doneText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.card,
  },
  hint: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingVertical: SPACING.sm,
  },
  scroll: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xs,
    gap: ROW_GAP,
  },
  row: {
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.sm,
    gap: SPACING.sm,
    ...SHADOWS.card,
  },
  rowDragging: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
    elevation: 8,
    shadowOpacity: 0.2,
  },
  dragHandle: {
    width: 40,
    height: ROW_HEIGHT - 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbBox: {
    width: 56,
    height: 68,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.background,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  pageLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.text,
  },
  arrows: {
    flexDirection: 'row',
    gap: 6,
  },
  arrowBtn: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowPressed: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  arrowDisabled: {
    opacity: 0.35,
  },
});
