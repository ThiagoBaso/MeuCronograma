import { userMessage } from '@/features/userMessage';
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { getGuestOwnerId } from '@/data/database';
import { clearOwnerData } from '@/data/repositories';
import { assertNoUnsyncedAttachments, ownerAttachmentKeys } from '@/data/noteAttachments';
import { attachmentTransferStatus } from '@/data/attachmentTransfers';
import { synchronizeAttachmentFiles } from '@/features/attachmentCloudSync';
import { removeImportedAttachment } from '@/features/noteAttachmentFiles';
import { getPendingCount, synchronizeAccount } from '@/data/sync';
import { getAuthRedirectUrl, isSupabaseConfigured, supabase } from '@/data/supabase';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

interface AuthContextValue {
  isReady: boolean;
  email: string | null;
  userId: string | null;
  ownerId: string;
  guestOwnerId: string;
  isGuest: boolean;
  isConfigured: boolean;
  syncStatus: SyncStatus;
  syncMessage: string | null;
  signUp: (email: string, password: string) => Promise<boolean>;
  signIn: (email: string, password: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  finishPasswordReset: (password: string) => Promise<void>;
  signOut: () => Promise<{ cleanupComplete: boolean }>;
  syncNow: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [guestOwnerId, setGuestOwnerId] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const syncInProgress = useRef<Promise<void> | null>(null);
  const syncOwner = useRef<string | null>(null);
  const syncRequested = useRef(false);
  const exiting = useRef(false);
  const accountRef = useRef<string | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    const initialize = async () => {
      const guestId = await getGuestOwnerId(db);
      if (!active) return;
      setGuestOwnerId(guestId);

      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (active) { accountRef.current = data.session?.user.id ?? null; setSession(data.session); }
      }
      if (active) setIsReady(true);
    };

    void initialize().catch((error) => {
      if (active) {
        setSyncStatus('error');
        setSyncMessage(toMessage(error));
        setIsReady(true);
      }
    });

    const authSubscription = supabase?.auth.onAuthStateChange((_event, nextSession) => {
      accountRef.current = nextSession?.user.id ?? null;
      setSession(nextSession);
    }).data.subscription;

