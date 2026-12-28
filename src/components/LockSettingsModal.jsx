// LockSettingsModal.jsx - Configure 6+ digit PIN lock, optional fingerprint unlock, and auto-lock delay.

import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import {
  LOCK_TIMEOUT_OPTIONS,
  checkBiometricAvailable,
  disablePinLock,
  enablePinLock,
  isValidPinFormat,
  loadLockConfigSync,
  updateLockPreferences,
  verifyPinWithBackoff,
} from '../services/lockService';

export function LockSettingsModal({ visible, onConfigChanged, onClose }) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const insets = useSafeAreaInsets();
  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);

  const [config, setConfig] = useState(() => loadLockConfigSync());
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setConfig(loadLockConfigSync());
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    checkBiometricAvailable().then(setBiometricSupported);
  }, [visible]);

  const handleSetOrChangePin = async () => {
    if (!isValidPinFormat(newPin)) {
      Alert.alert('Invalid PIN', 'Enter 6 to 12 digits only.');
      return;
    }
    if (newPin !== confirmPin) {
      Alert.alert('PIN mismatch', 'Both PIN entries must match.');
      return;
    }
    setIsBusy(true);
    try {
      if (config.enabled) {
        const res = await verifyPinWithBackoff(currentPin);
        if (!res.ok) {
          Alert.alert('Wrong current PIN', 'Enter your current PIN to change it.');
          return;
        }
      }
      const next = await enablePinLock(newPin, {
        biometricEnabled: config.biometricEnabled && biometricSupported,
        timeoutSeconds: config.timeoutSeconds,
      });
      setConfig(next);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      onConfigChanged?.(next);
      Alert.alert('App lock saved', 'DocScan will now ask for your PIN to open.');
    } catch (err) {
      Alert.alert('Could not save PIN', err?.message || 'Try again.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDisableLock = async () => {
    if (!isValidPinFormat(currentPin)) {
      Alert.alert('Current PIN required', 'Enter your current PIN above to turn off App Lock.');
      return;
    }
    setIsBusy(true);
    try {
      const res = await verifyPinWithBackoff(currentPin);
      if (!res.ok) {
        Alert.alert('Wrong PIN', 'Could not turn off App Lock.');
        return;
      }
      const next = await disablePinLock();
      setConfig(next);
      setCurrentPin('');
      onConfigChanged?.(next);
      Alert.alert('App lock turned off', 'DocScan will open without a PIN.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleBiometric = async (val) => {
    const next = await updateLockPreferences({ biometricEnabled: val });
    setConfig(next);
    onConfigChanged?.(next);
  };

  const handleSelectTimeout = async (timeoutSeconds) => {
    const next = await updateLockPreferences({ timeoutSeconds });
    setConfig(next);
    onConfigChanged?.(next);
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: topPadding }]}>
        <View style={styles.header}>
          <Pressable style={styles.iconBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>App Lock</Text>
          <View style={styles.spacer} />
        </View>

        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]} keyboardShouldPersistTaps="handled">
          <View style={styles.warningCard}>
            <Ionicons name="information-circle-outline" size={18} color={colors.warningText} />
            <Text style={styles.warningText}>
              Use a PIN of at least 6 digits. A forgotten PIN cannot be recovered.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              Status: {config.enabled ? 'ON (Protected)' : 'OFF'}
            </Text>

            {config.enabled ? (
              <>
                <Text style={styles.label}>Current PIN</Text>
                <TextInput
                  style={styles.input}
                  value={currentPin}
                  onChangeText={setCurrentPin}
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={12}
                  placeholder="Enter current PIN"
                  placeholderTextColor={colors.textMuted}
                />
              </>
            ) : null}

            <Text style={styles.label}>{config.enabled ? 'New PIN (6+ digits)' : 'Create PIN (6+ digits)'}</Text>
            <TextInput
              style={styles.input}
              value={newPin}
              onChangeText={setNewPin}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={12}
              placeholder="At least 6 digits"
              placeholderTextColor={colors.textMuted}
            />

            <Text style={styles.label}>Confirm PIN</Text>
            <TextInput
              style={styles.input}
              value={confirmPin}
              onChangeText={setConfirmPin}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={12}
              placeholder="Re-enter PIN"
              placeholderTextColor={colors.textMuted}
            />

            <Pressable style={styles.primaryBtn} onPress={handleSetOrChangePin} disabled={isBusy}>
              <Text style={styles.primaryText}>{config.enabled ? 'Change PIN' : 'Enable App Lock'}</Text>
            </Pressable>

            {config.enabled ? (
              <Pressable style={styles.dangerBtn} onPress={handleDisableLock} disabled={isBusy}>
                <Text style={styles.dangerText}>Turn off App Lock</Text>
              </Pressable>
            ) : null}
          </View>

          {config.enabled ? (
            <>
              <View style={styles.card}>
                <View style={styles.toggleRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>Fingerprint unlock</Text>
                    <Text style={styles.subtitle}>
                      {biometricSupported
                        ? 'Use your phone fingerprint instead of typing the PIN.'
                        : 'No enrolled fingerprint/biometric found on this phone.'}
                    </Text>
                  </View>
                  <Switch
                    value={config.biometricEnabled}
                    onValueChange={handleToggleBiometric}
                    disabled={!biometricSupported}
                    trackColor={{ false: colors.border, true: colors.primaryDisabled }}
                    thumbColor={config.biometricEnabled ? colors.primary : colors.card}
                  />
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Auto-lock after background</Text>
                <View style={styles.segRow}>
                  {LOCK_TIMEOUT_OPTIONS.map((opt) => {
                    const selected = config.timeoutSeconds === opt.id;
                    return (
                      <Pressable
                        key={opt.id}
                        style={[styles.segBtn, selected && styles.segActive]}
                        onPress={() => handleSelectTimeout(opt.id)}
                      >
                        <Text style={[styles.segText, selected && styles.segTextActive]}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const createStyles = (colors, shadows) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    spacer: { width: 44 },
    title: { flex: 1, textAlign: 'center', fontSize: 18, fontWeight: '700', color: colors.text },
    content: { padding: SPACING.lg, gap: SPACING.md },
    warningCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      backgroundColor: colors.warningSoft,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      borderRadius: RADII.md,
      padding: SPACING.md,
    },
    warningText: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.warningText },
    card: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.lg,
      gap: SPACING.sm,
      ...shadows.card,
    },
    cardTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
    subtitle: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
    label: { fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginTop: 4 },
    input: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: RADII.md,
      paddingHorizontal: SPACING.md,
      minHeight: 44,
      fontSize: 15,
      color: colors.text,
    },
    primaryBtn: {
      marginTop: 6,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      backgroundColor: colors.primaryBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryText: { fontSize: 15, fontWeight: '700', color: colors.onPrimary },
    dangerBtn: {
      minHeight: 44,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.danger,
      backgroundColor: colors.dangerSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dangerText: { fontSize: 14, fontWeight: '700', color: colors.danger },
    toggleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
    segRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs + 2 },
    segBtn: {
      minHeight: 38,
      paddingHorizontal: SPACING.md,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    segActive: { backgroundColor: colors.primaryBg, borderColor: colors.primaryBg },
    segText: { fontSize: 12, fontWeight: '600', color: colors.text },
    segTextActive: { color: colors.onPrimary },
  });
