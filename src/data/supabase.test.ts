import type { SupabaseClientOptions } from '@supabase/supabase-js';
import { createHash, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
jest.mock('react-native-url-polyfill/auto', () => ({}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: jest.fn(),
  getRandomValues: jest.fn(),
  randomUUID: jest.fn(),
}));
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 4,
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

test('initializes native PKCE and persists, rotates and clears a session using SecureStore keys', async () => {
  const previousEnv = process.env;
  const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  const store = new Map<string, string>();
  function assertKey(key: string) {
    if (!/^[a-zA-Z0-9._-]+$/.test(key)) throw new Error(`Chave inválida: ${key}`);
  }

  try {
    process.env = { ...previousEnv, EXPO_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' };
    Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
    const expoCrypto = jest.requireMock('expo-crypto');
    expoCrypto.randomUUID.mockImplementation(randomUUID);
    expoCrypto.digest.mockImplementation(async (_algorithm: string, bytes: Uint8Array) =>
      Uint8Array.from(createHash('sha256').update(bytes).digest()).buffer);
    jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => { assertKey(key); return store.get(key) ?? null; });
    jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => { assertKey(key); store.set(key, value); });
    jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => { assertKey(key); store.delete(key); });

    jest.isolateModules(() => require('./supabase'));
    const options = jest.mocked(createClient).mock.calls[0][2] as SupabaseClientOptions<'public'>;
    expect(options.auth?.flowType).toBe('pkce');
    expect(globalThis.crypto.getRandomValues).toBe(expoCrypto.getRandomValues);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(Buffer.from(digest).toString('hex')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');

    const storage = options.auth!.storage!;
    const key = 'sb-example-auth-token';
    const session = 'sessão'.repeat(300);
    await storage.setItem(key, session);
    expect(await storage.getItem(key)).toBe(session);
    await storage.setItem(key, 'sessão atualizada');
    expect(await storage.getItem(key)).toBe('sessão atualizada');
    expect(store.size).toBe(2);
    await storage.removeItem(key);
    expect(await storage.getItem(key)).toBeNull();
    expect(store.size).toBe(0);
  } finally {
    process.env = previousEnv;
    if (originalCrypto) Object.defineProperty(globalThis, 'crypto', originalCrypto);
    else Reflect.deleteProperty(globalThis, 'crypto');
  }
});
