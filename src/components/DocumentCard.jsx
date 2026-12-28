import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import { formatDateTime, formatFileSize, formatPageCount } from '../utils/format';

export function DocumentCard({
  document,
  folderName = null,
  onPress,
  onShare,
  onShareJpg,
  onEditPages,
  onPrint,
  onOpenQr,
  onMore,
}) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const formattedDate = formatDateTime(document.createdAt);
  const formattedPages = formatPageCount(document.pageCount);
  const formattedSize = formatFileSize(document.size);
  const hasJpgs = Array.isArray(document.jpgFileNames) && document.jpgFileNames.length > 0;
  const qrCodes = Array.isArray(document.qrCodes) ? document.qrCodes : [];

  return (
    <View style={styles.card}>
      <Pressable
        style={({ pressed }) => [styles.mainRow, pressed && styles.cardPressed]}
        onPress={() => onPress(document)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${document.name}`}
      >
        <View style={styles.iconContainer}>
          <Ionicons name="document-text" size={24} color={colors.danger} />
        </View>

        <View style={styles.content}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            {document.lockHash ? (
              <Ionicons name="lock-closed" size={14} color={colors.primary} />
            ) : null}
            <Text style={[styles.title, { flex: 1 }]} numberOfLines={1}>
              {document.name}
            </Text>
          </View>
          <Text style={styles.meta} numberOfLines={1}>
            {formattedDate}
          </Text>
          <View style={styles.statsRow}>
            <Text style={styles.statText}>{formattedPages}</Text>
            <Text style={styles.dot}>•</Text>
            <Text style={styles.statText}>{formattedSize}</Text>
            {folderName ? (
              <>
                <Text style={styles.dot}>•</Text>
                <Ionicons name="folder-outline" size={11} color={colors.primary} />
                <Text style={styles.folderTag} numberOfLines={1}>
                  {folderName}
                </Text>
              </>
            ) : null}
          </View>
          {qrCodes.length > 0 ? (
            <Pressable
              style={({ pressed }) => [styles.qrChip, pressed && styles.sharePressed]}
              onPress={(event) => {
                event.stopPropagation?.();
                onOpenQr?.(qrCodes);
              }}
              accessibilityRole="button"
              accessibilityLabel="Open QR code found in document"
            >
              <Ionicons name="qr-code-outline" size={12} color={colors.primary} />
              <Text style={styles.qrChipText}>
                {qrCodes.length > 1 ? `QR found (${qrCodes.length})` : 'QR found'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </Pressable>

      <View style={styles.actionsRow}>
        <Pressable
          style={({ pressed }) => [styles.actionButton, pressed && styles.sharePressed]}
          onPress={() => onShare(document)}
          accessibilityRole="button"
          accessibilityLabel={`Share ${document.name} as PDF`}
        >
          <Ionicons name="share-social-outline" size={18} color={colors.primary} />
          <Text style={styles.actionText}>PDF</Text>
        </Pressable>

        {hasJpgs ? (
          <Pressable
            style={({ pressed }) => [styles.actionButton, pressed && styles.sharePressed]}
            onPress={() => onShareJpg(document)}
            accessibilityRole="button"
            accessibilityLabel={`Share ${document.name} as JPG`}
          >
            <Ionicons name="image-outline" size={18} color={colors.primary} />
            <Text style={styles.actionText}>JPG</Text>
          </Pressable>
        ) : null}

        {hasJpgs ? (
          <Pressable
            style={({ pressed }) => [styles.actionButton, pressed && styles.sharePressed]}
            onPress={() => onEditPages?.(document)}
            accessibilityRole="button"
            accessibilityLabel={`Edit pages for ${document.name}`}
          >
            <Ionicons name="grid-outline" size={18} color={colors.primary} />
            <Text style={styles.actionText} numberOfLines={1}>
              Edit pages
            </Text>
          </Pressable>
        ) : null}

        <Pressable
          style={({ pressed }) => [styles.actionButton, pressed && styles.sharePressed]}
          onPress={() => onPrint(document)}
          accessibilityRole="button"
          accessibilityLabel={`Print ${document.name}`}
        >
          <Ionicons name="print-outline" size={18} color={colors.primary} />
          <Text style={styles.actionText}>Print</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.actionButton, pressed && styles.sharePressed]}
          onPress={() => onMore?.(document)}
          accessibilityRole="button"
          accessibilityLabel={`More options for ${document.name}`}
        >
          <Ionicons name="ellipsis-horizontal" size={18} color={colors.textSecondary} />
          <Text style={styles.moreText}>More</Text>
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (colors, shadows) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      marginBottom: SPACING.md,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
      ...shadows.card,
    },
    mainRow: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: SPACING.md,
      minHeight: 72,
    },
    cardPressed: {
      backgroundColor: colors.primarySoft,
    },
    iconContainer: {
      width: 46,
      height: 46,
      borderRadius: RADII.md,
      backgroundColor: colors.dangerSoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: SPACING.md,
    },
    content: {
      flex: 1,
      justifyContent: 'center',
    },
    title: {
      fontSize: 16,
      fontWeight: '600',
      color: colors.text,
      marginBottom: 2,
    },
    meta: {
      fontSize: 13,
      color: colors.textSecondary,
      marginBottom: 2,
    },
    statsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    statText: {
      fontSize: 12,
      color: colors.textMuted,
      fontWeight: '500',
    },
    folderTag: {
      fontSize: 11,
      color: colors.primary,
      fontWeight: '600',
      maxWidth: 110,
    },
    qrChip: {
      alignSelf: 'flex-start',
      marginTop: 5,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: RADII.pill,
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    qrChipText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primary,
    },
    dot: {
      fontSize: 12,
      color: colors.textMuted,
      marginHorizontal: 3,
    },
    actionsRow: {
      flexDirection: 'row',
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.background,
    },
    actionButton: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
      paddingHorizontal: 2,
      paddingVertical: 4,
    },
    actionText: {
      fontSize: 10,
      fontWeight: '600',
      color: colors.primary,
    },
    moreText: {
      fontSize: 10,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    sharePressed: {
      backgroundColor: colors.primarySoft,
    },
  });
