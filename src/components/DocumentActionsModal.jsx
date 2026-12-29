// DocumentActionsModal.jsx - Themed, dismissible bottom sheet for document actions (Rename, Move, Delete).

import { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';

function ActionRow({ icon, label, danger = false, onPress, colors, styles }) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        danger && styles.rowDanger,
        pressed && (danger ? styles.rowDangerPressed : styles.rowPressed),
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={[styles.iconCircle, danger && styles.iconCircleDanger]}>
        <Ionicons
          name={icon}
          size={20}
          color={danger ? colors.danger : colors.primary}
        />
      </View>
      <Text style={[styles.rowLabel, danger && styles.rowLabelDanger]}>{label}</Text>
      <Ionicons
        name="chevron-forward"
        size={18}
        color={danger ? colors.danger : colors.textMuted}
      />
    </Pressable>
  );
}

export function DocumentActionsModal({
  visible,
  document,
  onEditTools,
  onOpenOcrExport,
  onShareWithPassword,
  onManagePassword,
  onRename,
  onMove,
  onDelete,
  onClose,
}) {
  const insets = useSafeAreaInsets();
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);

  if (!document) {
    return null;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { paddingBottom: bottomPadding }]}
          onPress={(event) => event.stopPropagation?.()}
        >
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={2}>
              {document.name}
            </Text>
            <Pressable
              style={({ pressed }) => [styles.closeBtn, pressed && styles.rowPressed]}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close menu"
            >
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          {Array.isArray(document.jpgFileNames) && document.jpgFileNames.length > 0 ? (
            <ActionRow
              icon="scan-outline"
              label="Text, OCR & Export (Word, Excel, PPT)"
              onPress={() => onOpenOcrExport?.(document)}
              colors={colors}
              styles={styles}
            />
          ) : null}

          {Array.isArray(document.jpgFileNames) && document.jpgFileNames.length > 0 ? (
            <ActionRow
              icon="color-wand-outline"
              label="Edit tools (Sign, Annotate, Watermark, Redact)"
              onPress={() => onEditTools?.(document)}
              colors={colors}
              styles={styles}
            />
          ) : null}

          <ActionRow
            icon="shield-checkmark-outline"
            label="Share PDF with password (AES-256)"
            onPress={() => onShareWithPassword?.(document)}
            colors={colors}
            styles={styles}
          />

          <ActionRow
            icon={document.lockHash ? 'lock-open-outline' : 'lock-closed-outline'}
            label={document.lockHash ? 'Remove password' : 'Set password'}
            onPress={() => onManagePassword?.(document)}
            colors={colors}
            styles={styles}
          />

          <ActionRow
            icon="create-outline"
            label="Rename"
            onPress={() => onRename?.(document)}
            colors={colors}
            styles={styles}
          />
          <ActionRow
            icon="folder-outline"
            label="Move to folder"
            onPress={() => onMove?.(document)}
            colors={colors}
            styles={styles}
          />
          <ActionRow
            icon="trash-outline"
            label="Delete"
            danger
            onPress={() => onDelete?.(document)}
            colors={colors}
            styles={styles}
          />

          <Pressable
            style={({ pressed }) => [styles.cancelBtn, pressed && styles.cancelPressed]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Cancel"
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (colors, shadows) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: colors.overlay,
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: RADII.lg,
      borderTopRightRadius: RADII.lg,
      paddingTop: SPACING.md,
      paddingHorizontal: SPACING.lg,
      gap: SPACING.sm,
      borderTopWidth: 1,
      borderColor: colors.border,
      ...shadows.modal,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      paddingBottom: SPACING.xs,
    },
    title: {
      flex: 1,
      fontSize: 18,
      fontWeight: '700',
      color: colors.text,
    },
    closeBtn: {
      width: SIZES.minTouchTarget - 4,
      height: SIZES.minTouchTarget - 4,
      borderRadius: RADII.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      minHeight: 54,
      backgroundColor: colors.background,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: SPACING.md,
    },
    rowDanger: {
      borderColor: colors.dangerSoft,
    },
    rowPressed: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    rowDangerPressed: {
      backgroundColor: colors.dangerSoft,
      borderColor: colors.danger,
    },
    iconCircle: {
      width: 38,
      height: 38,
      borderRadius: RADII.pill,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconCircleDanger: {
      backgroundColor: colors.dangerSoft,
    },
    rowLabel: {
      flex: 1,
      fontSize: 15,
      fontWeight: '600',
      color: colors.text,
    },
    rowLabelDanger: {
      color: colors.danger,
    },
    cancelBtn: {
      marginTop: SPACING.xs,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelPressed: {
      backgroundColor: colors.border,
    },
    cancelText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.textSecondary,
    },
  });
