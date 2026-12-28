import { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';

function OptionRow({ icon, title, subtitle, onPress, colors, styles }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      <View style={styles.iconCircle}>
        <Ionicons name={icon} size={22} color={colors.primary} />
      </View>
      <View style={styles.optionText}>
        <Text style={styles.optionTitle}>{title}</Text>
        <Text style={styles.optionSubtitle}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

export function ScanMenuModal({
  visible,
  onSelectDocument,
  onSelectIdCard,
  onSelectPassport,
  onSelectGallery,
  onSelectQr,
  onClose,
}) {
  const insets = useSafeAreaInsets();
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { paddingBottom: bottomPadding }]}
          onPress={(event) => event.stopPropagation?.()}
        >
          <View style={styles.header}>
            <Text style={styles.title}>Scan</Text>
            <Pressable
              style={({ pressed }) => [styles.closeBtn, pressed && styles.optionPressed]}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close scan menu"
            >
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          <OptionRow
            icon="document-text-outline"
            title="Document"
            subtitle="Scan up to 20 pages with auto edge crop"
            onPress={onSelectDocument}
            colors={colors}
            styles={styles}
          />
          <OptionRow
            icon="card-outline"
            title="ID card (CNIC)"
            subtitle="Front and back on one A4 page (85.6 × 54 mm)"
            onPress={onSelectIdCard}
            colors={colors}
            styles={styles}
          />
          <OptionRow
            icon="book-outline"
            title="Passport"
            subtitle="Open photo page on A4 (125 × 88 mm)"
            onPress={onSelectPassport}
            colors={colors}
            styles={styles}
          />
          <OptionRow
            icon="images-outline"
            title="From gallery"
            subtitle="Import up to 20 photos from your phone"
            onPress={onSelectGallery}
            colors={colors}
            styles={styles}
          />
          {onSelectQr ? (
            <OptionRow
              icon="qr-code-outline"
              title="QR code"
              subtitle="Scan a QR code with camera or gallery"
              onPress={onSelectQr}
              colors={colors}
              styles={styles}
            />
          ) : null}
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
      paddingBottom: SPACING.xs,
    },
    title: {
      fontSize: 20,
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
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      minHeight: 62,
      backgroundColor: colors.background,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: SPACING.md,
    },
    optionPressed: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    iconCircle: {
      width: 42,
      height: 42,
      borderRadius: RADII.pill,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    optionText: {
      flex: 1,
    },
    optionTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.text,
    },
    optionSubtitle: {
      fontSize: 12,
      color: colors.textSecondary,
      marginTop: 1,
    },
  });
