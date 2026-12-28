// SignaturePadModal.jsx - Draw or import reusable transparent "Signature image" stamps.
// Never calls it a certified or digital signature. Supports Black or Blue ink.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import { SIGNATURE_COLORS } from '../services/editLayerService';
import {
  removeWhiteBackgroundToPngBase64,
  strokesToSignaturePngBase64,
} from '../services/editRenderService';
import {
  deleteSignature,
  loadSignatureBase64Map,
  loadSignatures,
  saveSignature,
} from '../services/signatureService';

const PAD_HEIGHT = 200;

function StrokePreview({ strokes, width, height, color }) {
  if (!width || !height) {
    return null;
  }
  const elements = [];
  strokes.forEach((stroke, sIdx) => {
    const pts = stroke.points || [];
    for (let i = 1; i < pts.length; i += 1) {
      const x1 = pts[i - 1].x * width;
      const y1 = pts[i - 1].y * height;
      const x2 = pts[i].x * width;
      const y2 = pts[i].y * height;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 0.5) continue;
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      elements.push(
        <View
          key={`seg-${sIdx}-${i}`}
          style={{
            position: 'absolute',
            left: (x1 + x2) / 2 - len / 2,
            top: (y1 + y2) / 2 - 2,
            width: len + 2,
            height: 4,
            borderRadius: 2,
            backgroundColor: color,
            transform: [{ rotate: `${angle}deg` }],
          }}
        />
      );
    }
  });
  return <View style={StyleSheet.absoluteFill} pointerEvents="none">{elements}</View>;
}

