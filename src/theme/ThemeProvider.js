// ThemeProvider.js - Light and Dark palettes (WCAG >= 4.5:1), instant switching, and SystemUI sync.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { StatusBar } from 'expo-status-bar';
import { loadSettingsSync, saveSettings } from '../services/settingsService';

export const lightColors = {
  primary: '#2563EB',
  primaryBg: '#2563EB',
  primaryPressed: '#1D4ED8',
  primaryDisabled: '#93C5FD',
  primarySoft: '#EFF6FF',
  onPrimary: '#FFFFFF',
  background: '#F8FAFC',
  card: '#FFFFFF',
  paper: '#FFFFFF',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#526174',
  border: '#E2E8F0',
  danger: '#B91C1C',
  dangerSoft: '#FEE2E2',
  success: '#15803D',
  successSoft: '#DCFCE7',
  warning: '#D97706',
  warningSoft: '#FEF3C7',
  warningBorder: '#FDE68A',
  warningText: '#92400E',
  warningStrong: '#B45309',
  onWarning: '#FFFFFF',
  overlay: 'rgba(15, 23, 42, 0.55)',
  badgeBg: 'rgba(15, 23, 42, 0.78)',
  badgeText: '#FFFFFF',
  shadow: '#0F172A',
};

export const darkColors = {
  primary: '#60A5FA',
  primaryBg: '#2563EB',
  primaryPressed: '#1D4ED8',
  primaryDisabled: '#334155',
  primarySoft: '#1E293B',
  onPrimary: '#FFFFFF',
  background: '#0B1120',
  card: '#131C31',
  paper: '#FFFFFF', // Scanned pages stay on white background; never inverted.
  text: '#F1F5F9',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  border: '#263449',
  danger: '#F87171',
  dangerSoft: '#450A0A',
  success: '#4ADE80',
  successSoft: '#052E16',
  warning: '#FBBF24',
  warningSoft: '#422006',
  warningBorder: '#854D0E',
  warningText: '#FDE68A',
  warningStrong: '#F59E0B',
  onWarning: '#0F172A',
  overlay: 'rgba(2, 6, 23, 0.72)',
  badgeBg: 'rgba(2, 6, 23, 0.85)',
  badgeText: '#F8FAFC',
  shadow: '#000000',
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
};

export const SIZES = {
  minTouchTarget: 48,
  primaryButtonHeight: 54,
};

export function createShadows(colors) {
  return {
    card: {
      shadowColor: colors.shadow,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.1,
      shadowRadius: 8,
      elevation: 2,
    },
    button: {
      shadowColor: colors.primaryBg,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.24,
      shadowRadius: 10,
      elevation: 4,
    },
    modal: {
      shadowColor: colors.shadow,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.24,
      shadowRadius: 24,
      elevation: 8,
    },
  };
}

const ThemeContext = createContext({
  themeMode: 'system',
  isDark: false,
  colors: lightColors,
  shadows: createShadows(lightColors),
  setThemeMode: () => {},
});

export function ThemeProvider({ children }) {
  const systemScheme = useColorScheme();
  // Read synchronously on mount so dark-mode users avoid a white startup flash.
  const [themeMode, setThemeModeState] = useState(() => loadSettingsSync().themeMode);

  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');
  const colors = isDark ? darkColors : lightColors;
  const shadows = useMemo(() => createShadows(colors), [colors]);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  const setThemeMode = useCallback(async (nextMode) => {
    setThemeModeState(nextMode);
    try {
      await saveSettings({ themeMode: nextMode });
    } catch (error) {
      console.warn('Could not save theme choice:', error?.message || 'unknown_error');
    }
  }, []);

  const value = useMemo(
    () => ({ themeMode, isDark, colors, shadows, setThemeMode }),
    [themeMode, isDark, colors, shadows, setThemeMode]
  );

  return (
    <ThemeContext.Provider value={value}>
      <StatusBar style={isDark ? 'light' : 'dark'} backgroundColor={colors.background} />
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
