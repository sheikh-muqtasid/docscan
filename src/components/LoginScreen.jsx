// LoginScreen.jsx - First screen shown when not signed in with Google / Gmail.
// Uses native Android Google Sign-In popup. Documents remain encrypted offline on the device.

import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import { signInWithGoogle } from '../services/authService';

export function LoginScreen({ onSignedIn }) {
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
        onSignedIn?.(saved);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Could not complete Google sign-in.');
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <View
      style={[
        styles.screen,
        {
          paddingTop: Math.max(insets.top, SPACING.xl),
          paddingBottom: Math.max(insets.bottom, SPACING.xl),
        },
      ]}
    >
      <View style={styles.topBrand}>
        <View style={styles.logoCircle}>
          <Ionicons name="document-text" size={44} color={colors.primary} />
        </View>
        <Text style={styles.appTitle}>DocScan</Text>
        <Text style={styles.tagline}>Secure Document Scanner</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Sign in to continue</Text>
        <Text style={styles.cardSubtitle}>
          Choose your Gmail account to open DocScan. Your name and email stay on this phone and pre-fill traceable watermarks.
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
              <Ionicons name="logo-google" size={20} color="#FFFFFF" />
              <Text style={styles.googleBtnText}>Continue with Google</Text>
            </>
          )}
        </Pressable>
      </View>

      <View style={styles.footerNote}>
        <Ionicons name="shield-checkmark-outline" size={18} color={colors.success} />
        <Text style={styles.footerText}>
          All scanned documents stay encrypted offline on this phone — nothing is uploaded to Google.
        </Text>
      </View>
    </View>
  );
}

const createStyles = (colors, shadows) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
      paddingHorizontal: SPACING.lg,
      justifyContent: 'space-between',
    },
    topBrand: {
      alignItems: 'center',
      marginTop: SPACING.xl,
      gap: SPACING.xs,
    },
    logoCircle: {
      width: 88,
      height: 88,
      borderRadius: 44,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: SPACING.sm,
      ...shadows.card,
    },
    appTitle: {
      fontSize: 32,
      fontWeight: '800',
      color: colors.text,
      letterSpacing: -0.5,
    },
    tagline: {
      fontSize: 15,
      color: colors.textSecondary,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.xl,
      gap: SPACING.md,
      ...shadows.card,
    },
    cardTitle: {
      fontSize: 20,
      fontWeight: '700',
      color: colors.text,
      textAlign: 'center',
    },
    cardSubtitle: {
      fontSize: 14,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 20,
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.xs,
      backgroundColor: colors.dangerSoft || colors.background,
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: RADII.md,
      padding: SPACING.sm,
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      color: colors.danger,
      lineHeight: 18,
    },
    googleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
      backgroundColor: colors.primary,
      borderRadius: RADII.md,
      minHeight: SIZES.minTouchTarget + 4,
      paddingHorizontal: SPACING.lg,
      marginTop: SPACING.xs,
    },
    googleBtnText: {
      fontSize: 16,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    disabledBtn: {
      opacity: 0.6,
    },
    pressed: {
      opacity: 0.78,
    },
    footerNote: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.sm,
      backgroundColor: colors.card,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.md,
    },
    footerText: {
      flex: 1,
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 19,
    },
  });
