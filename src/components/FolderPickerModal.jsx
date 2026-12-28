import { useMemo } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';

export function FolderPickerModal({
  visible,
  title = 'Move to Folder',
  folders = [],
  selectedFolderId = null,
  onSelectFolder,
  onCreateFolder,
  onClose,
}) {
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

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            <Pressable
              style={({ pressed }) => [
                styles.row,
                selectedFolderId === null && styles.rowSelected,
                pressed && styles.rowPressed,
              ]}
              onPress={() => onSelectFolder?.(null)}
              accessibilityRole="button"
              accessibilityLabel="No folder (Unfiled)"
            >
              <Ionicons
                name="albums-outline"
                size={20}
                color={selectedFolderId === null ? colors.primary : colors.textSecondary}
              />
              <Text style={[styles.rowText, selectedFolderId === null && styles.rowTextSelected]}>
                Unfiled (No folder)
              </Text>
              {selectedFolderId === null ? (
                <Ionicons name="checkmark" size={20} color={colors.primary} />
              ) : null}
            </Pressable>

            {folders.map((folder) => {
              const isSelected = folder.id === selectedFolderId;
              return (
                <Pressable
                  key={folder.id}
                  style={({ pressed }) => [
                    styles.row,
                    isSelected && styles.rowSelected,
                    pressed && styles.rowPressed,
                  ]}
                  onPress={() => onSelectFolder?.(folder.id)}
                  accessibilityRole="button"
                  accessibilityLabel={folder.name}
                >
                  <Ionicons
                    name="folder-outline"
                    size={20}
                    color={isSelected ? colors.primary : colors.textSecondary}
                  />
                  <Text style={[styles.rowText, isSelected && styles.rowTextSelected]} numberOfLines={1}>
                    {folder.name}
                  </Text>
                  {isSelected ? <Ionicons name="checkmark" size={20} color={colors.primary} /> : null}
                </Pressable>
              );
            })}

            {onCreateFolder ? (
              <Pressable
                style={({ pressed }) => [styles.createRow, pressed && styles.rowPressed]}
                onPress={onCreateFolder}
                accessibilityRole="button"
                accessibilityLabel="Create new folder"
              >
                <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
                <Text style={styles.createText}>Create new folder</Text>
              </Pressable>
            ) : null}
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
      maxHeight: '72%',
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
    list: {
      paddingHorizontal: SPACING.md,
      paddingTop: SPACING.sm,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      minHeight: SIZES.minTouchTarget,
      paddingHorizontal: SPACING.md,
      borderRadius: RADII.md,
      marginBottom: 4,
    },
    rowSelected: {
      backgroundColor: colors.primarySoft,
    },
    rowPressed: {
      backgroundColor: colors.background,
    },
    rowText: {
      flex: 1,
      fontSize: 15,
      fontWeight: '500',
      color: colors.text,
    },
    rowTextSelected: {
      color: colors.primary,
      fontWeight: '700',
    },
    createRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      minHeight: SIZES.minTouchTarget,
      paddingHorizontal: SPACING.md,
      borderRadius: RADII.md,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      marginTop: SPACING.xs,
    },
    createText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.primary,
    },
  });
