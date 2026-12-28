// UrduOcrTestModal.jsx - Debug-only Phase 3.2 Urdu OCR accuracy test harness.
// Clearly reports that Tesseract urd native engine is NOT bundled in release builds yet.
// Computes exact CER (%) and WER (%) against supplied ground truth toward the <= 10% CER target.

import { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import {
  computeCerPercent,
  computeWerPercent,
  summarizeBenchmarkRuns,
} from '../services/urduOcrMetrics';

export function UrduOcrTestModal({ visible, onClose }) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const insets = useSafeAreaInsets();
  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);

  const [groundTruth, setGroundTruth] = useState('');
  const [ocrOutput, setOcrOutput] = useState('');
  const [runs, setRuns] = useState([]);

  const summary = useMemo(() => summarizeBenchmarkRuns(runs), [runs]);

  const handleScoreSample = () => {
    if (!groundTruth.trim()) return;
    const cer = computeCerPercent(groundTruth, ocrOutput);
    const wer = computeWerPercent(groundTruth, ocrOutput);
    setRuns((prev) => [
      { id: Date.now(), cer, wer, elapsedMs: 0 },
      ...prev,
    ]);
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: topPadding }]}>
        <View style={styles.header}>
          <Pressable style={styles.iconBtn} onPress={onClose}>
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>Urdu OCR Test (Debug only)</Text>
          <View style={styles.spacer} />
        </View>

        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}>
          <View style={styles.noticeCard}>
            <Ionicons name="warning-outline" size={20} color={colors.warningText} />
            <Text style={styles.noticeText}>
              Status: Tesseract native library + urd.traineddata model (~15 MB) are NOT bundled yet. ML Kit Text Recognition does not support Urdu script. Use this screen to record CER/WER scores on ≥ 30 real pages before deciding whether to ship Urdu OCR (Beta).
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              Summary: {summary.count} / 30 pages
            </Text>
            <Text style={styles.statText}>Average CER: {summary.avgCer}% (target ≤ 10%)</Text>
            <Text style={styles.statText}>Average WER: {summary.avgWer}%</Text>
            <Text style={styles.statText}>
              Decision gate: {summary.passesTarget ? 'PASSES target' : 'Needs ≥ 30 pages and ≤ 10% CER'}
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>Ground truth (correct Urdu text)</Text>
            <TextInput
              style={styles.input}
              value={groundTruth}
              onChangeText={setGroundTruth}
              placeholder="درست اردو متن یہاں چسپاں کریں..."
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
            />
            <Text style={styles.label}>OCR output to score</Text>
            <TextInput
              style={styles.input}
              value={ocrOutput}
              onChangeText={setOcrOutput}
              placeholder="OCR نتیجہ یہاں چسپاں کریں..."
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
            />
            <Pressable style={styles.btn} onPress={handleScoreSample}>
              <Text style={styles.btnText}>Score sample (CER / WER)</Text>
            </Pressable>
          </View>

          {runs.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Recent scores</Text>
              {runs.slice(0, 10).map((r, i) => (
                <Text key={r.id} style={styles.statText}>
                  #{runs.length - i}: CER {r.cer}% • WER {r.wer}%
                </Text>
              ))}
            </View>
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
    title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: colors.text },
    content: { padding: SPACING.lg, gap: SPACING.md },
    noticeCard: {
      flexDirection: 'row',
      gap: SPACING.sm,
      backgroundColor: colors.warningSoft,
      borderWidth: 1,
      borderColor: colors.warningBorder,
      borderRadius: RADII.md,
      padding: SPACING.md,
    },
    noticeText: { flex: 1, fontSize: 13, color: colors.warningText, lineHeight: 19 },
    card: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.md,
      gap: SPACING.xs + 2,
      ...shadows.card,
    },
    cardTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
    statText: { fontSize: 13, color: colors.textSecondary },
    label: { fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginTop: 4 },
    input: {
      minHeight: 88,
      backgroundColor: colors.background,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.md,
      fontSize: 14,
      color: colors.text,
      textAlign: 'right',
      writingDirection: 'rtl',
    },
    btn: {
      marginTop: 6,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      backgroundColor: colors.primaryBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    btnText: { fontSize: 14, fontWeight: '700', color: colors.onPrimary },
  });
