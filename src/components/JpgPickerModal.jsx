import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import { deleteTempFileQuietly } from '../services/cryptoService';
import { decryptStoredFileToTemp } from '../services/storageService';

export function JpgPickerModal({ visible, document, onSelectPage, onClose }) {
  const insets = useSafeAreaInsets();
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const jpgFileNames = Array.isArray(document?.jpgFileNames) ? document.jpgFileNames : [];
  const totalPages = jpgFileNames.length;
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);
  const [previewUris, setPreviewUris] = useState({});
  const tempFilesRef = useRef([]);

  useEffect(() => {
    let cancelled = false;

    const cleanup = () => {
      tempFilesRef.current.forEach((uri) => deleteTempFileQuietly(uri));
      tempFilesRef.current = [];
    };

    if (!visible || !document || totalPages === 0) {
      cleanup();
      setPreviewUris({});
      return undefined;
    }

    (async () => {
      const nextMap = {};
      for (const jpgFileName of jpgFileNames) {
        if (cancelled) break;
        try {
          const tempUri = await decryptStoredFileToTemp(jpgFileName);
          if (cancelled) {
            deleteTempFileQuietly(tempUri);
            break;
          }
          tempFilesRef.current.push(tempUri);
          nextMap[jpgFileName] = tempUri;
          setPreviewUris((prev) => ({ ...prev, [jpgFileName]: tempUri }));
        } catch {
          nextMap[jpgFileName] = null;
        }
      }
    })();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [visible, document?.id, totalPages]);

  return (
    <Modal visible={visible && Boolean(document)} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { paddingBottom: bottomPadding }]}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.title} numberOfLines={1}>
                Share Page as JPG
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {document?.name || 'Choose a page'}
              </Text>
            </View>
            <Pressable
              style={({ pressed }) => [styles.closeButton, pressed && styles.closePressed]}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView style={styles.list} contentContainerStyle={styles.grid} showsVerticalScrollIndicator={false}>
            {jpgFileNames.map((jpgFileName, index) => {
              const pageNumber = index + 1;
              const uri = previewUris[jpgFileName] || null;
              return (
                <Pressable
                  key={jpgFileName}
                  style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}
                  onPress={() => onSelectPage(jpgFileName, pageNumber, totalPages)}
                  accessibilityRole="button"
                  accessibilityLabel={`Share page ${pageNumber} as JPG`}
                >
                  <View style={styles.thumbBox}>
                    {uri ? (
                      <Image source={{ uri }} style={styles.thumb} resizeMode="contain" />
                    ) : (
                      <ActivityIndicator size="small" color={colors.primary} />
                    )}
                  </View>
                  <Text style={styles.pageLabel}>Page {pageNumber}</Text>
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
      maxHeight: '78%',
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
      paddingBottom: SPACING.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerText: {
      flex: 1,
      marginRight: SPACING.md,
    },
    title: {
      fontSize: 18,
      fontWeight: '700',
      color: colors.text,
    },
    subtitle: {
      fontSize: 13,
      color: colors.textSecondary,
      marginTop: 2,
    },
    closeButton: {
      width: SIZES.minTouchTarget,
      height: SIZES.minTouchTarget,
      borderRadius: RADII.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closePressed: {
      backgroundColor: colors.background,
    },
    list: {
      flexGrow: 0,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      padding: SPACING.lg,
      gap: SPACING.md,
    },
    tile: {
      width: '47%',
      backgroundColor: colors.background,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.sm,
      alignItems: 'center',
      gap: SPACING.xs,
    },
    tilePressed: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    thumbBox: {
      width: '100%',
      height: 150,
      backgroundColor: colors.paper,
      borderRadius: RADII.sm,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
    },
    thumb: {
      width: '100%',
      height: '100%',
    },
    pageLabel: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.text,
    },
  });
