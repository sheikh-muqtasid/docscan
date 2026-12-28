// PasswordPromptModal.jsx - Separate password lock for individual documents or folders.
// Uses PBKDF2-HMAC-SHA256 via DocScanLock. Clearly warns that forgotten passwords cannot be recovered.

import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  NativeModules,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';

const { DocScanLock } = NativeModules;

export function PasswordPromptModal({
  visible,
  mode = 'unlock', // 'set' | 'unlock' | 'remove'
  targetLabel = 'item',
  existingLockHash = null,
  onSuccess, // ({ lockHash }) for 'set', () for 'unlock' / 'remove'
  onCancel,
}) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const [pw, setPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (visible) {
      setPw('');
      setConfirmPw('');
      setErrorMsg('');
      setIsBusy(false);
    }
  }, [visible, mode]);

  const title =
    mode === 'set'
      ? `Set password`
      : mode === 'remove'
        ? `Remove password`
        : `Password required`;

  const subtitle =
    mode === 'set'
      ? `Protect "${targetLabel}" with its own password (separate from App Lock). A forgotten password cannot be recovered.`
      : mode === 'remove'
        ? `Enter the current password for "${targetLabel}" to remove its lock.`
        : `Enter the password to access "${targetLabel}".`;

  const handleSubmit = async () => {
    if (isBusy) return;
    setErrorMsg('');

    if (!DocScanLock || typeof DocScanLock.hashPin !== 'function') {
      Alert.alert('Unavailable', 'Password protection requires the Android native build.');
      return;
    }

    if (mode === 'set') {
      if (pw.length < 6) {
        setErrorMsg('Password must be at least 6 characters.');
        return;
      }
      if (pw !== confirmPw) {
        setErrorMsg('Both passwords must match.');
        return;
      }
      setIsBusy(true);
      try {
        const lockHash = await DocScanLock.hashPin(pw);
        onSuccess?.({ lockHash });
      } catch {
        setErrorMsg('Could not protect this item. Try again.');
      } finally {
        setIsBusy(false);
      }
      return;
    }

    if (!existingLockHash?.saltBase64 || !existingLockHash?.hashBase64) {
      onSuccess?.({});
      return;
    }
    if (!pw) {
      setErrorMsg('Enter the password.');
      return;
    }

    setIsBusy(true);
    try {
      const ok = await DocScanLock.verifyPin(
        pw,
        existingLockHash.saltBase64,
        existingLockHash.hashBase64,
        existingLockHash.iterations || 120000
      );
      if (!ok) {
        setErrorMsg('Incorrect password.');
        setPw('');
        return;
      }
      onSuccess?.({ lockHash: null });
    } catch {
      setErrorMsg('Could not verify password.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.card}>
          <View style={styles.titleRow}>
            <Ionicons
              name={mode === 'remove' ? 'lock-open-outline' : 'lock-closed-outline'}
              size={22}
              color={colors.primary}
            />
            <Text style={styles.title}>{title}</Text>
          </View>
          <Text style={styles.subtitle}>{subtitle}</Text>

          <TextInput
            style={styles.input}
            value={pw}
            onChangeText={setPw}
            secureTextEntry
            autoCapitalize="none"
            placeholder={mode === 'set' ? 'Password (min 6 chars)' : 'Enter password'}
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Password"
          />

          {mode === 'set' ? (
            <TextInput
              style={styles.input}
              value={confirmPw}
              onChangeText={setConfirmPw}
              secureTextEntry
              autoCapitalize="none"
              placeholder="Confirm password"
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Confirm password"
            />
          ) : null}

          {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

          <View style={styles.actions}>
            <Pressable style={styles.cancelBtn} onPress={onCancel} disabled={isBusy}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable style={styles.primaryBtn} onPress={handleSubmit} disabled={isBusy}>
              {isBusy ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <Text style={styles.primaryText}>
                  {mode === 'set' ? 'Save lock' : mode === 'remove' ? 'Remove lock' : 'Unlock'}
                </Text>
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
      padding: SPACING.xl,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.lg,
      gap: SPACING.sm + 2,
      ...shadows.modal,
    },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs + 2 },
    title: { fontSize: 19, fontWeight: '700', color: colors.text },
    subtitle: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
    input: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: RADII.md,
      paddingHorizontal: SPACING.md,
      minHeight: 46,
      fontSize: 15,
      color: colors.text,
    },
    error: { fontSize: 13, fontWeight: '600', color: colors.danger },
    actions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.xs },
    cancelBtn: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelText: { fontSize: 15, fontWeight: '600', color: colors.textSecondary },
    primaryBtn: {
      flex: 1.2,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      backgroundColor: colors.primaryBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryText: { fontSize: 15, fontWeight: '700', color: colors.onPrimary },
  });
