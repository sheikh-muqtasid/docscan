import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';

export function ScanButton({ onPress, onQrPress, disabled, loading }) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);

  return (
    <View style={styles.wrapper}>
      <View style={styles.row}>
        <Pressable
          style={({ pressed }) => [
            styles.button,
            styles.scanBtn,
            pressed && !disabled && styles.buttonPressed,
            disabled && styles.buttonDisabled,
          ]}
          onPress={onPress}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Scan"
          accessibilityState={{ disabled, busy: loading }}
        >
          {loading ? (
            <ActivityIndicator size="small" color={colors.onPrimary} style={styles.icon} />
          ) : (
            <Ionicons name="scan-outline" size={22} color={colors.onPrimary} style={styles.icon} />
          )}
          <Text style={styles.label}>Scan</Text>
        </Pressable>

        {onQrPress ? (
          <Pressable
            style={({ pressed }) => [
              styles.button,
              styles.qrBtn,
              pressed && !disabled && styles.qrPressed,
              disabled && styles.qrDisabled,
            ]}
            onPress={onQrPress}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel="QR Scan"
          >
            <Ionicons name="qr-code-outline" size={20} color={colors.primary} style={styles.icon} />
            <Text style={styles.qrLabel} numberOfLines={1}>
              QR Scan
            </Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.helperText}>Document, CNIC, Passport, Gallery, or QR Code</Text>
    </View>
  );
}

const createStyles = (colors, shadows) =>
  StyleSheet.create({
    wrapper: {
      paddingTop: SPACING.md,
    },
    row: {
      flexDirection: 'row',
      gap: SPACING.md,
    },
    button: {
      minHeight: SIZES.primaryButtonHeight,
      borderRadius: RADII.lg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.md,
    },
    scanBtn: {
      flex: 1.35,
      backgroundColor: colors.primaryBg,
      ...shadows.button,
    },
    buttonPressed: {
      backgroundColor: colors.primaryPressed,
    },
    buttonDisabled: {
      backgroundColor: colors.primaryDisabled,
      shadowOpacity: 0,
      elevation: 0,
    },
    qrBtn: {
      flex: 1,
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    qrPressed: {
      opacity: 0.78,
    },
    qrDisabled: {
      opacity: 0.5,
    },
    icon: {
      marginRight: SPACING.xs + 2,
    },
    label: {
      fontSize: 17,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    qrLabel: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.primary,
    },
    helperText: {
      marginTop: SPACING.xs + 2,
      fontSize: 12,
      color: colors.textMuted,
      textAlign: 'center',
    },
  });
