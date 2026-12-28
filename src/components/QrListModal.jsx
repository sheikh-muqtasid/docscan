import { useMemo } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import { parseQrContent } from '../services/qrService';

export function QrListModal({ visible, codes = [], title = 'Multiple QR Codes Found', onSelect, onClose }) {
  const insets = useSafeAreaInsets();
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { paddingBottom: bottomPadding }]}>
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <Pressable
              style={({ pressed }) => [styles.closeBtn, pressed && styles.rowPressed]}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          <Text style={styles.subtitle}>Tap a QR code to inspect it:</Text>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {codes.map((raw, index) => {
              const parsed = parseQrContent(raw);
              const preview =
                parsed.type === 'wifi'
                  ? `WiFi: ${parsed.wifi?.ssid || 'Network'} (password hidden)`
                  : parsed.type === 'payment'
                    ? 'Payment QR (open to view details)'
                    : parsed.type === 'contact'
                      ? parsed.contact?.name || 'Contact'
                      : raw.slice(0, 120);

              return (
                <Pressable
                  key={`qr-${index}-${raw.length}`}
                  style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                  onPress={() => onSelect?.(raw)}
                  accessibilityRole="button"
                  accessibilityLabel={`QR code ${index + 1}, ${parsed.label}`}
                >
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{parsed.label}</Text>
                  </View>
                  <Text style={styles.previewText} numberOfLines={2}>
                    {preview}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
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
      maxHeight: '75%',
      paddingTop: SPACING.md,
      borderTopWidth: 1,
      borderColor: colors.border,
      ...shadows.modal,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.lg,
      paddingBottom: SPACING.xs,
    },
    title: {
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
    subtitle: {
      fontSize: 13,
      color: colors.textSecondary,
      paddingHorizontal: SPACING.lg,
      paddingBottom: SPACING.md,
    },
    list: {
      paddingHorizontal: SPACING.lg,
    },
    row: {
      backgroundColor: colors.background,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.md,
      marginBottom: SPACING.sm,
      gap: 6,
    },
    rowPressed: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    badge: {
      alignSelf: 'flex-start',
      backgroundColor: colors.primarySoft,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: RADII.pill,
    },
    badgeText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primary,
    },
    previewText: {
      fontSize: 13,
      color: colors.text,
      lineHeight: 18,
    },
  });
