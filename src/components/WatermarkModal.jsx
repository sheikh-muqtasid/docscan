// WatermarkModal.jsx - Configure Normal or Traceable watermarks (single or tiled, page or all).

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
  DEFAULT_WATERMARK,
  buildTraceableWatermarkText,
  formatWatermarkTimestamp,
} from '../services/editLayerService';
import { loadSettingsSync } from '../services/settingsService';

const WM_COLORS = [
  { id: 'slate', label: 'Grey', hex: '#64748B' },
  { id: 'red', label: 'Red', hex: '#DC2626' },
  { id: 'blue', label: 'Blue', hex: '#1D4ED8' },
  { id: 'dark', label: 'Black', hex: '#0F172A' },
];

const SIZE_OPTIONS = [
  { id: 28, label: 'Small' },
  { id: 42, label: 'Medium' },
  { id: 60, label: 'Large' },
];

const OPACITY_OPTIONS = [
  { id: 0.15, label: '15%' },
  { id: 0.25, label: '25%' },
  { id: 0.4, label: '40%' },
];

const ANGLE_OPTIONS = [
  { id: 0, label: '0°' },
  { id: -35, label: '-35°' },
  { id: -45, label: '-45°' },
];

export function WatermarkModal({
  visible,
  initialWatermark,
  activePageIndex = 0,
  totalPages = 1,
  docId = '',
  onApply,
  onRemove,
  onClose,
}) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const insets = useSafeAreaInsets();
  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);

  const [mode, setMode] = useState('normal');
  const [text, setText] = useState('CONFIDENTIAL');
  const [color, setColor] = useState('#64748B');
  const [size, setSize] = useState(42);
  const [opacity, setOpacity] = useState(0.25);
  const [angle, setAngle] = useState(-35);
  const [tiled, setTiled] = useState(true);
  const [scope, setScope] = useState('all');
  const [userName, setUserName] = useState('');
  const [office, setOffice] = useState('');

  useEffect(() => {
    if (!visible) return;
    const settings = loadSettingsSync();
    setUserName(settings.watermarkUserName || '');
    setOffice(settings.watermarkOffice || '');
    const src = initialWatermark || DEFAULT_WATERMARK;
    setMode(src.mode === 'traceable' ? 'traceable' : 'normal');
    setText(src.text || 'CONFIDENTIAL');
    setColor(src.color || '#64748B');
    setSize(src.size || 42);
    setOpacity(src.opacity ?? 0.25);
    setAngle(Number.isFinite(src.angle) ? src.angle : -35);
    setTiled(src.tiled !== false);
    setScope(src.scope === 'page' ? 'page' : 'all');
  }, [visible, initialWatermark]);

  const handleApply = () => {
    if (mode === 'traceable') {
      if (!userName.trim() || !office.trim()) {
        Alert.alert(
          'Name and office required',
          'Go to Settings and fill in both User name and Office before adding a traceable watermark.'
        );
        return;
      }
      onApply?.({
        enabled: true,
        mode: 'traceable',
        text: '',
        userName: userName.trim(),
        office: office.trim(),
        color,
        size: size === 42 ? 26 : size === 28 ? 20 : 34,
        opacity,
        angle,
        tiled: true,
        scope: scope === 'page' ? 'page' : 'all',
        targetPageIndex: scope === 'page' ? activePageIndex : undefined,
      });
      return;
    }

    const clean = text.trim();
    if (!clean) {
      Alert.alert('Watermark text required', 'Enter text such as CONFIDENTIAL.');
      return;
    }
    onApply?.({
      enabled: true,
      mode: 'normal',
      text: clean,
      color,
      size,
      opacity,
      angle,
      tiled,
      scope: scope === 'page' ? 'page' : 'all',
      targetPageIndex: scope === 'page' ? activePageIndex : undefined,
    });
  };

  const traceablePreview =
    userName.trim() && office.trim()
      ? buildTraceableWatermarkText({
          userName,
          office,
          docId,
          timestamp: formatWatermarkTimestamp(),
        })
      : 'Set User name and Office in Settings';

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: topPadding }]}>
        <View style={styles.header}>
          <Pressable style={styles.iconBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close watermark">
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>Watermark</Text>
          <View style={styles.iconSpacer} />
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}>
          <View style={styles.segmentRow}>
            <Pressable
              style={[styles.segBtn, mode === 'normal' && styles.segActive]}
              onPress={() => setMode('normal')}
            >
              <Text style={[styles.segText, mode === 'normal' && styles.segTextActive]}>Normal</Text>
            </Pressable>
            <Pressable
              style={[styles.segBtn, mode === 'traceable' && styles.segActive]}
              onPress={() => setMode('traceable')}
            >
              <Text style={[styles.segText, mode === 'traceable' && styles.segTextActive]}>Traceable</Text>
            </Pressable>
          </View>

          {mode === 'normal' ? (
            <View style={styles.card}>
              <Text style={styles.label}>Watermark text</Text>
              <TextInput
                style={styles.input}
                value={text}
                onChangeText={setText}
                placeholder="CONFIDENTIAL"
                placeholderTextColor={colors.textMuted}
                maxLength={60}
              />
              <View style={styles.switchRow}>
                <Text style={styles.label}>Tile across page</Text>
                <Switch
                  value={tiled}
                  onValueChange={setTiled}
                  trackColor={{ false: colors.border, true: colors.primaryDisabled }}
                  thumbColor={tiled ? colors.primary : colors.card}
                />
              </View>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.label}>Traceable identity (from Settings)</Text>
              <View style={styles.previewBox}>
                <Text style={styles.previewText}>{traceablePreview}</Text>
              </View>
              <Text style={styles.disclosure}>
                A traceable watermark shows who exported a copy (with date, time, and short document ID). It does not prevent copying.
              </Text>
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.label}>Colour</Text>
            <View style={styles.segmentRow}>
              {WM_COLORS.map((c) => {
                const selected = color === c.hex;
                return (
                  <Pressable
                    key={c.id}
                    style={[styles.segBtn, selected && styles.segOutline]}
                    onPress={() => setColor(c.hex)}
                  >
                    <View style={[styles.dot, { backgroundColor: c.hex }]} />
                    <Text style={[styles.segText, selected && styles.segTextOutline]}>{c.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>Size</Text>
            <View style={styles.segmentRow}>
              {SIZE_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.id}
                  style={[styles.segBtn, size === opt.id && styles.segActive]}
                  onPress={() => setSize(opt.id)}
                >
                  <Text style={[styles.segText, size === opt.id && styles.segTextActive]}>{opt.label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Opacity</Text>
            <View style={styles.segmentRow}>
              {OPACITY_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.id}
                  style={[styles.segBtn, opacity === opt.id && styles.segActive]}
                  onPress={() => setOpacity(opt.id)}
                >
                  <Text style={[styles.segText, opacity === opt.id && styles.segTextActive]}>{opt.label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Angle</Text>
            <View style={styles.segmentRow}>
              {ANGLE_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.id}
                  style={[styles.segBtn, angle === opt.id && styles.segActive]}
                  onPress={() => setAngle(opt.id)}
                >
                  <Text style={[styles.segText, angle === opt.id && styles.segTextActive]}>{opt.label}</Text>
                </Pressable>
              ))}
            </View>

            {totalPages > 1 ? (
              <>
                <Text style={styles.label}>Apply to</Text>
                <View style={styles.segmentRow}>
                  <Pressable
                    style={[styles.segBtn, scope === 'all' && styles.segActive]}
                    onPress={() => setScope('all')}
                  >
                    <Text style={[styles.segText, scope === 'all' && styles.segTextActive]}>All pages</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.segBtn, scope === 'page' && styles.segActive]}
                    onPress={() => setScope('page')}
                  >
                    <Text style={[styles.segText, scope === 'page' && styles.segTextActive]}>
                      Page {activePageIndex + 1} only
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : null}
          </View>

          <View style={styles.actions}>
            {initialWatermark?.enabled ? (
              <Pressable style={styles.removeBtn} onPress={onRemove}>
                <Text style={styles.removeText}>Remove</Text>
              </Pressable>
            ) : null}
            <Pressable style={styles.applyBtn} onPress={handleApply}>
              <Text style={styles.applyText}>Apply watermark</Text>
            </Pressable>
          </View>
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
    card: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.lg,
      gap: SPACING.sm,
      ...shadows.card,
    },
    label: { fontSize: 13, fontWeight: '700', color: colors.textSecondary, marginTop: 2 },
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
    switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 },
    previewBox: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: RADII.md,
      padding: SPACING.md,
    },
    previewText: { fontSize: 13, fontWeight: '600', color: colors.text, lineHeight: 20 },
    disclosure: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
    segmentRow: { flexDirection: 'row', gap: SPACING.xs + 2 },
    segBtn: {
      flex: 1,
      minHeight: 38,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingHorizontal: 4,
    },
    segActive: { backgroundColor: colors.primaryBg, borderColor: colors.primaryBg },
    segOutline: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
    segText: { fontSize: 12, fontWeight: '600', color: colors.text },
    segTextActive: { color: colors.onPrimary },
    segTextOutline: { color: colors.primary, fontWeight: '700' },
    dot: { width: 10, height: 10, borderRadius: 5 },
    actions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.xs },
    removeBtn: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.danger,
      backgroundColor: colors.dangerSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    removeText: { fontSize: 15, fontWeight: '700', color: colors.danger },
    applyBtn: {
      flex: 1.6,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      backgroundColor: colors.primaryBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    applyText: { fontSize: 15, fontWeight: '700', color: colors.onPrimary },
  });
