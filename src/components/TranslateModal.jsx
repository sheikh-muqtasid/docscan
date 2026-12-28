// TranslateModal.jsx - On-device English <-> Urdu translation using Google ML Kit Translation.
// Downloads ~30 MB models only with user permission (Wi-Fi-only option). Works offline afterwards.

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import {
  OFFICE_MIME_TYPES,
  buildDocxBytes,
  saveAndShareOfficeFile,
  saveOfficeFileToPhone,
} from '../services/officeExportService';
import {
  GOOGLE_TRANSLATION_ATTRIBUTION,
  MODEL_APPROX_SIZE_MB,
  TRANSLATION_DISCLAIMER,
  deleteTranslationModel,
  downloadTranslationModel,
  getTranslationModelStatus,
  translateTextOffline,
} from '../services/translationService';

export function TranslateModal({ visible, initialText = '', initialSource = 'en', onClose }) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const insets = useSafeAreaInsets();
  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);

  const [sourceLang, setSourceLang] = useState('en');
  const [inputText, setInputText] = useState('');
  const [outputText, setOutputText] = useState('');
  const [wifiOnly, setWifiOnly] = useState(true);
  const [models, setModels] = useState({ en: false, ur: false, nativeAvailable: true });
  const [isBusy, setIsBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('');

  const targetLang = sourceLang === 'en' ? 'ur' : 'en';

  const refreshModels = useCallback(async () => {
    try {
      const status = await getTranslationModelStatus();
      setModels(status);
    } catch {
      // Keep previous status.
    }
  }, []);

  useEffect(() => {
    if (visible) {
      setSourceLang(initialSource === 'ur' ? 'ur' : 'en');
      setInputText(String(initialText || ''));
      setOutputText('');
      refreshModels();
    }
  }, [visible, initialText, initialSource, refreshModels]);

  const handleDownloadModel = (langCode) => {
    const label = langCode === 'en' ? 'English' : 'Urdu';
    Alert.alert(
      `Download ${label} model?`,
      `About ${MODEL_APPROX_SIZE_MB} MB will be downloaded once so translation works offline.${
        wifiOnly ? ' (Wi-Fi only is ON.)' : ''
      }`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Download',
          onPress: async () => {
            setIsBusy(true);
            setBusyLabel(`Downloading ${label} model (~${MODEL_APPROX_SIZE_MB} MB)...`);
            try {
              await downloadTranslationModel(langCode, wifiOnly);
              await refreshModels();
            } catch (error) {
              Alert.alert('Download failed', error?.message || 'Could not download model.');
            } finally {
              setIsBusy(false);
              setBusyLabel('');
            }
          },
        },
      ]
    );
  };

  const handleDeleteModel = async (langCode) => {
    setIsBusy(true);
    setBusyLabel('Removing model...');
    try {
      await deleteTranslationModel(langCode);
      await refreshModels();
    } catch (error) {
      Alert.alert('Remove failed', error?.message || 'Could not remove model.');
    } finally {
      setIsBusy(false);
      setBusyLabel('');
    }
  };

  const handleTranslate = async () => {
    const clean = inputText.trim();
    if (!clean) {
      Alert.alert('Nothing to translate', 'Enter or paste text first.');
      return;
    }
    if (!models.en || !models.ur) {
      Alert.alert(
        'Models required',
        `Download both English and Urdu models (~${MODEL_APPROX_SIZE_MB} MB each) to translate offline.`
      );
      return;
    }
    setIsBusy(true);
    setBusyLabel('Translating offline...');
    try {
      const result = await translateTextOffline({
        text: clean,
        sourceLang,
        targetLang,
      });
      setOutputText(result);
    } catch (error) {
      Alert.alert('Translation failed', error?.message || 'Could not translate text.');
    } finally {
      setIsBusy(false);
      setBusyLabel('');
    }
  };

  const handleCopy = async () => {
    if (!outputText.trim()) return;
    await Clipboard.setStringAsync(outputText);
    Alert.alert('Copied', 'Translation copied to clipboard.');
  };

  const handleShare = async () => {
    if (!outputText.trim()) return;
    await Share.share({ message: outputText });
  };

  const handleExportDocx = async () => {
    if (!outputText.trim()) return;
    setIsBusy(true);
    setBusyLabel('Creating Word file...');
    try {
      const bytes = await buildDocxBytes({
        pages: [{ text: `${inputText.trim()}\n\n---\n\n${outputText.trim()}` }],
        includeImages: false,
      });
      const fileName = `DocScan_translation_${Date.now()}.docx`;
      const mimeType = OFFICE_MIME_TYPES.docx;
      Alert.alert('Word file ready', 'Save this file to your phone or share it?', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Share',
          onPress: async () => {
            try {
              await saveAndShareOfficeFile({
                bytes,
                fileName,
                mimeType,
                dialogTitle: 'Export translation (.docx)',
              });
            } catch (error) {
              Alert.alert('Share failed', error?.message || 'Could not share file.');
            }
          },
        },
        {
          text: 'Save to phone',
          onPress: async () => {
            try {
              const res = await saveOfficeFileToPhone({ bytes, fileName, mimeType });
              if (res.saved) {
                Alert.alert(
                  'Saved to phone',
                  `${res.fileName} was saved in ${res.folder || 'Documents/DocScan'}. It stays on your phone even if you uninstall DocScan.`
                );
              }
            } catch (error) {
              Alert.alert('Save failed', error?.message || 'Could not save file to that folder.');
            }
          },
        },
      ]);
    } catch (error) {
      Alert.alert('Export failed', error?.message || 'Could not create Word document.');
    } finally {
      setIsBusy(false);
      setBusyLabel('');
    }
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: topPadding }]}>
        <View style={styles.header}>
          <Pressable style={styles.iconBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close translation">
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>Translate (Offline)</Text>
          <View style={styles.iconSpacer} />
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.warningCard}>
            <Ionicons name="information-circle-outline" size={18} color={colors.warningText} />
            <Text style={styles.warningText}>{TRANSLATION_DISCLAIMER}</Text>
          </View>

          <View style={styles.card}>
            <View style={styles.modelHeader}>
              <Text style={styles.sectionTitle}>Language models (~{MODEL_APPROX_SIZE_MB} MB each)</Text>
              <View style={styles.wifiRow}>
                <Text style={styles.wifiLabel}>Wi-Fi only</Text>
                <Switch
                  value={wifiOnly}
                  onValueChange={setWifiOnly}
                  trackColor={{ false: colors.border, true: colors.primaryDisabled }}
                  thumbColor={wifiOnly ? colors.primary : colors.card}
                />
              </View>
            </View>

            <View style={styles.modelRow}>
              <View style={styles.modelChip}>
                <Text style={styles.modelName}>English</Text>
                <Text style={styles.modelState}>{models.en ? 'Downloaded' : 'Not downloaded'}</Text>
                {models.en ? (
                  <Pressable onPress={() => handleDeleteModel('en')}>
                    <Text style={styles.modelDelete}>Remove</Text>
                  </Pressable>
                ) : (
                  <Pressable style={styles.dlBtn} onPress={() => handleDownloadModel('en')}>
                    <Text style={styles.dlText}>Download</Text>
                  </Pressable>
                )}
              </View>

              <View style={styles.modelChip}>
                <Text style={styles.modelName}>Urdu</Text>
                <Text style={styles.modelState}>{models.ur ? 'Downloaded' : 'Not downloaded'}</Text>
                {models.ur ? (
                  <Pressable onPress={() => handleDeleteModel('ur')}>
                    <Text style={styles.modelDelete}>Remove</Text>
                  </Pressable>
                ) : (
                  <Pressable style={styles.dlBtn} onPress={() => handleDownloadModel('ur')}>
                    <Text style={styles.dlText}>Download</Text>
                  </Pressable>
                )}
              </View>
            </View>
          </View>

          <View style={styles.dirRow}>
            <Text style={styles.dirText}>{sourceLang === 'en' ? 'English' : 'Urdu'}</Text>
            <Pressable
              style={styles.swapBtn}
              onPress={() => {
                setSourceLang((prev) => (prev === 'en' ? 'ur' : 'en'));
                setInputText(outputText || inputText);
                setOutputText('');
              }}
            >
              <Ionicons name="swap-horizontal" size={18} color={colors.primary} />
            </Pressable>
            <Text style={styles.dirText}>{targetLang === 'en' ? 'English' : 'Urdu'}</Text>
          </View>

          {sourceLang === 'ur' ? (
            <Text style={styles.noteText}>
              Urdu-to-English from scanned photos waits for the Phase 3.2 Urdu OCR decision. Type or paste Urdu text here.
            </Text>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.label}>Original ({sourceLang === 'en' ? 'English' : 'Urdu'})</Text>
            <TextInput
              style={[
                styles.textArea,
                sourceLang === 'ur' && styles.rtlInput,
              ]}
              value={inputText}
              onChangeText={setInputText}
              placeholder={sourceLang === 'en' ? 'Enter English text...' : 'اردو متن درج کریں...'}
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
            />
          </View>

          <Pressable
            style={[styles.primaryBtn, isBusy && styles.disabled]}
            onPress={handleTranslate}
            disabled={isBusy}
          >
            {isBusy ? (
              <>
                <ActivityIndicator size="small" color={colors.onPrimary} />
                <Text style={styles.primaryText}>{busyLabel || 'Working...'}</Text>
              </>
            ) : (
              <>
                <Ionicons name="language-outline" size={18} color={colors.onPrimary} />
                <Text style={styles.primaryText}>Translate</Text>
              </>
            )}
          </Pressable>

          <View style={styles.card}>
            <Text style={styles.label}>Translation ({targetLang === 'en' ? 'English' : 'Urdu'})</Text>
            <TextInput
              style={[
                styles.textArea,
                targetLang === 'ur' && styles.rtlInput,
              ]}
              value={outputText}
              onChangeText={setOutputText}
              placeholder="Translation will appear here..."
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
            />
            {outputText.trim() ? (
              <View style={styles.actionRow}>
                <Pressable style={styles.secBtn} onPress={handleCopy}>
                  <Ionicons name="copy-outline" size={16} color={colors.primary} />
                  <Text style={styles.secText}>Copy</Text>
                </Pressable>
                <Pressable style={styles.secBtn} onPress={handleShare}>
                  <Ionicons name="share-social-outline" size={16} color={colors.primary} />
                  <Text style={styles.secText}>Share</Text>
                </Pressable>
                <Pressable style={styles.secBtn} onPress={handleExportDocx}>
                  <Ionicons name="document-text-outline" size={16} color={colors.primary} />
                  <Text style={styles.secText}>.docx</Text>
                </Pressable>
              </View>
            ) : null}
          </View>

          <Text style={styles.attribution}>{GOOGLE_TRANSLATION_ATTRIBUTION}</Text>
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
    iconSpacer: { width: 44 },
    title: { flex: 1, textAlign: 'center', fontSize: 18, fontWeight: '700', color: colors.text },
    scroll: { flex: 1 },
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
      padding: SPACING.md,
      gap: SPACING.sm,
      ...shadows.card,
    },
    modelHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
    sectionTitle: { fontSize: 12, fontWeight: '700', color: colors.textSecondary, flex: 1 },
    wifiRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    wifiLabel: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
    modelRow: { flexDirection: 'row', gap: SPACING.sm },
    modelChip: {
      flex: 1,
      backgroundColor: colors.background,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.sm,
      alignItems: 'center',
      gap: 4,
    },
    modelName: { fontSize: 14, fontWeight: '700', color: colors.text },
    modelState: { fontSize: 11, color: colors.textMuted },
    dlBtn: {
      paddingHorizontal: SPACING.md,
      paddingVertical: 5,
      borderRadius: RADII.pill,
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    dlText: { fontSize: 11, fontWeight: '700', color: colors.primary },
    modelDelete: { fontSize: 11, fontWeight: '700', color: colors.danger, paddingVertical: 4 },
    dirRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.md },
    dirText: { fontSize: 15, fontWeight: '700', color: colors.text, minWidth: 72, textAlign: 'center' },
    swapBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    noteText: { fontSize: 12, color: colors.textMuted, textAlign: 'center' },
    label: { fontSize: 12, fontWeight: '700', color: colors.textSecondary },
    textArea: {
      minHeight: 110,
      backgroundColor: colors.background,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.md,
      fontSize: 14,
      color: colors.text,
    },
    rtlInput: { textAlign: 'right', writingDirection: 'rtl' },
    primaryBtn: {
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      backgroundColor: colors.primaryBg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    primaryText: { fontSize: 15, fontWeight: '700', color: colors.onPrimary },
    actionRow: { flexDirection: 'row', gap: SPACING.sm },
    secBtn: {
      flex: 1,
      minHeight: 38,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    secText: { fontSize: 12, fontWeight: '700', color: colors.primary },
    attribution: { fontSize: 11, color: colors.textMuted, textAlign: 'center', marginTop: 4 },
    disabled: { opacity: 0.6 },
  });
