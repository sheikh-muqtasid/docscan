import { useMemo } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';
import { RADII, SPACING, useTheme } from '../constants/theme';

export function LoadingOverlay({ visible, message = 'Please wait...' }) {
  const { colors, shadows } = useTheme();
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows]);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={styles.box}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.message}>{message}</Text>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors, shadows) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: colors.overlay,
      alignItems: 'center',
      justifyContent: 'center',
      padding: SPACING.xl,
    },
    box: {
      backgroundColor: colors.card,
      borderRadius: RADII.lg,
      paddingVertical: SPACING.xl,
      paddingHorizontal: SPACING.xxl,
      alignItems: 'center',
      minWidth: 180,
      borderWidth: 1,
      borderColor: colors.border,
      ...shadows.modal,
    },
    message: {
      marginTop: SPACING.md,
      fontSize: 15,
      fontWeight: '500',
      color: colors.text,
      textAlign: 'center',
    },
  });
