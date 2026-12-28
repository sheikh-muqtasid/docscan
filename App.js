// Entry component for DocScan; wraps the app in GestureHandlerRootView, SafeAreaProvider,
// ThemeProvider, privacy hardening (FLAG_SECURE + temp cleanup), and optional App Lock.

import 'react-native-gesture-handler';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LockScreen } from './src/components/LockScreen';
import { LoginScreen } from './src/components/LoginScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { loadAccount } from './src/services/authService';
import { clearTempCacheFiles, setSecureScreen } from './src/services/cryptoService';
import { loadLockConfigSync, shouldRelockOnForeground } from './src/services/lockService';
import { loadSettingsSync, saveSettings } from './src/services/settingsService';
import { clearOldEnhancedCache } from './src/services/thumbnailService';
import { ThemeProvider, useTheme } from './src/theme/ThemeProvider';

function AppRoot() {
  const { colors } = useTheme();
  const [account, setAccount] = useState(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [isLocked, setIsLocked] = useState(() => loadLockConfigSync().enabled);
  const backgroundAtRef = useRef(0);

  useEffect(() => {
    clearOldEnhancedCache();
    clearTempCacheFiles();
    const { blockScreenshots } = loadSettingsSync();
    setSecureScreen(blockScreenshots);
    loadAccount()
      .then((acc) => setAccount(acc))
      .finally(() => setAuthLoaded(true));
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const cfg = loadLockConfigSync();
      if (nextState === 'background') {
        clearTempCacheFiles();
        if (cfg.enabled) {
          backgroundAtRef.current = Date.now();
        }
      } else if (nextState === 'active') {
        const { blockScreenshots } = loadSettingsSync();
        setSecureScreen(blockScreenshots);
        if (cfg.enabled && backgroundAtRef.current > 0) {
          if (shouldRelockOnForeground(backgroundAtRef.current, Date.now(), cfg.timeoutSeconds)) {
            setIsLocked(true);
          }
          backgroundAtRef.current = 0;
        }
      }
    });
    return () => sub.remove();
  }, []);

  const handleAccountChange = useCallback(async (nextAccount) => {
    setAccount(nextAccount || null);
    if (nextAccount?.name) {
      const current = loadSettingsSync();
      if (!current.watermarkUserName) {
        try {
          await saveSettings({ watermarkUserName: nextAccount.name });
        } catch {
          // Ignore settings write error.
        }
      }
    }
  }, []);

  if (!authLoaded) {
    return (
      <View style={[styles.splash, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!account) {
    return <LoginScreen onSignedIn={handleAccountChange} />;
  }

  return (
    <>
      <HomeScreen account={account} onAccountChange={handleAccountChange} />
      <LockScreen visible={isLocked} onUnlock={() => setIsLocked(false)} />
    </>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AppRoot />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
