import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider } from 'expo-sqlite';
import { DATABASE_NAME, migrateDatabase } from '@/data/database';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { ReminderProvider } from '@/features/ReminderProvider';
import { AppearanceProvider, useAppearance, usePalette } from '@/features/appearance/AppearanceProvider';
import { textOnColor } from '@/data/themeContrast';
import { StartupScreen } from '@/components/StartupScreen';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

// Keep the native launch screen visible until the first React view is laid out.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function ThemedNavigation() {
  const palette = usePalette();
  const base = palette.isDark ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: palette.secondary, background: palette.background,
      card: palette.surface, text: palette.text, border: palette.border, notification: palette.danger } }}>
      <StatusBar style={textOnColor(palette.chrome) === '#FFFFFF' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerStyle: { backgroundColor: palette.chrome }, headerTintColor: palette.onChrome,
        contentStyle: { backgroundColor: palette.background } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="auth" options={{ title: 'Conta', presentation: 'modal' }} />
        <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
        <Stack.Screen name="subjects/[id]" options={{ title: 'Disciplina' }} />
        <Stack.Screen name="notes/[id]" options={{ title: 'Anotações' }} />
        <Stack.Screen name="notebooks" options={{ title: 'Anotações' }} />
        <Stack.Screen name="note-trash" options={{ title: 'Lixeira de anotações' }} />
        <Stack.Screen name="backups" options={{ title: 'Backup e restauração' }} />
        <Stack.Screen name="appearance" options={{ title: 'Aparência' }} />
      </Stack>
    </ThemeProvider>
  );
}

function StartupGate({ onStarted, minimumElapsed }: { onStarted: () => void; minimumElapsed: boolean }) {
  const { isReady, ownerId } = useAuth();
  const { ready } = useAppearance();
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (minimumElapsed && isReady && (!ownerId || ready)) { setOpened(true); onStarted(); }
  }, [minimumElapsed, isReady, ownerId, ready, onStarted]);
  return opened ? <View style={StyleSheet.absoluteFill} onLayout={() => { void SplashScreen.hideAsync().catch(() => undefined); }}>
    <ThemedNavigation />
  </View> : null;
}

export default function Layout() {
  const [started, setStarted] = useState(false);
  const [minimumElapsed, setMinimumElapsed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onStarted = useCallback(() => setStarted(true), []);
  const onStartupLayout = useCallback(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
    if (!timer.current) timer.current = setTimeout(() => setMinimumElapsed(true), 1200);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (
    <View style={styles.root}>
      {!started && <StartupScreen onReady={onStartupLayout} />}
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabase}>
      <AuthProvider>
        <ReminderProvider />
        <AppearanceProvider><StartupGate onStarted={onStarted} minimumElapsed={minimumElapsed} /></AppearanceProvider>
      </AuthProvider>
    </SQLiteProvider>
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: '#123A70' } });
