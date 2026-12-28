// AccountModal.jsx - View signed-in Google / Gmail account and sign out.
// Documents remain encrypted and offline on the device.

import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import { signInWithGoogle, signOutFromGoogle, switchGoogleAccount } from '../services/authService';
import { formatDateTime } from '../utils/format';

export function AccountModal({ visible, account, onAccountChange, onClose }) {
  const insets = useSafeAreaInsets();
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const [isWorking, setIsWorking] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSignIn = async () => {
    setErrorMsg('');
    setIsWorking(true);
    try {
      const saved = await signInWithGoogle();
      if (saved) {
        onAccountChange?.(saved);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Could not complete Google sign-in.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleSwitchAccount = async () => {
    setErrorMsg('');
    setIsWorking(true);
    try {
      const saved = await switchGoogleAccount();
      if (saved) {
        onAccountChange?.(saved);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Could not switch Google account.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert(
      'Sign out of Gmail?',
      'Your scanned documents will stay safely encrypted on this phone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out',
          style: 'destructive',
          onPress: async () => {
            setIsWorking(true);
            try {
              await signOutFromGoogle();
              onClose?.();
              onAccountChange?.(null);
            } finally {
              setIsWorking(false);
            }
          },
        },
      ]
    );
  };

  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: topPadding, paddingBottom: bottomPadding }]}>
        <View style={styles.header}>
          <Pressable
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>Account</Text>
          <View style={styles.spacer} />
        </View>

        <View style={styles.body}>
          {account ? (
            <View style={styles.card}>
              <View style={styles.avatar}>
                <Ionicons name="person" size={28} color={colors.primary} />
              </View>
              <Text style={styles.name}>{account.name || 'Google User'}</Text>
              <Text style={styles.email}>{account.email}</Text>
              {account.signedInAt ? (
                <Text style={styles.meta}>Signed in {formatDateTime(account.signedInAt)}</Text>
              ) : null}

              {errorMsg ? (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
                  <Text style={styles.errorText}>{errorMsg}</Text>
                </View>
              ) : null}

              <Pressable
                style={({ pressed }) => [styles.googleBtn, isWorking && styles.disabledBtn, pressed && styles.pressed]}
                onPress={handleSwitchAccount}
                disabled={isWorking}
                accessibilityRole="button"
                accessibilityLabel="Switch Google account"
              >
                {isWorking ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="swap-horizontal-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.googleBtnText}>Switch account</Text>
                  </>
                )}
              </Pressable>

              <Pressable
                style={({ pressed }) => [styles.signOutBtn, pressed && styles.pressed]}
                onPress={handleSignOut}
                disabled={isWorking}
                accessibilityRole="button"
                accessibilityLabel="Sign out"
              >
                {isWorking ? (
                  <ActivityIndicator size="small" color={colors.danger} />
                ) : (
                  <>
                    <Ionicons name="log-out-outline" size={18} color={colors.danger} />
                    <Text style={styles.signOutText}>Sign out</Text>
                  </>
                )}
              </Pressable>
            </View>
          ) : (
            <View style={styles.card}>
              <View style={styles.avatar}>
                <Ionicons name="mail-outline" size={28} color={colors.primary} />
              </View>
              <Text style={styles.name}>Sign in with Gmail</Text>
              <Text style={styles.subtitle}>
                Choose your Gmail account. Your name and email are kept on this phone and can pre-fill traceable watermarks.
              </Text>

              {errorMsg ? (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
                  <Text style={styles.errorText}>{errorMsg}</Text>
                </View>
              ) : null}

              <Pressable
                style={({ pressed }) => [
                  styles.googleBtn,
                  isWorking && styles.disabledBtn,
                  pressed && styles.pressed,
                ]}
                onPress={handleSignIn}
                disabled={isWorking}
                accessibilityRole="button"
                accessibilityLabel="Continue with Google"
              >
                {isWorking ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="logo-google" size={18} color="#FFFFFF" />
                    <Text style={styles.googleBtnText}>Continue with Google</Text>
                  </>
                )}
              </Pressable>
            </View>
          )}

          <View style={styles.noteBox}>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.success} />
            <Text style={styles.noteText}>
              Basic login only. All scanned documents stay encrypted offline on this phone — nothing is uploaded to Google.
            </Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors, shadows) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    iconBtn: {
      width: SIZES.minTouchTarget - 4,
      height: SIZES.minTouchTarget - 4,
      borderRadius: RADII.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    spacer: {
      width: SIZES.minTouchTarget - 4,
    },
    title: {
      fontSize: 19,
      fontWeight: '700',
      color: colors.text,
    },
    body: {
      flex: 1,
      padding: SPACING.lg,
      gap: SPACING.md,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.xl,
      alignItems: 'center',
      gap: SPACING.sm,
      ...shadows.card,
    },
    avatar: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: colors.surfaceAlt || colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: SPACING.xs,
    },
    name: {
      fontSize: 20,
      fontWeight: '700',
      color: colors.text,
      textAlign: 'center',
    },
    email: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.primary,
      textAlign: 'center',
    },
    meta: {
      fontSize: 12,
      color: colors.textMuted,
      marginBottom: SPACING.sm,
    },
    subtitle: {
      fontSize: 14,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 20,
      marginBottom: SPACING.sm,
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      backgroundColor: colors.dangerSoft || colors.background,
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: RADII.md,
      padding: SPACING.sm,
      width: '100%',
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      color: colors.danger,
    },
    googleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
      backgroundColor: colors.primary,
      borderRadius: RADII.md,
      minHeight: SIZES.minTouchTarget,
      paddingHorizontal: SPACING.lg,
      width: '100%',
      marginTop: SPACING.xs,
    },
    googleBtnText: {
      fontSize: 15,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    signOutBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: RADII.md,
      minHeight: SIZES.minTouchTarget,
      paddingHorizontal: SPACING.lg,
      width: '100%',
      marginTop: SPACING.sm,
    },
    signOutText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.danger,
    },
    disabledBtn: {
      opacity: 0.6,
    },
    noteBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.sm,
      backgroundColor: colors.card,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.md,
    },
    noteText: {
      flex: 1,
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 19,
    },
    pressed: {
      opacity: 0.75,
    },
  });
