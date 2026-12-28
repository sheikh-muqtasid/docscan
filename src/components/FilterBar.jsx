import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RADII, SPACING, useTheme } from '../constants/theme';
import { FILTERS } from '../services/filterService';

export function FilterBar({
  activeFilter,
  onSelectFilter,
  onApplyToAll,
  showApplyAll = false,
  disabled = false,
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.container}>
      <View style={styles.chipsRow}>
        {FILTERS.map((filter) => {
          const isSelected = filter.id === activeFilter;
          return (
            <Pressable
              key={filter.id}
              style={({ pressed }) => [
                styles.chip,
                isSelected && styles.chipSelected,
                pressed && !disabled && !isSelected && styles.chipPressed,
                disabled && styles.disabled,
              ]}
              onPress={() => onSelectFilter?.(filter.id)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={`${filter.label} filter`}
              accessibilityState={{ selected: isSelected, disabled }}
            >
              <Text style={[styles.chipText, isSelected && styles.chipTextSelected]} numberOfLines={1}>
                {filter.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {showApplyAll ? (
        <Pressable
          style={({ pressed }) => [
            styles.applyAllButton,
            pressed && !disabled && styles.applyAllPressed,
            disabled && styles.disabled,
          ]}
          onPress={onApplyToAll}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Apply filter to all pages"
        >
          <Text style={styles.applyAllText}>Apply to all</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    container: {
      gap: SPACING.xs + 2,
    },
    chipsRow: {
      flexDirection: 'row',
      gap: SPACING.xs + 1,
    },
    chip: {
      flex: 1,
      minHeight: 38,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 4,
    },
    chipSelected: {
      backgroundColor: colors.primaryBg,
      borderColor: colors.primaryBg,
    },
    chipPressed: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    chipText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.text,
    },
    chipTextSelected: {
      color: colors.onPrimary,
    },
    applyAllButton: {
      alignSelf: 'flex-end',
      minHeight: 30,
      paddingHorizontal: SPACING.md,
      borderRadius: RADII.pill,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    applyAllPressed: {
      opacity: 0.78,
    },
    applyAllText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.primary,
    },
    disabled: {
      opacity: 0.45,
    },
  });
