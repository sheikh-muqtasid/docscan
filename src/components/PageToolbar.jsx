import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';

function ToolButton({ icon, label, color, onPress, disabled = false, danger = false, accessibilityLabel, styles }) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.toolButton,
        pressed && !disabled && (danger ? styles.dangerPressed : styles.toolPressed),
        disabled && styles.toolDisabled,
      ]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled }}
    >
      <Ionicons name={icon} size={18} color={color} />
      <Text style={[styles.toolText, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function PageToolbar({
  canMoveUp,
  canMoveDown,
  disabled = false,
  onRotate,
  onCrop,
  onRetake,
  onMoveUp,
  onMoveDown,
  onDelete,
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.row}>
      <ToolButton icon="refresh-outline" label="Rotate" color={colors.primary} onPress={onRotate} disabled={disabled} accessibilityLabel="Rotate 90 degrees" styles={styles} />
      <ToolButton icon="crop-outline" label="Re-crop" color={colors.primary} onPress={onCrop} disabled={disabled} accessibilityLabel="Re-crop with four corners" styles={styles} />
      <ToolButton icon="camera-outline" label="Retake" color={colors.text} onPress={onRetake} disabled={disabled} accessibilityLabel="Retake this page" styles={styles} />
      <ToolButton icon="arrow-up-outline" label="Up" color={colors.text} onPress={onMoveUp} disabled={disabled || !canMoveUp} accessibilityLabel="Move page up" styles={styles} />
      <ToolButton icon="arrow-down-outline" label="Down" color={colors.text} onPress={onMoveDown} disabled={disabled || !canMoveDown} accessibilityLabel="Move page down" styles={styles} />
      <ToolButton icon="trash-outline" label="Delete" color={colors.danger} onPress={onDelete} disabled={disabled} danger accessibilityLabel="Delete page" styles={styles} />
    </View>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: SPACING.xs + 1,
    },
    toolButton: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      backgroundColor: colors.card,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: SPACING.xs,
      paddingHorizontal: 2,
      gap: 2,
    },
    toolPressed: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    dangerPressed: {
      backgroundColor: colors.dangerSoft,
      borderColor: colors.danger,
    },
    toolDisabled: {
      opacity: 0.35,
    },
    toolText: {
      fontSize: 10,
      fontWeight: '600',
    },
  });
