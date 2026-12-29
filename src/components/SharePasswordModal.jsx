// SharePasswordModal.jsx - Prompts twice for an 8+ char password to share an AES-256 encrypted PDF.
// Includes show/hide toggles, unrecoverable warning, and progress state. Never logs or stores passwords.

import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import { MIN_PDF_SHARE_PASSWORD_LEN } from '../services/pdfEncryptService';

export function SharePasswordModal({
  visible,
  documentName = '',
  isWorking = false,
  errorMessage = '',
  onConfirm, // (password) => void
  onCancel,
}) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (visible) {
      setPassword('');
      setConfirm('');
      setShowPassword(false);
      setShowConfirm(false);
      setLocalError('');
    }
  }, [visible]);

  const handleSubmit = () => {
    setLocalError('');
    if (password.length < MIN_PDF_SHARE_PASSWORD_LEN) {
      setLocalError(`Password must be at least ${MIN_PDF_SHARE_PASSWORD_LEN} characters.`);
      return;
    }
    if (password !== confirm) {
      setLocalError('Both passwords must match.');
      return;
    }
    onConfirm?.(password);
  };

  const shownError = localError || errorMessage;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!isWorking) onCancel?.();
      }}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.card}>
          <View style={styles.header}>
            <Pressable
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
              onPress={onCancel}
              disabled={isWorking}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Ionicons name="arrow-back" size={22} color={colors.text} />
            </Pressable>
            <Text style={styles.title} numberOfLines={1}>
              Share PDF with password
            </Text>
            <View style={styles.spacer} />
          </View>

          {documentName ? (
            <Text style={styles.subtitle} numberOfLines={1}>
              {documentName}
            </Text>
          ) : null}

          <View style={styles.warningBox}>
            <Ionicons name="warning-outline" size={18} color={colors.warningText} />
            <Text style={styles.warningText}>
              Encrypted with AES-256. A forgotten password cannot be recovered.
            </Text>
          </View>

          <Text style={styles.label}>Password (min {MIN_PDF_SHARE_PASSWORD_LEN} characters)</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                setLocalError('');
              }}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!isWorking}
              placeholder="Enter password"
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="PDF password"
            />
            <Pressable
              style={styles.eyeBtn}
              onPress={() => setShowPassword((s) => !s)}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            >
              <Ionicons
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={20}
                color={colors.textSecondary}
              />
            </Pressable>
          </View>

          <Text style={styles.label}>Confirm password</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={confirm}
              onChangeText={(v) => {
                setConfirm(v);
                setLocalError('');
              }}
              secureTextEntry={!showConfirm}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!isWorking}
              placeholder="Re-enter password"
              placeholderTextColor={colors.textMuted}
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
              accessibilityLabel="Confirm PDF password"
            />
            <Pressable
              style={styles.eyeBtn}
              onPress={() => setShowConfirm((s) => !s)}
              accessibilityRole="button"
              accessibilityLabel={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
            >
              <Ionicons
                name={showConfirm ? 'eye-off-outline' : 'eye-outline'}
                size={20}
                color={colors.textSecondary}
              />
            </Pressable>
          </View>

          {shownError ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
              <Text style={styles.errorText}>{shownError}</Text>
            </View>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
              onPress={onCancel}
              disabled={isWorking}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.confirmBtn,
                isWorking && styles.disabled,
                pressed && styles.pressed,
              ]}
              onPress={handleSubmit}
              disabled={isWorking}
              accessibilityRole="button"
              accessibilityLabel="Encrypt and share PDF"
            >
              {isWorking ? (
                <>
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                  <Text style={styles.confirmText}>Encrypting...</Text>
                </>
              ) : (
                <>
                  <Ionicons name="lock-closed-outline" size={17} color={colors.onPrimary} />
                  <Text style={styles.confirmText}>Encrypt & Share</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createStyles = (colors, shadows) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: colors.overlay,
      justifyContent: 'center',
      padding: SPACING.lg,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.lg,
      gap: SPACING.sm,
      ...shadows.modal,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    iconBtn: {
      width: 36,
      height: 36,
      borderRadius: RADII.pill,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: -6,
    },
    spacer: { width: 30 },
    title: {
      flex: 1,
      fontSize: 17,
      fontWeight: '700',
      color: colors.text,
      textAlign: 'center',
    },
    subtitle: {
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    warningBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.warningSoft,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      borderRadius: RADII.md,
      padding: SPACING.sm,
    },
    warningText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '600',
      color: colors.warningText,
      lineHeight: 17,
    },
    label: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
      marginTop: 2,
    },
    inputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.background,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: SPACING.sm,
      minHeight: SIZES.minTouchTarget,
    },
    input: {
      flex: 1,
      fontSize: 15,
      color: colors.text,
      paddingVertical: 10,
    },
    eyeBtn: {
      padding: 8,
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.dangerSoft,
      borderRadius: RADII.md,
      padding: SPACING.sm,
    },
    errorText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '600',
      color: colors.danger,
    },
    actions: {
      flexDirection: 'row',
      gap: SPACING.sm,
      marginTop: SPACING.sm,
    },
    cancelBtn: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    confirmBtn: {
      flex: 1.5,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.md,
      backgroundColor: colors.primaryBg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    confirmText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    disabled: { opacity: 0.65 },
    pressed: { opacity: 0.8 },
  });
