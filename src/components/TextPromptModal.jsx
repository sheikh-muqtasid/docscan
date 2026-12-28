import { useEffect, useMemo, useState } from 'react';
import {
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
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';

export function TextPromptModal({
  visible,
  title,
  label,
  placeholder,
  initialValue = '',
  confirmLabel = 'Save',
  maxLength = 100,
  onSubmit,
  onCancel,
}) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const [value, setValue] = useState(initialValue);

  useEffect(() => {
    if (visible) {
      setValue(initialValue);
    }
  }, [visible, initialValue]);

  const trimmed = value.trim();
  const canConfirm = trimmed.length > 0;

  const handleConfirm = () => {
    if (!canConfirm) return;
    onSubmit?.(trimmed);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" bounces={false}>
          <View style={styles.card}>
            <Text style={styles.title}>{title}</Text>
            {label ? <Text style={styles.label}>{label}</Text> : null}
            <TextInput
              style={styles.input}
              value={value}
              onChangeText={setValue}
              placeholder={placeholder}
              placeholderTextColor={colors.textMuted}
              autoFocus
              maxLength={maxLength}
              returnKeyType="done"
              onSubmitEditing={handleConfirm}
              accessibilityLabel={label || title}
            />
            <View style={styles.actions}>
              <Pressable
                style={({ pressed }) => [styles.button, styles.cancelBtn, pressed && styles.cancelPressed]}
                onPress={onCancel}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  styles.confirmBtn,
                  pressed && canConfirm && styles.confirmPressed,
                  !canConfirm && styles.disabled,
                ]}
                onPress={handleConfirm}
                disabled={!canConfirm}
                accessibilityRole="button"
                accessibilityLabel={confirmLabel}
              >
                <Text style={styles.confirmText}>{confirmLabel}</Text>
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
    backdrop: {
      flex: 1,
      backgroundColor: colors.overlay,
    },
    scroll: {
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
      fontSize: 19,
      fontWeight: '700',
      color: colors.text,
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
      marginBottom: SPACING.xl,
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
    },
    cancelBtn: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cancelPressed: {
      backgroundColor: colors.border,
    },
    cancelText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    confirmBtn: {
      backgroundColor: colors.primaryBg,
    },
    confirmPressed: {
      backgroundColor: colors.primaryPressed,
    },
    confirmText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    disabled: {
      backgroundColor: colors.primaryDisabled,
    },
  });
