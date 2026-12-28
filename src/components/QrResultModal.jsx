// QrResultModal.jsx - Shared QR result screen for camera, gallery, documents, and history.
// Never opens links automatically, only allows https/http/tel/sms/mailto, never logs QR content.

import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import {
  isAllowedOpenScheme,
  parseQrContent,
  saveContactViaSystem,
} from '../services/qrService';

function renderHighlightedUrl(url, host, styles) {
  if (!host) {
    return <Text style={styles.urlText}>{url}</Text>;
  }
  const idx = url.indexOf(host);
  if (idx < 0) {
    return <Text style={styles.urlText}>{url}</Text>;
  }
  return (
    <Text style={styles.urlText} selectable>
      {url.slice(0, idx)}
      <Text style={styles.urlHostBold}>{host}</Text>
      {url.slice(idx + host.length)}
    </Text>
  );
}

export function QrResultModal({
  visible,
  rawText,
  showScanAgain = false,
  onScanAgain,
  onClose,
}) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const insets = useSafeAreaInsets();
  const [showWifiPassword, setShowWifiPassword] = useState(false);
  const [copiedNote, setCopiedNote] = useState('');

  useEffect(() => {
    if (visible) {
      setShowWifiPassword(false);
      setCopiedNote('');
    }
  }, [visible, rawText]);

  const parsed = useMemo(() => parseQrContent(rawText || ''), [rawText]);
  const canOpen = isAllowedOpenScheme(parsed);

  const flashCopied = (label) => {
    setCopiedNote(label);
    setTimeout(() => {
      setCopiedNote('');
    }, 2000);
  };

  const handleCopy = async (text, sensitive = false, note = 'Copied') => {
    try {
      await Clipboard.setStringAsync(text, {
        android: { isSensitive: sensitive },
      });
      flashCopied(note);
    } catch {
      Alert.alert('Copy failed', 'Could not copy text to clipboard.');
    }
  };

  const handleShare = async () => {
    try {
      await Share.share({ message: parsed.raw });
    } catch {
      Alert.alert('Share failed', 'Could not open the share menu.');
    }
  };

  const handleOpenExternal = () => {
    if (!canOpen) {
      return;
    }

    let title = 'Open link?';
    let message = parsed.raw;
    let actionLabel = 'Open link';

    if (parsed.type === 'url') {
      const warningText =
        parsed.warnings?.length > 0 ? `\n\nWarning:\n• ${parsed.warnings.join('\n• ')}` : '';
      title = 'Open web link?';
      message = `${parsed.url}${warningText}`;
      actionLabel = 'Open link';
    } else if (parsed.type === 'phone') {
      title = 'Open Phone app?';
      message = `Open dialer for:\n${parsed.phone}`;
      actionLabel = 'Open Phone';
    } else if (parsed.type === 'sms') {
      title = 'Open Messages app?';
      message = `Open SMS to:\n${parsed.smsNumber}${parsed.smsBody ? `\n\n${parsed.smsBody}` : ''}`;
      actionLabel = 'Open Messages';
    } else if (parsed.type === 'email') {
      title = 'Open Email app?';
      message = `Open email to:\n${parsed.email}${parsed.emailSubject ? `\nSubject: ${parsed.emailSubject}` : ''}`;
      actionLabel = 'Open Email';
    }

    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: actionLabel,
        onPress: async () => {
          try {
            await Linking.openURL(parsed.openUri);
          } catch {
            Alert.alert('Cannot open', 'No app on this phone can open this item.');
          }
        },
      },
    ]);
  };

  const handleSaveContact = async () => {
    try {
      await saveContactViaSystem(parsed);
    } catch {
      Alert.alert('Could not open Contacts', 'Copy the contact details instead.');
    }
  };

  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: topPadding }]}>
        <View style={styles.header}>
          <Pressable
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>QR Result</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.typePill}>
            <Text style={styles.typePillText}>{parsed.label}</Text>
          </View>

          {copiedNote ? (
            <View style={styles.copiedBanner}>
              <Ionicons name="checkmark-circle" size={16} color={colors.success} />
              <Text style={styles.copiedText}>{copiedNote}</Text>
            </View>
          ) : null}

          {parsed.type === 'payment' ? (
            <View style={styles.paymentCard}>
              <Ionicons name="wallet-outline" size={22} color={colors.warningText} />
              <Text style={styles.paymentText}>Payment QR. Pay in your bank app.</Text>
            </View>
          ) : null}

          {parsed.type === 'url' ? (
            <View style={styles.detailCard}>
              <Text style={styles.sectionLabel}>Web address</Text>
              {renderHighlightedUrl(parsed.url, parsed.host, styles)}
              {parsed.warnings?.length > 0 ? (
                <View style={styles.warningBox}>
                  {parsed.warnings.map((w, idx) => (
                    <Text key={`warn-${idx}`} style={styles.warningText}>
                      • {w}
                    </Text>
                  ))}
                </View>
              ) : null}
              <Pressable
                style={({ pressed }) => [styles.primaryAction, pressed && styles.primaryPressed]}
                onPress={handleOpenExternal}
                accessibilityRole="button"
                accessibilityLabel="Open link"
              >
                <Ionicons name="open-outline" size={18} color={colors.onPrimary} />
                <Text style={styles.primaryActionText}>Open link</Text>
              </Pressable>
            </View>
          ) : null}

          {parsed.type === 'phone' ? (
            <View style={styles.detailCard}>
              <Text style={styles.sectionLabel}>Number</Text>
              <Text style={styles.detailValue} selectable>{parsed.phone}</Text>
              <Pressable
                style={({ pressed }) => [styles.primaryAction, pressed && styles.primaryPressed]}
                onPress={handleOpenExternal}
                accessibilityRole="button"
                accessibilityLabel="Open Phone app"
              >
                <Ionicons name="call-outline" size={18} color={colors.onPrimary} />
                <Text style={styles.primaryActionText}>Open Phone app</Text>
              </Pressable>
            </View>
          ) : null}

          {parsed.type === 'sms' ? (
            <View style={styles.detailCard}>
              <Text style={styles.sectionLabel}>Number</Text>
              <Text style={styles.detailValue} selectable>{parsed.smsNumber || 'Unknown'}</Text>
              {parsed.smsBody ? (
                <>
                  <Text style={styles.sectionLabel}>Message</Text>
                  <Text style={styles.detailValue} selectable>{parsed.smsBody}</Text>
                </>
              ) : null}
              {canOpen ? (
                <Pressable
                  style={({ pressed }) => [styles.primaryAction, pressed && styles.primaryPressed]}
                  onPress={handleOpenExternal}
                  accessibilityRole="button"
                  accessibilityLabel="Open Messages app"
                >
                  <Ionicons name="chatbubble-outline" size={18} color={colors.onPrimary} />
                  <Text style={styles.primaryActionText}>Open Messages app</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {parsed.type === 'email' ? (
            <View style={styles.detailCard}>
              <Text style={styles.sectionLabel}>To</Text>
              <Text style={styles.detailValue} selectable>{parsed.email || 'Unknown'}</Text>
              {parsed.emailSubject ? (
                <>
                  <Text style={styles.sectionLabel}>Subject</Text>
                  <Text style={styles.detailValue} selectable>{parsed.emailSubject}</Text>
                </>
              ) : null}
              {parsed.emailBody ? (
                <>
                  <Text style={styles.sectionLabel}>Message</Text>
                  <Text style={styles.detailValue} selectable>{parsed.emailBody}</Text>
                </>
              ) : null}
              {canOpen ? (
                <Pressable
                  style={({ pressed }) => [styles.primaryAction, pressed && styles.primaryPressed]}
                  onPress={handleOpenExternal}
                  accessibilityRole="button"
                  accessibilityLabel="Open Email app"
                >
                  <Ionicons name="mail-outline" size={18} color={colors.onPrimary} />
                  <Text style={styles.primaryActionText}>Open Email app</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {parsed.type === 'wifi' ? (
            <View style={styles.detailCard}>
              <Text style={styles.sectionLabel}>Network name (SSID)</Text>
              <Text style={styles.detailValue} selectable>{parsed.wifi?.ssid || 'Unknown'}</Text>

              <Text style={styles.sectionLabel}>Security</Text>
              <Text style={styles.detailValue}>
                {parsed.wifi?.auth || 'Unknown'}
                {parsed.wifi?.hidden ? ' (Hidden network)' : ''}
              </Text>

              {parsed.wifi?.password ? (
                <>
                  <Text style={styles.sectionLabel}>Password</Text>
                  <View style={styles.passwordRow}>
                    <Text style={styles.detailValue} selectable={showWifiPassword}>
                      {showWifiPassword ? parsed.wifi.password : '••••••••••••'}
                    </Text>
                  </View>
                  <View style={styles.wifiButtons}>
                    <Pressable
                      style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
                      onPress={() => setShowWifiPassword((prev) => !prev)}
                      accessibilityRole="button"
                      accessibilityLabel={showWifiPassword ? 'Hide password' : 'Show password'}
                    >
                      <Ionicons
                        name={showWifiPassword ? 'eye-off-outline' : 'eye-outline'}
                        size={18}
                        color={colors.primary}
                      />
                      <Text style={styles.secondaryBtnText}>
                        {showWifiPassword ? 'Hide' : 'Show'}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
                      onPress={() => handleCopy(parsed.wifi.password, true, 'Password copied')}
                      accessibilityRole="button"
                      accessibilityLabel="Copy WiFi password"
                    >
                      <Ionicons name="copy-outline" size={18} color={colors.primary} />
                      <Text style={styles.secondaryBtnText}>Copy password</Text>
                    </Pressable>
                  </View>
                </>
              ) : null}
            </View>
          ) : null}

          {parsed.type === 'contact' ? (
            <View style={styles.detailCard}>
              <Text style={styles.sectionLabel}>Name</Text>
              <Text style={styles.detailValue} selectable>{parsed.contact?.name}</Text>

              {parsed.contact?.org ? (
                <>
                  <Text style={styles.sectionLabel}>Organisation</Text>
                  <Text style={styles.detailValue} selectable>{parsed.contact.org}</Text>
                </>
              ) : null}

              {parsed.contact?.phones?.length > 0 ? (
                <>
                  <Text style={styles.sectionLabel}>Phone</Text>
                  {parsed.contact.phones.map((p, i) => (
                    <Text key={`ph-${i}`} style={styles.detailValue} selectable>{p}</Text>
                  ))}
                </>
              ) : null}

              {parsed.contact?.emails?.length > 0 ? (
                <>
                  <Text style={styles.sectionLabel}>Email</Text>
                  {parsed.contact.emails.map((e, i) => (
                    <Text key={`em-${i}`} style={styles.detailValue} selectable>{e}</Text>
                  ))}
                </>
              ) : null}

              {parsed.contact?.address ? (
                <>
                  <Text style={styles.sectionLabel}>Address</Text>
                  <Text style={styles.detailValue} selectable>{parsed.contact.address}</Text>
                </>
              ) : null}

              {parsed.contact?.website ? (
                <>
                  <Text style={styles.sectionLabel}>Website</Text>
                  <Text style={styles.detailValue} selectable>{parsed.contact.website}</Text>
                </>
              ) : null}

              <Pressable
                style={({ pressed }) => [styles.primaryAction, pressed && styles.primaryPressed]}
                onPress={handleSaveContact}
                accessibilityRole="button"
                accessibilityLabel="Save contact"
              >
                <Ionicons name="person-add-outline" size={18} color={colors.onPrimary} />
                <Text style={styles.primaryActionText}>Save contact</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.detailCard}>
            <Text style={styles.sectionLabel}>Full text</Text>
            <Text style={styles.rawText} selectable>
              {parsed.raw}
            </Text>
          </View>

          <View style={styles.commonActions}>
            <Pressable
              style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              onPress={() =>
                handleCopy(
                  parsed.raw,
                  parsed.type === 'wifi' || parsed.type === 'payment',
                  'Copied full text'
                )
              }
              accessibilityRole="button"
              accessibilityLabel="Copy full text"
            >
              <Ionicons name="copy-outline" size={18} color={colors.primary} />
              <Text style={styles.secondaryBtnText}>Copy</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              onPress={handleShare}
              accessibilityRole="button"
              accessibilityLabel="Share QR text"
            >
              <Ionicons name="share-social-outline" size={18} color={colors.primary} />
              <Text style={styles.secondaryBtnText}>Share</Text>
            </Pressable>
          </View>
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: bottomPadding }]}>
          {showScanAgain ? (
            <Pressable
              style={({ pressed }) => [styles.footerPrimary, pressed && styles.primaryPressed]}
              onPress={onScanAgain}
              accessibilityRole="button"
              accessibilityLabel="Scan again"
            >
              <Ionicons name="qr-code-outline" size={18} color={colors.onPrimary} />
              <Text style={styles.primaryActionText}>Scan again</Text>
            </Pressable>
          ) : null}
          <Pressable
            style={({ pressed }) => [styles.footerSecondary, pressed && styles.pressed]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Text style={styles.footerSecondaryText}>Close</Text>
          </Pressable>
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
    headerSpacer: {
      width: SIZES.minTouchTarget - 4,
    },
    title: {
      fontSize: 19,
      fontWeight: '700',
      color: colors.text,
    },
    scroll: {
      flex: 1,
    },
    content: {
      padding: SPACING.lg,
      gap: SPACING.md,
    },
    typePill: {
      alignSelf: 'flex-start',
      backgroundColor: colors.primarySoft,
      borderRadius: RADII.pill,
      paddingHorizontal: SPACING.md,
      paddingVertical: 6,
    },
    typePillText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primary,
    },
    copiedBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.successSoft,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      borderRadius: RADII.md,
    },
    copiedText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.success,
    },
    paymentCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      backgroundColor: colors.warningSoft,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      borderRadius: RADII.md,
      padding: SPACING.md,
    },
    paymentText: {
      flex: 1,
      fontSize: 15,
      fontWeight: '700',
      color: colors.warningText,
    },
    detailCard: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.lg,
      gap: 6,
      ...shadows.card,
    },
    sectionLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textMuted,
      textTransform: 'uppercase',
      marginTop: 4,
    },
    detailValue: {
      fontSize: 15,
      color: colors.text,
      lineHeight: 21,
    },
    urlText: {
      fontSize: 15,
      color: colors.text,
      lineHeight: 22,
    },
    urlHostBold: {
      fontWeight: '800',
      color: colors.primary,
    },
    warningBox: {
      backgroundColor: colors.warningSoft,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      borderRadius: RADII.md,
      padding: SPACING.md,
      marginTop: SPACING.xs,
      gap: 4,
    },
    warningText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.warningText,
      lineHeight: 18,
    },
    rawText: {
      fontSize: 14,
      color: colors.text,
      lineHeight: 20,
    },
    passwordRow: {
      paddingVertical: 4,
    },
    wifiButtons: {
      flexDirection: 'row',
      gap: SPACING.sm,
      marginTop: SPACING.xs,
    },
    primaryAction: {
      marginTop: SPACING.sm,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.md,
      backgroundColor: colors.primaryBg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    primaryPressed: {
      backgroundColor: colors.primaryPressed,
    },
    primaryActionText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    commonActions: {
      flexDirection: 'row',
      gap: SPACING.md,
    },
    secondaryBtn: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    secondaryBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.primary,
    },
    pressed: {
      opacity: 0.75,
    },
    footer: {
      flexDirection: 'row',
      gap: SPACING.md,
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.md,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    footerPrimary: {
      flex: 1.3,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      backgroundColor: colors.primaryBg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    footerSecondary: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    footerSecondaryText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.textSecondary,
    },
  });
