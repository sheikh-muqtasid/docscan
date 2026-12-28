// QrScannerModal.jsx - Full-screen QR camera scanner using expo-camera (offline).
// Reads each code ONCE, pauses camera in background or when closed, supports Torch & Gallery.
// Camera viewfinder stays dark in both themes; permission screen adapts to the active theme.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RADII, SIZES, SPACING, useTheme } from '../constants/theme';
import { scanQrFromImageUri } from '../services/qrService';

export function QrScannerModal({
  visible,
  scanEnabled = true,
  onCodesDetected,
  onClose,
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [torchOn, setTorchOn] = useState(false);
  const [appIsActive, setAppIsActive] = useState(AppState.currentState === 'active');
  const [isScanningGallery, setIsScanningGallery] = useState(false);
  const hasLockedRef = useRef(false);

  // Pause camera when app moves to background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      setAppIsActive(nextState === 'active');
    });
    return () => {
      sub.remove();
    };
  }, []);

  // Reset scan lock whenever scanner opens or "Scan again" re-enables scanning.
  useEffect(() => {
    if (visible && scanEnabled) {
      hasLockedRef.current = false;
    }
    if (!visible) {
      setTorchOn(false);
      hasLockedRef.current = false;
    }
  }, [visible, scanEnabled]);

  // Request camera permission automatically when opening if not yet asked.
  useEffect(() => {
    if (visible && permission && !permission.granted && permission.canAskAgain) {
      requestPermission();
    }
  }, [visible, permission, requestPermission]);

  const handleBarcodeScanned = useCallback(
    (result) => {
      if (hasLockedRef.current || !scanEnabled) {
        return;
      }
      const value = typeof result?.data === 'string' ? result.data : '';
      if (!value) {
        return;
      }
      hasLockedRef.current = true;
      Vibration.vibrate(50);
      setTorchOn(false);
      onCodesDetected?.([value], 'camera');
    },
    [onCodesDetected, scanEnabled]
  );

  const handleGalleryScan = useCallback(async () => {
    if (isScanningGallery) {
      return;
    }
    setIsScanningGallery(true);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Allow photo library access to scan a QR picture.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: false,
        quality: 1,
      });
      if (result?.canceled) {
        return;
      }
      const uri = result?.assets?.[0]?.uri;
      if (!uri) {
        return;
      }
      const codes = await scanQrFromImageUri(uri);
      if (codes.length === 0) {
        Alert.alert('No QR code found', 'No QR code found. Try a clearer picture.');
        return;
      }
      Vibration.vibrate(50);
      setTorchOn(false);
      onCodesDetected?.(codes, 'gallery');
    } catch {
      Alert.alert('Scan failed', 'Could not read QR codes from that image.');
    } finally {
      setIsScanningGallery(false);
    }
  }, [isScanningGallery, onCodesDetected]);

  const topPadding = Math.max(insets.top, SPACING.md);
  const bottomPadding = Math.max(insets.bottom, SPACING.lg);
  const cameraActive = visible && appIsActive && Boolean(permission?.granted) && scanEnabled;

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.screen}>
        {permission?.granted ? (
          <>
            {cameraActive ? (
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                enableTorch={torchOn}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={scanEnabled && !hasLockedRef.current ? handleBarcodeScanned : undefined}
              />
            ) : (
              <View style={styles.pausedBg} />
            )}

            <View style={styles.overlay} pointerEvents="box-none">
              <View style={[styles.topBar, { paddingTop: topPadding }]}>
                <Pressable
                  style={({ pressed }) => [styles.roundBtn, pressed && styles.roundPressed]}
                  onPress={() => setTorchOn((prev) => !prev)}
                  accessibilityRole="button"
                  accessibilityLabel={torchOn ? 'Turn torch off' : 'Turn torch on'}
                >
                  <Ionicons
                    name={torchOn ? 'flash' : 'flash-outline'}
                    size={22}
                    color={torchOn ? '#FACC15' : '#FFFFFF'}
                  />
                </Pressable>

                <Pressable
                  style={({ pressed }) => [styles.roundBtn, pressed && styles.roundPressed]}
                  onPress={onClose}
                  accessibilityRole="button"
                  accessibilityLabel="Close QR scanner"
                >
                  <Ionicons name="close" size={24} color="#FFFFFF" />
                </Pressable>
              </View>

              <View style={styles.centerZone} pointerEvents="none">
                <View style={styles.frame}>
                  <View style={[styles.corner, styles.cornerTL]} />
                  <View style={[styles.corner, styles.cornerTR]} />
                  <View style={[styles.corner, styles.cornerBL]} />
                  <View style={[styles.corner, styles.cornerBR]} />
                </View>
                <Text style={styles.hintText}>Point at a QR code</Text>
              </View>

              <View style={[styles.bottomBar, { paddingBottom: bottomPadding }]}>
                <Pressable
                  style={({ pressed }) => [styles.actionBtn, pressed && styles.roundPressed]}
                  onPress={handleGalleryScan}
                  disabled={isScanningGallery}
                  accessibilityRole="button"
                  accessibilityLabel="Scan QR from gallery"
                >
                  {isScanningGallery ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="images-outline" size={20} color="#FFFFFF" />
                  )}
                  <Text style={styles.actionText}>Gallery</Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [styles.actionBtn, pressed && styles.roundPressed]}
                  onPress={onClose}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                >
                  <Ionicons name="close-circle-outline" size={20} color="#FFFFFF" />
                  <Text style={styles.actionText}>Close</Text>
                </Pressable>
              </View>
            </View>
          </>
        ) : (
          <View style={[styles.permissionScreen, { paddingTop: topPadding, paddingBottom: bottomPadding }]}>
            <View style={styles.permissionBox}>
              <View style={styles.permIconCircle}>
                <Ionicons name="camera-outline" size={38} color={colors.primary} />
              </View>
              <Text style={styles.permTitle}>Camera access needed</Text>
              <Text style={styles.permText}>
                Camera permission is turned off. Open Settings to allow the camera, or pick a QR picture from your gallery.
              </Text>

              <Pressable
                style={({ pressed }) => [styles.permPrimary, pressed && styles.permPrimaryPressed]}
                onPress={() => Linking.openSettings()}
                accessibilityRole="button"
                accessibilityLabel="Open settings"
              >
                <Text style={styles.permPrimaryText}>Open settings</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [styles.permSecondary, pressed && styles.permSecondaryPressed]}
                onPress={handleGalleryScan}
                disabled={isScanningGallery}
                accessibilityRole="button"
                accessibilityLabel="Gallery"
              >
                {isScanningGallery ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Text style={styles.permSecondaryText}>Gallery</Text>
                )}
              </Pressable>

              <Pressable
                style={styles.permCancel}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Text style={styles.permCancelText}>Close</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const FRAME_SIZE = 240;
