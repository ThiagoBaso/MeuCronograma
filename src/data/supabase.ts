import 'react-native-url-polyfill/auto';

import * as SecureStore from 'expo-secure-store';
import { CryptoDigestAlgorithm, digest, getRandomValues, randomUUID } from 'expo-crypto';
import { createClient } from '@supabase/supabase-js';
import { strToU8 } from 'fflate';
import { Platform } from 'react-native';
import type { Database } from './database.types';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// SecureStore accepts only letters, digits, dots, dashes and underscores in keys.
const manifestKeyFor = (key: string) => `${key}.manifest`;
const chunkKeyFor = (key: string, version: string, index: number) => `${key}.${version}.${index}`;
const sessionOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

const secureSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    const manifest = await SecureStore.getItemAsync(manifestKeyFor(key), sessionOptions);
    if (!manifest) return null;
    const [version, countText] = manifest.split(':');
    const count = Number(countText);
    if (!version || !Number.isInteger(count) || count < 1 || count > 64) return null;
    const chunks = await Promise.all(Array.from({ length: count }, (_, index) =>
      SecureStore.getItemAsync(chunkKeyFor(key, version, index), sessionOptions),
    ));
    return chunks.every((chunk) => chunk !== null) ? chunks.join('') : null;
  },
  async setItem(key: string, value: string): Promise<void> {
    const manifestKey = manifestKeyFor(key);
    const previous = await SecureStore.getItemAsync(manifestKey, sessionOptions);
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
      await SecureStore.setItemAsync(chunkKeyFor(key, version, index), chunks[index], sessionOptions);
    }
    await SecureStore.setItemAsync(manifestKey, `${version}:${chunks.length}`, sessionOptions);
    if (previous) {
      const [oldVersion, oldCountText] = previous.split(':');
      const oldCount = Number(oldCountText);
      if (oldVersion && Number.isInteger(oldCount) && oldCount > 0 && oldCount <= 64) {
        await Promise.all(Array.from({ length: oldCount }, (_, index) =>
          SecureStore.deleteItemAsync(chunkKeyFor(key, oldVersion, index), sessionOptions),
        ));
      }
    }
  },
  async removeItem(key: string): Promise<void> {
    const manifestKey = manifestKeyFor(key);
    const manifest = await SecureStore.getItemAsync(manifestKey, sessionOptions);
    await SecureStore.deleteItemAsync(manifestKey, sessionOptions);
    if (!manifest) return;
    const [version, countText] = manifest.split(':');
    const count = Number(countText);
    if (version && Number.isInteger(count) && count > 0 && count <= 64) {
      await Promise.all(Array.from({ length: count }, (_, index) =>
        SecureStore.deleteItemAsync(chunkKeyFor(key, version, index), sessionOptions),
      ));
    }
  },
};

// The browser preview has no secure session storage or Auth callback yet.
export const isSupabaseConfigured = Platform.OS !== 'web' && Boolean(supabaseUrl && supabasePublishableKey);

if (isSupabaseConfigured) {
  // Auth JS uses these Web APIs for PKCE. Supply native implementations when
  // unavailable so it never falls back to Math.random or a plain challenge.
  if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: {} });
  if (!globalThis.crypto.getRandomValues) {
    Object.defineProperty(globalThis.crypto, 'getRandomValues', { value: getRandomValues });
  }
  if (!globalThis.crypto.subtle?.digest) {
    Object.defineProperty(globalThis.crypto, 'subtle', { value: {
      digest(algorithm: string, bytes: Uint8Array<ArrayBuffer>) {
        if (algorithm !== 'SHA-256') throw new Error('Algoritmo indisponível para autenticação.');
        return digest(CryptoDigestAlgorithm.SHA256, bytes);
      },
    } });
  }
  if (!globalThis.TextEncoder) {
    Object.defineProperty(globalThis, 'TextEncoder', { value: class {
      encode(input = '') { return strToU8(input); }
    } });
  }
}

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
