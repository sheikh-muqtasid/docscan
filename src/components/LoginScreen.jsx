// LoginScreen.jsx - Modern first-screen login using native Android Google Sign-In.
// Supports light and dark themes. All scanned documents stay encrypted offline on the device.

import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import { signInWithGoogle } from '../services/authService';

const HIGHLIGHTS = [
  {
    icon: 'scan-outline',
    title: 'Smart Capture',
    subtitle: 'Auto edge detection, CNIC & Passport real-size PDFs',
  },
  {
    icon: 'sparkles-outline',
    title: 'Offline OCR & PDF Tools',
    subtitle: 'Searchable PDF, Word, Excel, signatures & redaction',
  },
  {
    icon: 'lock-closed-outline',
    title: 'Encrypted on Device',
    subtitle: 'AES-256-GCM storage — zero cloud uploads or ads',
  },
];

export function LoginScreen({ onSignedIn }) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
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
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={styles.hero.backgroundColor} />

      {/* Deep Brand Hero Header */}
      <View
        style={[
          styles.hero,
          { paddingTop: Math.max(insets.top + SPACING.lg, SPACING.xxl) },
        ]}
      >
        <View style={styles.heroGlowLarge} />
        <View style={styles.heroGlowSmall} />

        <View style={styles.brandBadgeRow}>
          <View style={styles.logoOuter}>
            <View style={styles.logoInner}>
              <Ionicons name="scan" size={32} color="#FFFFFF" />
            </View>
          </View>
          <View style={styles.brandChip}>
            <Ionicons name="shield-checkmark" size={12} color="#A7F3D0" />
            <Text style={styles.brandChipText}>OFFLINE & ENCRYPTED</Text>
          </View>
        </View>

        <Text style={styles.appTitle}>DocScan</Text>
        <Text style={styles.heroSubtitle}>
          Scan, clean up, sign, and protect official documents right from your phone.
        </Text>
      </View>

      {/* Elevated Content Sheet */}
      <View
        style={[
          styles.sheet,
          { paddingBottom: Math.max(insets.bottom + SPACING.md, SPACING.xl) },
        ]}
      >
        <View style={styles.highlights}>
          {HIGHLIGHTS.map((item) => (
            <View key={item.title} style={styles.highlightRow}>
              <View style={styles.highlightIcon}>
                <Ionicons name={item.icon} size={20} color={colors.primary} />
              </View>
              <View style={styles.highlightTextWrap}>
                <Text style={styles.highlightTitle}>{item.title}</Text>
                <Text style={styles.highlightSubtitle}>{item.subtitle}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.authBlock}>
          {errorMsg ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={18} color={colors.danger} />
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
              <ActivityIndicator size="small" color={isDark ? '#0F172A' : '#FFFFFF'} />
            ) : (
              <>
                <View style={styles.googleIconWrap}>
                  <Ionicons name="logo-google" size={18} color={colors.primary} />
                </View>
                <Text style={styles.googleBtnText}>Continue with Google</Text>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
              </>
            )}
          </Pressable>

          <Text style={styles.privacyCaption}>
            Uses only your Gmail name & email locally. Your documents are never uploaded to Google.
          </Text>
        </View>
      </View>
    </View>
  );
}

const createStyles = (colors, isDark) => {
  const heroBg = isDark ? '#0B1220' : '#0F2557';
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: heroBg,
    },
    hero: {
      paddingHorizontal: SPACING.xl,
      paddingBottom: 42,
      backgroundColor: heroBg,
      overflow: 'hidden',
    },
    heroGlowLarge: {
      position: 'absolute',
      top: -80,
      right: -60,
      width: 240,
      height: 240,
      borderRadius: 120,
      backgroundColor: isDark ? 'rgba(59, 130, 246, 0.14)' : 'rgba(96, 165, 250, 0.22)',
    },
    heroGlowSmall: {
      position: 'absolute',
      bottom: -40,
      left: -50,
      width: 160,
      height: 160,
      borderRadius: 80,
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.10)' : 'rgba(52, 211, 153, 0.14)',
    },
    brandBadgeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: SPACING.lg,
    },
    logoOuter: {
      width: 68,
      height: 68,
      borderRadius: 22,
      backgroundColor: 'rgba(255, 255, 255, 0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.22)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    logoInner: {
      width: 52,
      height: 52,
      borderRadius: 16,
      backgroundColor: colors.primaryBg || '#2563EB',
      alignItems: 'center',
      justifyContent: 'center',
    },
    brandChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: RADII.pill,
      backgroundColor: 'rgba(16, 185, 129, 0.16)',
      borderWidth: 1,
      borderColor: 'rgba(167, 243, 208, 0.35)',
    },
    brandChipText: {
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.7,
      color: '#D1FAE5',
    },
    appTitle: {
      fontSize: 38,
      fontWeight: '800',
      color: '#FFFFFF',
      letterSpacing: -0.8,
      marginBottom: 8,
    },
    heroSubtitle: {
      fontSize: 15,
      lineHeight: 22,
      color: 'rgba(226, 232, 240, 0.88)',
      maxWidth: 320,
    },
    sheet: {
      flex: 1,
      backgroundColor: colors.card,
      borderTopLeftRadius: 30,
      borderTopRightRadius: 30,
      paddingHorizontal: SPACING.xl,
      paddingTop: SPACING.xl + 4,
      justifyContent: 'space-between',
    },
    highlights: {
      gap: SPACING.lg,
    },
    highlightRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
    },
    highlightIcon: {
      width: 46,
      height: 46,
      borderRadius: 14,
      backgroundColor: isDark ? 'rgba(59, 130, 246, 0.14)' : '#EFF6FF',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(59, 130, 246, 0.28)' : '#DBEAFE',
      alignItems: 'center',
      justifyContent: 'center',
    },
    highlightTextWrap: {
      flex: 1,
      gap: 2,
    },
    highlightTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.text,
    },
    highlightSubtitle: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.textSecondary,
    },
    authBlock: {
      gap: SPACING.md,
      paddingTop: SPACING.lg,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.xs,
      backgroundColor: colors.dangerSoft || (isDark ? 'rgba(239, 68, 68, 0.15)' : '#FEF2F2'),
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: RADII.md,
      padding: SPACING.sm + 2,
    },
    errorText: {
      flex: 1,
      fontSize: 13,
      fontWeight: '500',
      color: colors.danger,
      lineHeight: 18,
    },
    googleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.primaryBg || '#2563EB',
      borderRadius: 16,
      minHeight: SIZES.minTouchTarget + 10,
      paddingHorizontal: SPACING.md,
    },
    googleIconWrap: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: '#FFFFFF',
      alignItems: 'center',
      justifyContent: 'center',
    },
    googleBtnText: {
      flex: 1,
      textAlign: 'center',
      fontSize: 16,
      fontWeight: '700',
      color: '#FFFFFF',
      letterSpacing: 0.1,
    },
    privacyCaption: {
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
      textAlign: 'center',
      paddingHorizontal: SPACING.xs,
    },
    disabledBtn: {
      opacity: 0.65,
    },
    pressed: {
      opacity: 0.85,
      transform: [{ scale: 0.99 }],
    },
  });
};
