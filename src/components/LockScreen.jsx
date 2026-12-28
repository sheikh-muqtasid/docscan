// LockScreen.jsx - Full-screen PIN (6+ digits) & optional fingerprint unlock screen.
// Never logs PINs. Enforces growing lockout delay after 5 wrong attempts.

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SPACING, useTheme } from '../constants/theme';
import {
  checkBiometricAvailable,
  loadLockConfigSync,
  promptBiometricUnlock,
  resetLockFailedAttempts,
  verifyPinWithBackoff,
} from '../services/lockService';

const KEY_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['bio', '0', 'del'],
];

function formatCountdown(ms) {
  const sec = Math.max(1, Math.ceil(ms / 1000));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

export function LockScreen({ visible, onUnlock }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();

  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [lockoutLeftMs, setLockoutLeftMs] = useState(0);
  const [isVerifying, setIsVerifying] = useState(false);
  const [canUseBiometric, setCanUseBiometric] = useState(false);

  const tryBiometric = useCallback(async () => {
    try {
      const ok = await promptBiometricUnlock();
      if (ok) {
        await resetLockFailedAttempts();
        setPin('');
        setErrorMsg('');
        onUnlock?.();
      }
    } catch {
      // User canceled or dismissed fingerprint prompt; keep PIN pad ready.
    }
  }, [onUnlock]);

  useEffect(() => {
    if (!visible) {
      setPin('');
      setErrorMsg('');
      return;
    }
    const cfg = loadLockConfigSync();
    const left = Math.max(0, (cfg.lockoutUntilMs || 0) - Date.now());
    setLockoutLeftMs(left);
    setPin('');
    setErrorMsg('');

    let active = true;
    (async () => {
      const avail = cfg.biometricEnabled ? await checkBiometricAvailable() : false;
      if (!active) return;
      setCanUseBiometric(avail);
      if (avail && left === 0) {
        tryBiometric();
      }
    })();

    return () => {
      active = false;
    };
  }, [visible, tryBiometric]);

  useEffect(() => {
    if (lockoutLeftMs <= 0) return undefined;
    const id = setInterval(() => {
      setLockoutLeftMs((prev) => {
        const next = Math.max(0, prev - 1000);
        if (next === 0) setErrorMsg('');
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [lockoutLeftMs > 0]);

  const handleSubmitPin = useCallback(
    async (value) => {
      if (isVerifying || lockoutLeftMs > 0 || value.length < 6) {
        return;
      }
      setIsVerifying(true);
      setErrorMsg('');
      try {
        const result = await verifyPinWithBackoff(value);
        if (result.ok) {
          setPin('');
          onUnlock?.();
          return;
        }
        setPin('');
        if (result.lockedOut && result.remainingLockoutMs > 0) {
          setLockoutLeftMs(result.remainingLockoutMs);
          setErrorMsg(
            `Too many wrong tries. Wait ${formatCountdown(result.remainingLockoutMs)} before trying again.`
          );
        } else {
          const triesLeft = Math.max(0, 5 - result.failedAttempts);
          setErrorMsg(
            triesLeft > 0
              ? `Wrong PIN. ${triesLeft} ${triesLeft === 1 ? 'try' : 'tries'} left before delay.`
              : 'Wrong PIN. Try again.'
          );
        }
      } catch (err) {
        setErrorMsg(err?.message || 'Could not verify PIN.');
      } finally {
        setIsVerifying(false);
      }
    },
    [isVerifying, lockoutLeftMs, onUnlock]
  );

  const handleKeyPress = (key) => {
    if (isVerifying) return;
    if (key === 'bio') {
      if (canUseBiometric && lockoutLeftMs === 0) {
        tryBiometric();
      }
      return;
    }
    if (key === 'del') {
      setPin((prev) => prev.slice(0, -1));
      setErrorMsg('');
      return;
    }
    if (lockoutLeftMs > 0) return;
    setPin((prev) => (prev.length < 12 ? prev + key : prev));
  };

  const dotCount = Math.max(6, pin.length);
  const topPadding = Math.max(insets.top, SPACING.xl);
  const bottomPadding = Math.max(insets.bottom, SPACING.xl);

  return (
    <Modal visible={visible} animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={[styles.screen, { paddingTop: topPadding, paddingBottom: bottomPadding }]}>
        <View style={styles.top}>
          <View style={styles.lockIcon}>
            <Ionicons name="lock-closed" size={30} color={colors.primary} />
          </View>
          <Text style={styles.title}>DocScan Locked</Text>
          <Text style={styles.subtitle}>Enter your PIN to unlock</Text>

          <View style={styles.dotsRow} accessibilityLabel={`${pin.length} digits entered`}>
            {Array.from({ length: dotCount }).map((_, idx) => (
              <View
                key={`d-${idx}`}
                style={[styles.dot, idx < pin.length && styles.dotFilled]}
              />
            ))}
          </View>

          <Text style={styles.errorText} accessibilityLiveRegion="polite">
            {lockoutLeftMs > 0
              ? `Locked. Try again in ${formatCountdown(lockoutLeftMs)}.`
              : errorMsg}
          </Text>
        </View>

        <View style={styles.keypad}>
          {KEY_ROWS.map((row, rIdx) => (
            <View key={`row-${rIdx}`} style={styles.keyRow}>
              {row.map((key) => {
                if (key === 'bio') {
                  if (!canUseBiometric) {
                    return <View key={key} style={styles.keySpacer} />;
                  }
                  return (
                    <Pressable
                      key={key}
                      style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
                      onPress={() => handleKeyPress('bio')}
                      accessibilityRole="button"
                      accessibilityLabel="Unlock with fingerprint"
                    >
                      <Ionicons name="finger-print" size={28} color={colors.primary} />
                    </Pressable>
                  );
                }
                if (key === 'del') {
                  return (
                    <Pressable
                      key={key}
                      style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
                      onPress={() => handleKeyPress('del')}
                      accessibilityRole="button"
                      accessibilityLabel="Delete digit"
                    >
                      <Ionicons name="backspace-outline" size={24} color={colors.text} />
                    </Pressable>
                  );
                }
                return (
                  <Pressable
                    key={key}
                    style={({ pressed }) => [
                      styles.key,
                      pressed && styles.keyPressed,
                      lockoutLeftMs > 0 && styles.keyDisabled,
                    ]}
                    onPress={() => handleKeyPress(key)}
                    disabled={lockoutLeftMs > 0 || isVerifying}
                    accessibilityRole="button"
                    accessibilityLabel={key}
                  >
                    <Text style={styles.keyText}>{key}</Text>
                  </Pressable>
                );
              })}
            </View>
          ))}

          <Pressable
            style={({ pressed }) => [
              styles.unlockBtn,
              (pin.length < 6 || lockoutLeftMs > 0 || isVerifying) && styles.unlockDisabled,
              pressed && pin.length >= 6 && styles.unlockPressed,
            ]}
            onPress={() => handleSubmitPin(pin)}
            disabled={pin.length < 6 || lockoutLeftMs > 0 || isVerifying}
            accessibilityRole="button"
            accessibilityLabel="Unlock"
          >
            <Text style={styles.unlockText}>{isVerifying ? 'Checking...' : 'Unlock'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.xl,
    },
    top: {
      alignItems: 'center',
      paddingTop: SPACING.xl,
      gap: SPACING.sm,
    },
    lockIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: SPACING.xs,
    },
    title: {
      fontSize: 24,
      fontWeight: '800',
      color: colors.text,
    },
    subtitle: {
      fontSize: 14,
      color: colors.textSecondary,
    },
    dotsRow: {
      flexDirection: 'row',
      gap: 10,
      marginTop: SPACING.lg,
      minHeight: 20,
      alignItems: 'center',
    },
    dot: {
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 2,
      borderColor: colors.textMuted,
      backgroundColor: 'transparent',
    },
    dotFilled: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    errorText: {
      minHeight: 22,
      fontSize: 13,
      fontWeight: '600',
      color: colors.danger,
      textAlign: 'center',
      marginTop: SPACING.xs,
    },
    keypad: {
      gap: SPACING.md,
      alignItems: 'center',
    },
    keyRow: {
      flexDirection: 'row',
      gap: SPACING.lg,
      justifyContent: 'center',
    },
    key: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    keySpacer: {
      width: 72,
      height: 72,
    },
    keyPressed: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    keyDisabled: {
      opacity: 0.4,
    },
    keyText: {
      fontSize: 26,
      fontWeight: '700',
      color: colors.text,
    },
    unlockBtn: {
      width: '100%',
      minHeight: 50,
      borderRadius: RADII.lg,
      backgroundColor: colors.primaryBg,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: SPACING.sm,
    },
    unlockPressed: {
      backgroundColor: colors.primaryPressed,
    },
    unlockDisabled: {
      opacity: 0.45,
    },
    unlockText: {
      fontSize: 16,
      fontWeight: '700',
      color: colors.onPrimary,
    },
  });