export function SignaturePadModal({ visible, onSelectSignature, onClose }) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);
  const insets = useSafeAreaInsets();
  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);

  const [tab, setTab] = useState('saved'); // 'saved' | 'draw'
  const [signatures, setSignatures] = useState([]);
  const [b64Map, setB64Map] = useState({});
  const [inkColor, setInkColor] = useState(SIGNATURE_COLORS[0].hex);
  const [sigName, setSigName] = useState('');
  const [strokes, setStrokes] = useState([]);
  const [activeStroke, setActiveStroke] = useState(null);
  const [padLayout, setPadLayout] = useState({ width: 0, height: PAD_HEIGHT });
  const [isBusy, setIsBusy] = useState(false);

  const padRef = useRef({ width: 0, height: PAD_HEIGHT });
  const activePointsRef = useRef([]);

  const refresh = useCallback(async () => {
    setIsBusy(true);
    try {
      const list = await loadSignatures();
      const map = await loadSignatureBase64Map(list);
      setSignatures(list);
      setB64Map(map);
      if (list.length === 0) {
        setTab('draw');
      }
    } finally {
      setIsBusy(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      setStrokes([]);
      setActiveStroke(null);
      setSigName('');
      setInkColor(SIGNATURE_COLORS[0].hex);
      refresh();
    }
  }, [visible, refresh]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          const w = Math.max(1, padRef.current.width);
          const h = Math.max(1, padRef.current.height);
          const pt = {
            x: Math.max(0, Math.min(1, locationX / w)),
            y: Math.max(0, Math.min(1, locationY / h)),
          };
          activePointsRef.current = [pt];
          setActiveStroke({ points: [pt] });
        },
        onPanResponderMove: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          const w = Math.max(1, padRef.current.width);
          const h = Math.max(1, padRef.current.height);
          const pt = {
            x: Math.max(0, Math.min(1, locationX / w)),
            y: Math.max(0, Math.min(1, locationY / h)),
          };
          const prev = activePointsRef.current[activePointsRef.current.length - 1];
          if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.004) {
            return;
          }
          activePointsRef.current = [...activePointsRef.current, pt];
          setActiveStroke({ points: activePointsRef.current });
        },
        onPanResponderRelease: () => {
          const pts = activePointsRef.current;
          if (pts.length >= 2) {
            setStrokes((prev) => [...prev, { points: pts }]);
          }
          activePointsRef.current = [];
          setActiveStroke(null);
        },
        onPanResponderTerminate: () => {
          activePointsRef.current = [];
          setActiveStroke(null);
        },
      }),
    []
  );

  const handleSaveDrawn = async () => {
    if (strokes.length === 0) {
      Alert.alert('Signature empty', 'Draw your signature on the box first.');
      return;
    }
    setIsBusy(true);
    try {
      const { pngBase64, aspectRatio } = strokesToSignaturePngBase64(strokes, 600, 240);
      const saved = await saveSignature({
        name: sigName || `Signature ${signatures.length + 1}`,
        pngBase64,
        aspectRatio,
      });
      setSignatures(saved.signatures);
      setB64Map((prev) => ({ ...prev, [saved.signature.id]: saved.pngBase64 }));
      setStrokes([]);
      onSelectSignature?.({
        signature: saved.signature,
        pngBase64: saved.pngBase64,
        color: inkColor,
      });
    } catch (error) {
      Alert.alert('Could not save', error?.message || 'Please try drawing your signature again.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleImportPhoto = async () => {
    setIsBusy(true);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Allow photo library access to import a signature photo.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: false,
        quality: 1,
      });
      if (res?.canceled || !res?.assets?.[0]?.uri) {
        return;
      }
      const { pngBase64, aspectRatio } = await removeWhiteBackgroundToPngBase64(res.assets[0].uri);
      const saved = await saveSignature({
        name: sigName || `Imported ${signatures.length + 1}`,
        pngBase64,
        aspectRatio,
      });
      setSignatures(saved.signatures);
      setB64Map((prev) => ({ ...prev, [saved.signature.id]: saved.pngBase64 }));
      setTab('saved');
      Alert.alert('Signature imported', 'White background was removed. Tap it to place on the page.');
    } catch (error) {
      Alert.alert(
        'Import failed',
        error?.message || 'Use a clear photo of dark ink on plain white paper.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleDelete = (item) => {
    Alert.alert('Delete signature image?', `Remove "${item.name}" from this phone?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const remaining = await deleteSignature(item.id);
          setSignatures(remaining);
          setB64Map((prev) => {
            const copy = { ...prev };
            delete copy[item.id];
            return copy;
          });
        },
      },
    ]);
  };

  const displayedStrokes = activeStroke ? [...strokes, activeStroke] : strokes;

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: topPadding }]}>
        <View style={styles.header}>
          <Pressable
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close signature screen"
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.headerTitleBox}>
            <Text style={styles.title}>Signature image</Text>
            <Text style={styles.subtitle}>Not a certified digital signature</Text>
          </View>
          <View style={styles.iconSpacer} />
        </View>

        <View style={styles.tabRow}>
          <Pressable
            style={[styles.tabBtn, tab === 'saved' && styles.tabBtnActive]}
            onPress={() => setTab('saved')}
            accessibilityRole="button"
          >
            <Text style={[styles.tabText, tab === 'saved' && styles.tabTextActive]}>
              Saved ({signatures.length})
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tabBtn, tab === 'draw' && styles.tabBtnActive]}
            onPress={() => setTab('draw')}
            accessibilityRole="button"
          >
            <Text style={[styles.tabText, tab === 'draw' && styles.tabTextActive]}>
              Draw new
            </Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.colorCard}>
            <Text style={styles.label}>Ink colour</Text>
            <View style={styles.colorRow}>
              {SIGNATURE_COLORS.map((c) => {
                const selected = inkColor === c.hex;
                return (
                  <Pressable
                    key={c.id}
                    style={[styles.colorChip, selected && styles.colorChipSelected]}
                    onPress={() => setInkColor(c.hex)}
                    accessibilityRole="button"
                    accessibilityLabel={`${c.label} ink`}
                  >
                    <View style={[styles.colorDot, { backgroundColor: c.hex }]} />
                    <Text style={[styles.colorText, selected && styles.colorTextSelected]}>
                      {c.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {tab === 'draw' ? (
            <View style={styles.drawSection}>
              <Text style={styles.label}>Name (optional)</Text>
              <TextInput
                style={styles.input}
                value={sigName}
                onChangeText={setSigName}
                placeholder="e.g. Official signature"
                placeholderTextColor={colors.textMuted}
                maxLength={40}
              />

              <Text style={styles.label}>Sign inside the box</Text>
              <View
                style={styles.padBox}
                onLayout={(e) => {
                  const { width, height } = e.nativeEvent.layout;
                  if (width > 0 && height > 0) {
                    padRef.current = { width, height };
                    setPadLayout({ width, height });
                  }
                }}
                {...panResponder.panHandlers}
              >
                <View style={styles.signLine} pointerEvents="none" />
                {displayedStrokes.length === 0 ? (
                  <Text style={styles.padHint} pointerEvents="none">
                    Draw here with your finger
                  </Text>
                ) : null}
                <StrokePreview
                  strokes={displayedStrokes}
                  width={padLayout.width}
                  height={padLayout.height}
                  color={inkColor}
                />
              </View>

              <View style={styles.rowButtons}>
                <Pressable
                  style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
                  onPress={() => setStrokes([])}
                  disabled={strokes.length === 0 || isBusy}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.textSecondary} />
                  <Text style={styles.secondaryText}>Clear</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
                  onPress={handleSaveDrawn}
                  disabled={isBusy}
                >
                  {isBusy ? (
                    <ActivityIndicator size="small" color={colors.onPrimary} />
                  ) : (
                    <>
                      <Ionicons name="checkmark" size={18} color={colors.onPrimary} />
                      <Text style={styles.primaryText}>Save & place</Text>
                    </>
                  )}
                </Pressable>
              </View>

              <Pressable
                style={({ pressed }) => [styles.importBtn, pressed && styles.pressed]}
                onPress={handleImportPhoto}
                disabled={isBusy}
              >
                <Ionicons name="image-outline" size={18} color={colors.primary} />
                <Text style={styles.importText}>Import photo (removes white background)</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.savedList}>
              {isBusy && signatures.length === 0 ? (
                <ActivityIndicator size="large" color={colors.primary} />
              ) : signatures.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyText}>No saved signature images yet.</Text>
                </View>
              ) : (
                signatures.map((item) => {
                  const b64 = b64Map[item.id];
                  return (
                    <View key={item.id} style={styles.sigCard}>
                      <Pressable
                        style={styles.sigPreviewWrap}
                        onPress={() =>
                          b64 &&
                          onSelectSignature?.({
                            signature: item,
                            pngBase64: b64,
                            color: inkColor,
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Place signature image ${item.name}`}
                      >
                        {b64 ? (
                          <Image
                            source={{ uri: `data:image/png;base64,${b64}` }}
                            style={styles.sigImage}
                            tintColor={inkColor}
                            resizeMode="contain"
                          />
                        ) : null}
                      </Pressable>
                      <View style={styles.sigFooter}>
                        <Text style={styles.sigName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Pressable
                          style={({ pressed }) => [styles.delBtn, pressed && styles.pressed]}
                          onPress={() => handleDelete(item)}
                          accessibilityRole="button"
                          accessibilityLabel={`Delete ${item.name}`}
                        >
                          <Ionicons name="trash-outline" size={18} color={colors.danger} />
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}

              <Pressable
                style={({ pressed }) => [styles.importBtn, pressed && styles.pressed]}
                onPress={handleImportPhoto}
                disabled={isBusy}
              >
                <Ionicons name="image-outline" size={18} color={colors.primary} />
                <Text style={styles.importText}>Import photo (removes white background)</Text>
              </Pressable>
            </View>
          )}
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
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    iconBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconSpacer: {
      width: 44,
    },
    headerTitleBox: {
      flex: 1,
      alignItems: 'center',
    },
    title: {
      fontSize: 18,
      fontWeight: '700',
      color: colors.text,
    },
    subtitle: {
      fontSize: 11,
      fontWeight: '500',
      color: colors.textMuted,
    },
    tabRow: {
      flexDirection: 'row',
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.md,
      gap: SPACING.sm,
    },
    tabBtn: {
      flex: 1,
      minHeight: 40,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tabBtnActive: {
      backgroundColor: colors.primaryBg,
      borderColor: colors.primaryBg,
    },
    tabText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    tabTextActive: {
      color: colors.onPrimary,
    },
    scroll: {
      flex: 1,
    },
    content: {
      padding: SPACING.lg,
      gap: SPACING.md,
    },
    colorCard: {
      backgroundColor: colors.card,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.md,
      gap: SPACING.sm,
    },
    label: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textSecondary,
    },
    colorRow: {
      flexDirection: 'row',
      gap: SPACING.sm,
    },
    colorChip: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs + 2,
      minHeight: 40,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
    },
    colorChipSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    colorDot: {
      width: 14,
      height: 14,
      borderRadius: 7,
    },
    colorText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.text,
    },
    colorTextSelected: {
      color: colors.primary,
      fontWeight: '700',
    },
    drawSection: {
      gap: SPACING.sm + 2,
    },
    input: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: RADII.md,
      paddingHorizontal: SPACING.md,
      minHeight: 44,
      fontSize: 14,
      color: colors.text,
    },
    padBox: {
      width: '100%',
      height: PAD_HEIGHT,
      backgroundColor: colors.paper,
      borderRadius: RADII.lg,
      borderWidth: 1.5,
      borderColor: colors.border,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      ...shadows.card,
    },
    signLine: {
      position: 'absolute',
      left: 24,
      right: 24,
      bottom: 42,
      height: 1,
      backgroundColor: '#CBD5E1',
    },
    padHint: {
      color: '#64748B',
      fontSize: 14,
      fontWeight: '500',
    },
    rowButtons: {
      flexDirection: 'row',
      gap: SPACING.sm,
    },
    secondaryBtn: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    secondaryText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    primaryBtn: {
      flex: 1.6,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      backgroundColor: colors.primaryBg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    primaryText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    importBtn: {
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingHorizontal: SPACING.md,
    },
    importText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.primary,
    },
    savedList: {
      gap: SPACING.md,
    },
    sigCard: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
      ...shadows.card,
    },
    sigPreviewWrap: {
      height: 110,
      backgroundColor: colors.paper,
      alignItems: 'center',
      justifyContent: 'center',
      padding: SPACING.md,
    },
    sigImage: {
      width: '100%',
      height: '100%',
    },
    sigFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs + 2,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    sigName: {
      flex: 1,
      fontSize: 14,
      fontWeight: '600',
      color: colors.text,
    },
    delBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyBox: {
      backgroundColor: colors.card,
      borderRadius: RADII.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.xl,
      alignItems: 'center',
    },
    emptyText: {
      fontSize: 14,
      color: colors.textMuted,
    },
    pressed: {
      opacity: 0.78,
    },
  });
