import { useEffect, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import { clearAiOcrKey, loadAiOcrKey, saveAiOcrKey } from '../services/aiOcrService';
import { PAGE_SIZE_OPTIONS } from '../services/pdfService';
import { formatDateTime } from '../utils/format';

const THEME_OPTIONS = [
  { id: 'system', label: 'System default' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

export function SettingsModal({
  visible,
  pdfPageSize,
  onChangePdfPageSize,
  watermarkUserName = '',
  watermarkOffice = '',
  onChangeWatermarkIdentity,
  historyEnabled,
  historyItems = [],
  onToggleHistory,
  onClearHistory,
  onSelectHistoryItem,
  onOpenTranslate,
  onOpenUrduTest,
  onOpenAppLock,
  account = null,
  onOpenAccount,
  blockScreenshots = false,
  onToggleBlockScreenshots,
  onClose,
}) {
  const insets = useSafeAreaInsets();
  const { colors, shadows, themeMode, setThemeMode } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);
  const [aiKeyInput, setAiKeyInput] = useState('');
  const [aiKeySaved, setAiKeySaved] = useState(false);

  useEffect(() => {
    if (!visible) return;
    loadAiOcrKey().then((k) => {
      setAiKeyInput(k);
      setAiKeySaved(Boolean(k));
    });
  }, [visible]);

  const handleSaveAiKey = async () => {
    try {
      const saved = await saveAiOcrKey(aiKeyInput);
      setAiKeySaved(Boolean(saved));
      Alert.alert(saved ? 'Saved' : 'Cleared', saved ? 'Gemini API key saved encrypted on this phone.' : 'AI OCR API key removed.');
    } catch {
      Alert.alert('Error', 'Could not save API key.');
    }
  };

  const handleClearAiKey = async () => {
    await clearAiOcrKey();
    setAiKeyInput('');
    setAiKeySaved(false);
    Alert.alert('Cleared', 'AI OCR API key removed.');
  };

  const appVersion = Constants.expoConfig?.version || '1.7.0';
  const versionCode = Constants.expoConfig?.android?.versionCode || 10;

  const confirmClear = () => {
    Alert.alert('Clear QR history?', 'All saved QR scan history will be deleted from this phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear all', style: 'destructive', onPress: () => onClearHistory?.() },
    ]);
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: topPadding }]}>
        <View style={styles.header}>
          <Pressable
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>Settings</Text>
          <View style={styles.spacer} />
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
            <Text style={styles.rowTitle}>Account (Gmail login)</Text>
            <Text style={styles.rowSubtitle}>
              {account
                ? `Signed in as ${account.email}`
                : 'Optional basic login. Documents always stay offline and encrypted on this phone.'}
            </Text>
            <Pressable
              style={({ pressed }) => [styles.segmentBtn, pressed && styles.pressed]}
              onPress={onOpenAccount}
              accessibilityRole="button"
              accessibilityLabel="Open Account settings"
            >
              <Text style={styles.segmentText}>
                {account ? 'Manage Google account' : 'Sign in with Gmail'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.rowTitle}>Theme</Text>
            <Text style={styles.rowSubtitle}>
              Applies immediately. Scanned pages and PDFs always stay white.
            </Text>
            <View style={styles.segmentRow}>
              {THEME_OPTIONS.map((opt) => {
                const selected = themeMode === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    style={[styles.segmentBtn, selected && styles.segmentSelected]}
                    onPress={() => setThemeMode(opt.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${opt.label} theme`}
                    accessibilityState={{ selected }}
                  >
                    <Text
                      style={[styles.segmentText, selected && styles.segmentTextSelected]}
                      numberOfLines={1}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.rowTitle}>Default PDF page size</Text>
            <Text style={styles.rowSubtitle}>
              Auto A4 matches portrait or landscape for each page separately.
            </Text>
            <View style={styles.segmentRow}>
              {PAGE_SIZE_OPTIONS.map((opt) => {
                const selected = pdfPageSize === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    style={[styles.segmentBtn, selected && styles.segmentSelected]}
                    onPress={() => onChangePdfPageSize?.(opt.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${opt.label} page size`}
                    accessibilityState={{ selected }}
                  >
                    <Text
                      style={[styles.segmentText, selected && styles.segmentTextSelected]}
                      numberOfLines={1}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.rowTitle}>Traceable watermark identity</Text>
            <Text style={styles.rowSubtitle}>
              Required for traceable watermarks. Added when exporting or sharing.
            </Text>
            <TextInput
              style={styles.input}
              value={watermarkUserName}
              onChangeText={(val) => onChangeWatermarkIdentity?.({ watermarkUserName: val })}
              placeholder="User name"
              placeholderTextColor={colors.textMuted}
              maxLength={60}
              accessibilityLabel="Watermark user name"
            />
            <TextInput
              style={styles.input}
              value={watermarkOffice}
              onChangeText={(val) => onChangeWatermarkIdentity?.({ watermarkOffice: val })}
              placeholder="Office / Department"
              placeholderTextColor={colors.textMuted}
              maxLength={80}
              accessibilityLabel="Watermark office"
            />
          </View>

          <View style={styles.card}>
            <View style={styles.toggleRow}>
              <View style={styles.toggleText}>
                <Text style={styles.rowTitle}>Save QR scan history</Text>
                <Text style={styles.rowSubtitle}>
                  Off by default. Keeps the last 50 scans on this phone only. WiFi passwords and payment codes are never saved.
                </Text>
              </View>
              <Switch
                value={historyEnabled}
                onValueChange={onToggleHistory}
                trackColor={{ false: colors.border, true: colors.primaryDisabled }}
                thumbColor={historyEnabled ? colors.primary : colors.card}
                accessibilityLabel="Save QR scan history"
              />
            </View>
          </View>

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>QR History ({historyItems.length})</Text>
            {historyItems.length > 0 ? (
              <Pressable
                style={({ pressed }) => [styles.clearBtn, pressed && styles.pressed]}
                onPress={confirmClear}
                accessibilityRole="button"
                accessibilityLabel="Clear all QR history"
              >
                <Text style={styles.clearText}>Clear all</Text>
              </Pressable>
            ) : null}
          </View>

          {historyItems.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                {historyEnabled ? 'No QR scans saved yet.' : 'QR history is turned off.'}
              </Text>
            </View>
          ) : (
            <View style={styles.historyList}>
              {historyItems.map((item) => (
                <Pressable
                  key={item.id}
                  style={({ pressed }) => [styles.historyItem, pressed && styles.pressed]}
                  onPress={() => onSelectHistoryItem?.(item.raw)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open saved ${item.label}`}
                >
                  <View style={styles.historyMeta}>
                    <Text style={styles.historyLabel}>{item.label}</Text>
                    <Text style={styles.historyDate}>{formatDateTime(item.createdAt)}</Text>
                  </View>
                  <Text style={styles.historyPreview} numberOfLines={2}>
                    {item.raw}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.rowTitle}>Protection</Text>
            <Pressable
              style={({ pressed }) => [styles.segmentBtn, pressed && styles.pressed]}
              onPress={onOpenAppLock}
              accessibilityRole="button"
              accessibilityLabel="Open App Lock settings"
            >
              <Text style={styles.segmentText}>App Lock (PIN & fingerprint)</Text>
            </Pressable>
            <View style={styles.toggleRow}>
              <View style={styles.toggleText}>
                <Text style={styles.rowTitle}>Block screenshots & hide in recents</Text>
                <Text style={styles.rowSubtitle}>
                  Off by default. Turn on to hide scanned documents from screenshots and the recent-apps switcher.
                </Text>
              </View>
              <Switch
                value={blockScreenshots}
                onValueChange={onToggleBlockScreenshots}
                trackColor={{ false: colors.border, true: colors.primaryDisabled }}
                thumbColor={blockScreenshots ? colors.primary : colors.card}
                accessibilityLabel="Block screenshots and hide in recents"
              />
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.rowTitle}>Offline tools</Text>
            <Pressable
              style={({ pressed }) => [styles.segmentBtn, pressed && styles.pressed]}
              onPress={onOpenTranslate}
              accessibilityRole="button"
              accessibilityLabel="Open offline English and Urdu translator"
            >
              <Text style={styles.segmentText}>Translate (English ↔ Urdu)</Text>
            </Pressable>
            {__DEV__ ? (
              <Pressable
                style={({ pressed }) => [styles.segmentBtn, pressed && styles.pressed]}
                onPress={onOpenUrduTest}
                accessibilityRole="button"
                accessibilityLabel="Open debug Urdu OCR accuracy test"
              >
                <Text style={styles.segmentText}>Urdu OCR Test (Debug only)</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.rowTitle}>High-Accuracy AI OCR (Optional, Online)</Text>
            <Text style={styles.rowSubtitle}>
              For Urdu Nastaliq & handwriting. Enter your free Gemini API key (aistudio.google.com/apikey). Stored encrypted on this phone; only used when you tap AI OCR.
            </Text>
            <TextInput
              style={styles.input}
              value={aiKeyInput}
              onChangeText={setAiKeyInput}
              placeholder="Paste Gemini API key (AIza...)"
              placeholderTextColor={colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Gemini API key"
            />
            <View style={styles.segmentRow}>
              <Pressable
                style={({ pressed }) => [styles.segmentBtn, styles.segmentSelected, pressed && styles.pressed]}
                onPress={handleSaveAiKey}
                accessibilityRole="button"
                accessibilityLabel="Save AI OCR key"
              >
                <Text style={[styles.segmentText, styles.segmentTextSelected]}>
                  {aiKeySaved ? 'Update key' : 'Save key'}
                </Text>
              </Pressable>
              {aiKeySaved ? (
                <Pressable
                  style={({ pressed }) => [styles.segmentBtn, pressed && styles.pressed]}
                  onPress={handleClearAiKey}
                  accessibilityRole="button"
                  accessibilityLabel="Remove AI OCR key"
                >
                  <Text style={styles.segmentText}>Remove</Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <View style={styles.versionBox}>
            <Text style={styles.versionTitle}>DocScan</Text>
            <Text style={styles.versionText}>
              Version {appVersion} (build {versionCode})
            </Text>
          </View>
        </ScrollView>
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
    scroll: {
      flex: 1,
    },
    content: {
      padding: SPACING.lg,
      gap: SPACING.md,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.lg,
      gap: SPACING.xs + 2,
      ...shadows.card,
    },
    segmentRow: {
      flexDirection: 'row',
      gap: SPACING.xs + 2,
      marginTop: SPACING.xs,
    },
    segmentBtn: {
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
    segmentSelected: {
      backgroundColor: colors.primaryBg,
      borderColor: colors.primaryBg,
    },
    segmentText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.text,
    },
    segmentTextSelected: {
      color: colors.onPrimary,
    },
    toggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
    },
    toggleText: {
      flex: 1,
      gap: 4,
    },
    rowTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.text,
    },
    rowSubtitle: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.textSecondary,
    },
    input: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: RADII.md,
      paddingHorizontal: SPACING.md,
      minHeight: 42,
      fontSize: 14,
      color: colors.text,
      marginTop: 4,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: SPACING.xs,
    },
    sectionTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    clearBtn: {
      minHeight: 34,
      paddingHorizontal: SPACING.md,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.danger,
      backgroundColor: colors.dangerSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    clearText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.danger,
    },
    emptyBox: {
      backgroundColor: colors.card,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.lg,
      alignItems: 'center',
    },
    emptyText: {
      fontSize: 14,
      color: colors.textMuted,
    },
    historyList: {
      gap: SPACING.sm,
    },
    historyItem: {
      backgroundColor: colors.card,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.md,
      gap: 4,
    },
    historyMeta: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    historyLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.primary,
    },
    historyDate: {
      fontSize: 11,
      color: colors.textMuted,
    },
    historyPreview: {
      fontSize: 13,
      color: colors.text,
    },
    versionBox: {
      marginTop: SPACING.sm,
      alignItems: 'center',
      paddingVertical: SPACING.md,
      gap: 2,
    },
    versionTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    versionText: {
      fontSize: 13,
      color: colors.textMuted,
    },
    pressed: {
      opacity: 0.72,
    },
  });
