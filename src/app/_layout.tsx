import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider } from 'expo-sqlite';
import { DATABASE_NAME, migrateDatabase } from '@/data/database';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ReminderProvider } from '@/features/ReminderProvider';
import { AppearanceProvider, usePalette } from '@/features/appearance/AppearanceProvider';
import { textOnColor } from '@/data/themeContrast';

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

export default function Layout() {
  return (
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabase}>
      <AuthProvider>
        <ReminderProvider />
        <AppearanceProvider><ThemedNavigation /></AppearanceProvider>
      </AuthProvider>
    </SQLiteProvider>
  );
}