const CORNER_LEN = 28;
const CORNER_THICK = 4;

const createStyles = (colors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: '#000000',
    },
    pausedBg: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: '#0F172A',
    },
    overlay: {
      ...StyleSheet.absoluteFillObject,
      justifyContent: 'space-between',
    },
    topBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.lg,
      paddingBottom: SPACING.md,
    },
    roundBtn: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: 'rgba(15, 23, 42, 0.65)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    roundPressed: {
      opacity: 0.7,
    },
    centerZone: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.lg,
    },
    frame: {
      width: FRAME_SIZE,
      height: FRAME_SIZE,
      position: 'relative',
    },
    corner: {
      position: 'absolute',
      width: CORNER_LEN,
      height: CORNER_LEN,
      borderColor: '#FFFFFF',
    },
    cornerTL: {
      top: 0,
      left: 0,
      borderTopWidth: CORNER_THICK,
      borderLeftWidth: CORNER_THICK,
      borderTopLeftRadius: 8,
    },
    cornerTR: {
      top: 0,
      right: 0,
      borderTopWidth: CORNER_THICK,
      borderRightWidth: CORNER_THICK,
      borderTopRightRadius: 8,
    },
    cornerBL: {
      bottom: 0,
      left: 0,
      borderBottomWidth: CORNER_THICK,
      borderLeftWidth: CORNER_THICK,
      borderBottomLeftRadius: 8,
    },
    cornerBR: {
      bottom: 0,
      right: 0,
      borderBottomWidth: CORNER_THICK,
      borderRightWidth: CORNER_THICK,
      borderBottomRightRadius: 8,
    },
    hintText: {
      color: '#FFFFFF',
      fontSize: 16,
      fontWeight: '600',
      backgroundColor: 'rgba(15, 23, 42, 0.6)',
      paddingHorizontal: SPACING.lg,
      paddingVertical: SPACING.sm,
      borderRadius: RADII.pill,
    },
    bottomBar: {
      flexDirection: 'row',
      justifyContent: 'space-evenly',
      paddingHorizontal: SPACING.xl,
      paddingTop: SPACING.lg,
      gap: SPACING.md,
    },
    actionBtn: {
      flex: 1,
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.pill,
      backgroundColor: 'rgba(15, 23, 42, 0.72)',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs + 2,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.28)',
    },
    actionText: {
      color: '#FFFFFF',
      fontSize: 15,
      fontWeight: '600',
    },
    permissionScreen: {
      flex: 1,
      backgroundColor: colors.background,
      justifyContent: 'center',
      paddingHorizontal: SPACING.xl,
    },
    permissionBox: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      padding: SPACING.xl,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      gap: SPACING.md,
    },
    permIconCircle: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    permTitle: {
      fontSize: 20,
      fontWeight: '700',
      color: colors.text,
      textAlign: 'center',
    },
    permText: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    permPrimary: {
      width: '100%',
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      backgroundColor: colors.primaryBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    permPrimaryPressed: {
      backgroundColor: colors.primaryPressed,
    },
    permPrimaryText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    permSecondary: {
      width: '100%',
      minHeight: SIZES.minTouchTarget,
      borderRadius: RADII.lg,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    permSecondaryPressed: {
      opacity: 0.78,
    },
    permSecondaryText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.primary,
    },
    permCancel: {
      minHeight: 40,
      paddingHorizontal: SPACING.lg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    permCancelText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textSecondary,
    },
  });
