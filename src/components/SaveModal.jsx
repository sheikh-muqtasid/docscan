import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import {
  DEFAULT_FILE_SIZE,
  DEFAULT_PAGE_SIZE,
  FILE_SIZE_PRESETS,
  PAGE_SIZE_OPTIONS,
  estimatePdfSizeBytes,
} from '../services/pdfService';
import { formatFileSize, formatPageCount } from '../utils/format';

export function SaveModal({
  visible,
  defaultName,
  pageCount,
  isSaving,
  showPageSizeOption = true,
  initialPageSizeMode = DEFAULT_PAGE_SIZE,
  folders = [],
  initialFolderId = null,
  previewBase64Lengths = [],
  onSave,
  onDiscard,
  onOpenFolderPicker,
  selectedFolderId = null,
  secondaryLabel = 'Discard',
}) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const [name, setName] = useState(defaultName);
  const [fileSizePreset, setFileSizePreset] = useState(DEFAULT_FILE_SIZE);
  const [pageSizeMode, setPageSizeMode] = useState(initialPageSizeMode || DEFAULT_PAGE_SIZE);

  useEffect(() => {
    if (visible) {
      setName(defaultName);
      setFileSizePreset(DEFAULT_FILE_SIZE);
      setPageSizeMode(initialPageSizeMode || DEFAULT_PAGE_SIZE);
    }
  }, [visible, defaultName, initialPageSizeMode]);

  const activeFolderId = selectedFolderId !== undefined ? selectedFolderId : initialFolderId;
  const activeFolder = folders.find((f) => f.id === activeFolderId) || null;
  const estBytes = estimatePdfSizeBytes({
    pageCount: Math.max(1, pageCount),
    presetId: fileSizePreset,
    previewBase64Lengths,
  });

  const handleSave = () => {
    onSave?.({ name, fileSizePreset, pageSizeMode, folderId: activeFolderId });
  };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onDiscard}>
      <KeyboardAvoidingView style={styles.keyboardContainer} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" bounces={false}>
          <View style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
              <Pressable
                onPress={onDiscard}
                disabled={isSaving}
                style={({ pressed }) => [{ padding: 6, marginLeft: -6, borderRadius: RADII.pill }, pressed && styles.chipPressed]}
                accessibilityRole="button"
                accessibilityLabel="Back"
              >
                <Ionicons name="arrow-back" size={22} color={colors.text} />
              </Pressable>
              <Text style={[styles.title, { flex: 1, textAlign: 'center', marginBottom: 0 }]}>Save Document</Text>
              <View style={{ width: 34 }} />
            </View>
            <Text style={styles.subtitle}>
              {pageCount > 0 ? `${formatPageCount(pageCount)} ready as PDF` : 'Your PDF is ready'}
            </Text>

            <Text style={styles.label}>Document name</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder={defaultName}
              placeholderTextColor={colors.textMuted}
              returnKeyType="done"
              onSubmitEditing={handleSave}
              editable={!isSaving}
              maxLength={100}
              accessibilityLabel="Document name"
            />

            {onOpenFolderPicker ? (
              <>
                <Text style={styles.label}>Folder</Text>
                <Pressable
                  style={({ pressed }) => [styles.folderRow, pressed && styles.chipPressed]}
                  onPress={onOpenFolderPicker}
                  disabled={isSaving}
                  accessibilityRole="button"
                  accessibilityLabel="Choose folder"
                >
                  <Ionicons
                    name={activeFolder ? 'folder-outline' : 'albums-outline'}
                    size={18}
                    color={colors.primary}
                  />
                  <Text style={styles.folderText} numberOfLines={1}>
                    {activeFolder ? activeFolder.name : 'Unfiled (No folder)'}
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </Pressable>
              </>
            ) : null}

            {showPageSizeOption ? (
              <>
                <Text style={styles.label}>Page size</Text>
                <View style={styles.sizeRow}>
                  {PAGE_SIZE_OPTIONS.map((opt) => {
                    const selected = opt.id === pageSizeMode;
                    return (
                      <Pressable
                        key={opt.id}
                        style={({ pressed }) => [
                          styles.sizeChip,
                          selected && styles.sizeChipSelected,
                          pressed && !selected && styles.chipPressed,
                        ]}
                        onPress={() => setPageSizeMode(opt.id)}
                        disabled={isSaving}
                        accessibilityRole="button"
                        accessibilityLabel={`${opt.label} page size`}
                        accessibilityState={{ selected }}
                      >
                        <Text
                          style={[styles.sizeChipText, selected && styles.sizeChipTextSelected]}
                          numberOfLines={1}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}

            <View style={styles.sizeHeader}>
              <Text style={styles.label}>File size</Text>
              <Text style={styles.estimateText}>Est. ~{formatFileSize(estBytes)}</Text>
            </View>
            <View style={[styles.sizeRow, styles.lastRow]}>
              {FILE_SIZE_PRESETS.map((preset) => {
                const selected = preset.id === fileSizePreset;
                return (
                  <Pressable
                    key={preset.id}
                    style={({ pressed }) => [
                      styles.sizeChip,
                      selected && styles.sizeChipSelected,
                      pressed && !selected && styles.chipPressed,
                    ]}
                    onPress={() => setFileSizePreset(preset.id)}
                    disabled={isSaving}
                    accessibilityRole="button"
                    accessibilityLabel={`${preset.label} file size`}
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.sizeChipText, selected && styles.sizeChipTextSelected]}>
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.actions}>
              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  styles.discardButton,
                  pressed && !isSaving && styles.discardPressed,
                  isSaving && styles.disabledButton,
                ]}
                onPress={onDiscard}
                disabled={isSaving}
                accessibilityRole="button"
                accessibilityLabel={secondaryLabel}
              >
                <Text style={styles.discardText}>{secondaryLabel}</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  styles.saveButton,
                  pressed && !isSaving && styles.savePressed,
                  isSaving && styles.saveDisabled,
                ]}
                onPress={handleSave}
                disabled={isSaving}
                accessibilityRole="button"
                accessibilityLabel="Save document"
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <Text style={styles.saveText}>Save</Text>
                )}
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createStyles = (colors, shadows) =>
  StyleSheet.create({
    keyboardContainer: {
      flex: 1,
      backgroundColor: colors.overlay,
    },
    scrollContent: {
      flexGrow: 1,
      justifyContent: 'center',
      padding: SPACING.xl,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      padding: SPACING.xl,
      borderWidth: 1,
      borderColor: colors.border,
      ...shadows.modal,
    },
    title: {
      fontSize: 20,
      fontWeight: '700',
      color: colors.text,
      marginBottom: SPACING.xs,
    },
    subtitle: {
      fontSize: 14,
      color: colors.textSecondary,
      marginBottom: SPACING.md,
    },
    label: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
      marginBottom: SPACING.xs + 2,
    },
    input: {
      minHeight: SIZES.minTouchTarget,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: RADII.md,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm + 2,
      fontSize: 16,
      color: colors.text,
      backgroundColor: colors.background,
      marginBottom: SPACING.md,
    },
    folderRow: {
      minHeight: SIZES.minTouchTarget,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: RADII.md,
      paddingHorizontal: SPACING.md,
      backgroundColor: colors.background,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    chipPressed: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    folderText: {
      flex: 1,
      fontSize: 14,
      fontWeight: '600',
      color: colors.text,
    },
    sizeHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    estimateText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primary,
      marginBottom: SPACING.xs + 2,
    },
    sizeRow: {
      flexDirection: 'row',
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    lastRow: {
      marginBottom: SPACING.xl,
    },
    sizeChip: {
      flex: 1,
      minHeight: 40,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 4,
    },
    sizeChipSelected: {
      backgroundColor: colors.primaryBg,
      borderColor: colors.primaryBg,
    },
    sizeChipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.text,
    },
    sizeChipTextSelected: {
      color: colors.onPrimary,
    },
    actions: {
      flexDirection: 'row',
      gap: SPACING.md,
    },
    button: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.md,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.md,
    },
    discardButton: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
    },
    discardPressed: {
      backgroundColor: colors.border,
    },
    discardText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    saveButton: {
      backgroundColor: colors.primaryBg,
    },
    savePressed: {
      backgroundColor: colors.primaryPressed,
    },
    saveDisabled: {
      backgroundColor: colors.primaryDisabled,
    },
    saveText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    disabledButton: {
      opacity: 0.6,
    },
  });
