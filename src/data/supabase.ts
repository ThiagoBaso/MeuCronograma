import 'react-native-url-polyfill/auto';

import * as SecureStore from 'expo-secure-store';
import { randomUUID } from 'expo-crypto';
import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

const secureSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    const manifest = await SecureStore.getItemAsync(`${key}:manifest`);
    if (!manifest) return null;
    const [version, countText] = manifest.split(':');
    const count = Number(countText);
    if (!version || !Number.isInteger(count) || count < 1 || count > 64) return null;
    const chunks = await Promise.all(Array.from({ length: count }, (_, index) =>
      SecureStore.getItemAsync(`${key}:${version}:${index}`),
    ));
    return chunks.every((chunk) => chunk !== null) ? chunks.join('') : null;
  },
  async setItem(key: string, value: string): Promise<void> {
    const manifestKey = `${key}:manifest`;
    const previous = await SecureStore.getItemAsync(manifestKey);
    const version = randomUUID();
    const chunks: string[] = [];
    let chunk = '';
    for (const character of value) {
      if (chunk.length + character.length > 400) {
        chunks.push(chunk);
        chunk = '';
      }
      chunk += character;
    }
    if (chunk || chunks.length === 0) chunks.push(chunk);
    if (chunks.length > 64) throw new Error('A sessão de autenticação excede o limite seguro de armazenamento.');
    for (let index = 0; index < chunks.length; index += 1) {
      await SecureStore.setItemAsync(`${key}:${version}:${index}`, chunks[index]);
    }
    await SecureStore.setItemAsync(manifestKey, `${version}:${chunks.length}`);
    if (previous) {
      const [oldVersion, oldCountText] = previous.split(':');
      const oldCount = Number(oldCountText);
      if (oldVersion && Number.isInteger(oldCount) && oldCount > 0 && oldCount <= 64) {
        await Promise.all(Array.from({ length: oldCount }, (_, index) =>
          SecureStore.deleteItemAsync(`${key}:${oldVersion}:${index}`),
        ));
      }
    }
  },
  async removeItem(key: string): Promise<void> {
    const manifestKey = `${key}:manifest`;
    const manifest = await SecureStore.getItemAsync(manifestKey);
    await SecureStore.deleteItemAsync(manifestKey);
    if (!manifest) return;
    const [version, countText] = manifest.split(':');
    const count = Number(countText);
    if (version && Number.isInteger(count) && count > 0 && count <= 64) {
      await Promise.all(Array.from({ length: count }, (_, index) =>
        SecureStore.deleteItemAsync(`${key}:${version}:${index}`),
      ));
    }
  },
};

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase = isSupabaseConfigured
  ? createClient<Database>(supabaseUrl!, supabasePublishableKey!, {
      auth: {
        storage: secureSessionStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
    })
  : null;

export function getAuthRedirectUrl(): string {
  return 'meucronograma://auth/callback';
}