    return () => {
      active = false;
      accountRef.current = null;
      if (retryTimer.current) clearTimeout(retryTimer.current);
      authSubscription?.unsubscribe();
    };
  }, [db]);

  const userId = session?.user.id ?? null;

  const syncNow = useCallback((): Promise<void> => {
    if (syncInProgress.current) {
      if (syncOwner.current === userId || !userId || exiting.current) {
        if (syncOwner.current === userId && !exiting.current) syncRequested.current = true;
        return syncInProgress.current;
      }
      return syncInProgress.current.then(() => syncNow());
    }
    if (!userId || accountRef.current !== userId || !guestOwnerId || !supabase || exiting.current) return Promise.resolve();
    const client = supabase;
    syncRequested.current = false;
    const sync = async () => {
      let repeat = false;
      try {
        const network = await Network.getNetworkStateAsync();
        if (network.isConnected === false || network.isInternetReachable === false) {
          setSyncStatus('offline');
          setSyncMessage('Sem conexão. As alterações continuam salvas neste aparelho.');
          return;
        }
        setSyncStatus('syncing');
        setSyncMessage(null);
        for (let pass = 0; pass < 3; pass += 1) {
          await synchronizeAccount(db, userId, guestOwnerId);
          await synchronizeAttachmentFiles(db, userId, client, undefined, () => {
            if (accountRef.current !== userId) throw new Error('A conta mudou durante a sincronização.');
          });
          if (await getPendingCount(db, userId) === 0) break;
        }
        const files = await attachmentTransferStatus(db, userId);
        if (files.pending > 0) throw new Error('Há anexos aguardando transferência. Tente sincronizar novamente.');
        const remaining = await getPendingCount(db, userId);
        if (accountRef.current !== userId) return;
        if (remaining > 0 || syncRequested.current) {
          setSyncStatus('syncing');
          setSyncMessage('Enviando alterações recentes…');
          repeat = true;
        } else {
          setSyncStatus('synced');
          setSyncMessage(files.total > 0 ? 'Anotações e anexos sincronizados. Cópias disponíveis neste aparelho.' : 'Tudo sincronizado.');
        }
      } catch (error) {
        if (accountRef.current === userId) {
          setSyncStatus('error');
          setSyncMessage(toMessage(error));
        }
      } finally {
        syncInProgress.current = null;
        syncOwner.current = null;
        if ((repeat || syncRequested.current) && !exiting.current && accountRef.current === userId) {
          retryTimer.current = setTimeout(() => { retryTimer.current = null; void syncNow(); }, 250);
        }
      }
    };
    const operation = sync();
    syncOwner.current = userId;
    syncInProgress.current = operation;
    return operation;
  }, [db, guestOwnerId, userId]);

  useEffect(() => {
    if (!isReady || !userId || !guestOwnerId) return;
    void syncNow();
  }, [isReady, userId, guestOwnerId, syncNow]);

  useEffect(() => {
    if (!userId) return;
    const networkSubscription = Network.addNetworkStateListener((state) => {
      if (state.isConnected && state.isInternetReachable !== false) void syncNow();
    });
    const appSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncNow();
    });
    return () => {
      networkSubscription.remove();
      appSubscription.remove();
    };
  }, [syncNow, userId]);

  const signUp = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Configure o Supabase antes de criar uma conta.');
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(), password,
      options: { emailRedirectTo: getAuthRedirectUrl() },
    });
    if (error) throw error;
    return data.session === null;
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Configure o Supabase antes de entrar numa conta.');
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(), password,
    });
    if (error) throw error;
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!supabase) throw new Error('Configure o Supabase antes de recuperar uma senha.');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: 'meucronograma://auth/callback?type=recovery',
    });
    if (error) throw error;
  }, []);

  const finishPasswordReset = useCallback(async (password: string) => {
    if (!supabase) throw new Error('Configure o Supabase antes de alterar a senha.');
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    if (!userId || !supabase) return { cleanupComplete: true };
    if (exiting.current) throw new Error('A saída da conta já está em andamento.');
    exiting.current = true;
    try {
      // Join any ongoing synchronization. Temporarily permit starting one if idle.
      exiting.current = false;
      const pendingSync = syncNow();
      exiting.current = true;
      await pendingSync;
      await assertNoUnsyncedAttachments(db, userId);
      const pending = await getPendingCount(db, userId);
      if (pending > 0) throw new Error('Conecte-se e sincronize as alterações antes de sair da conta.');
      const fileKeys = await ownerAttachmentKeys(db, userId);
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
      let failedCleanup = false;
      try {
        await clearOwnerData(db, userId);
        const cleanup = await Promise.allSettled(fileKeys.map((key) => removeImportedAttachment(key)));
        failedCleanup = cleanup.some((result) => result.status === 'rejected');
      } catch { failedCleanup = true; }
      setSession(null);
      setSyncStatus(failedCleanup ? 'error' : 'idle');
      setSyncMessage(failedCleanup ? 'Você saiu da conta, mas alguns dados locais não puderam ser removidos deste aparelho.' : null);
      return { cleanupComplete: !failedCleanup };
    } finally { exiting.current = false; }
  }, [db, syncNow, userId]);

  const value = useMemo<AuthContextValue>(() => ({
    isReady,
    email: session?.user.email ?? null,
    userId,
    ownerId: userId ?? guestOwnerId,
    guestOwnerId,
    isGuest: !userId,
    isConfigured: isSupabaseConfigured,
    syncStatus,
    syncMessage,
    signUp,
    signIn,
    requestPasswordReset,
    finishPasswordReset,
    signOut,
    syncNow,
  }), [isReady, session?.user.email, userId, guestOwnerId, syncStatus, syncMessage, signUp, signIn,
    requestPasswordReset, finishPasswordReset, signOut, syncNow]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth precisa estar dentro de AuthProvider.');
  return context;
}

function toMessage(error: unknown): string {
  return userMessage(error, 'Não foi possível sincronizar agora.');
}
