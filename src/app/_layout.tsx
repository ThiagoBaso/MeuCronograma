import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { DATABASE_NAME, migrateDatabase } from '@/data/database';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ReminderProvider } from '@/features/ReminderProvider';

export default function Layout() {
  return (
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabase}>
      <AuthProvider>
        <ReminderProvider />
        <Stack screenOptions={{ headerStyle: { backgroundColor: '#1A4B8C' }, headerTintColor: '#fff' }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="auth" options={{ title: 'Conta', presentation: 'modal' }} />
          <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
          <Stack.Screen name="subjects/[id]" options={{ title: 'Disciplina' }} />
          <Stack.Screen name="notes/[id]" options={{ title: 'Anotações' }} />
          <Stack.Screen name="notebooks" options={{ title: 'Anotações' }} />
          <Stack.Screen name="note-trash" options={{ title: 'Lixeira de anotações' }} />
          <Stack.Screen name="backups" options={{ title: 'Backup e restauração' }} />
        </Stack>
      </AuthProvider>
    </SQLiteProvider>
  );
}
