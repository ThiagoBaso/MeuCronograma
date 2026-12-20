import { userMessage } from '@/features/userMessage';
import { appAlert as Alert } from '@/features/alert';
import { useAppearance, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { PrimaryButton } from '@/components/PrimaryButton';
import { loadDemoData } from '@/data/demoData';
import { useAuth } from '@/features/auth/AuthProvider';

const STATUS: Record<string, string> = {
  idle: 'Aguardando sincronização',
  syncing: 'Sincronizando…',
  synced: 'Tudo sincronizado',
  offline: 'Offline · dados salvos neste aparelho',
  error: 'A sincronização precisa de atenção',
};

export default function ConfigScreen() {
  const { palette, selection, themes, loadError } = useAppearance();
  const styles = useThemedStyles(createStyles);
  const db = useSQLiteContext();
  const router = useRouter();
  const { email, ownerId, isGuest, isConfigured, syncStatus, syncMessage, syncNow, signOut } = useAuth();
  const [loadingExamples, setLoadingExamples] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const leavePending = useRef(false);
  const [demoLoaded, setDemoLoaded] = useState(false);
  const cloudUnavailable = isGuest && !isConfigured;

  async function loadExamples() {
    setLoadingExamples(true);
    try {
      await loadDemoData(db, ownerId);
      setDemoLoaded(true);
      Alert.alert('Exemplos carregados', 'Abra Home, Atividades ou Disciplinas para ver os dados.');
    } catch (error) {
      Alert.alert('Não foi possível carregar', userMessage(error, 'Tente novamente.'));
    } finally {
      setLoadingExamples(false);
    }
  }

  async function exitAccount() {
    if (isGuest || leavePending.current) return;
    leavePending.current = true;
    setLeaving(true);
    try {
      const result = await signOut();
      if (result.cleanupComplete) Alert.alert('Você saiu da conta', 'Seus dados sincronizados foram removidos deste aparelho.');
      else Alert.alert('Você saiu da conta', 'Alguns dados locais não puderam ser removidos deste aparelho. Proteja o acesso ao aparelho.');
    } catch (error) {
      Alert.alert('Não foi possível sair', userMessage(error, 'Tente novamente.'));
    } finally {
      leavePending.current = false;
      setLeaving(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Pressable accessibilityRole="button" style={styles.card} onPress={() => router.push('/appearance')}>
        <View style={styles.icon}><FontAwesome name="adjust" size={20} color={palette.selectedText} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>Aparência</Text>
          <Text style={styles.muted}>{loadError ? 'A aparência precisa de atenção' : selection.mode === 'custom' ? themes.find((theme) => theme.id === selection.id)?.name
            : { system: 'Sistema', light: 'Claro', dark: 'Escuro' }[selection.mode]}</Text>
        </View>
        <FontAwesome name="angle-right" size={20} color={palette.muted} />
      </Pressable>
      <Text style={styles.heading}>Conta e sincronização</Text>
      <View style={styles.card}>
        <View style={styles.icon}><FontAwesome name={isGuest ? 'user-o' : 'user'} size={20} color={palette.accent} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{isGuest ? 'Modo visitante' : email ?? 'Conta conectada'}</Text>
          <Text style={styles.muted}>{isGuest ? 'Seus dados ficam neste aparelho até você entrar numa conta.' : 'Sua conta está pronta para sincronizar.'}</Text>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.icon}><FontAwesome name={syncStatus === 'error' ? 'exclamation-triangle' : 'refresh'} size={19} color={syncStatus === 'error' ? palette.danger : palette.accent} /></View>
        <View style={{ flex: 1 }}>
          <Text role="status" accessibilityLiveRegion="polite" style={styles.cardTitle}>
            {cloudUnavailable ? 'Nuvem indisponível' : STATUS[syncStatus]}
          </Text>
          <Text style={styles.muted}>{syncMessage ?? (cloudUnavailable
            ? 'Você pode continuar usando o app offline. Seus dados ficam neste aparelho.'
            : isGuest ? 'Entre ou crie uma conta para ativar a nuvem.' : 'A sincronização acontece automaticamente quando há conexão.')}</Text>
        </View>
      </View>

      {isGuest ? (
        <>
          <PrimaryButton label="Entrar ou criar conta" onPress={() => router.push('/auth')} disabled={!isConfigured} />
          {__DEV__ && !demoLoaded ? (
            <PrimaryButton label="Carregar dados de exemplo" onPress={() => void loadExamples()} loading={loadingExamples} />
          ) : null}
        </>
      ) : (
        <>
          <PrimaryButton label="Sincronizar agora" onPress={() => void syncNow()} loading={syncStatus === 'syncing'} />
          <Pressable accessibilityRole="button" accessibilityLabel="Sair da conta" accessibilityState={{ busy: leaving, disabled: leaving }}
            onPress={() => void exitAccount()} disabled={leaving} style={styles.logout}>
            <Text style={styles.logoutText}>{leaving ? 'Saindo…' : 'Sair da conta'}</Text>
          </Pressable>
        </>
      )}

      <Text style={styles.privacy}>As alterações feitas offline permanecem no aparelho e entram na fila de sincronização quando a conexão voltar.</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Abrir backup e restauração" style={styles.card} onPress={() => router.push('/backups')}>
        <View style={styles.icon}><FontAwesome name="download" size={20} color={palette.accent} /></View>
        <View style={{ flex: 1 }}><Text style={styles.cardTitle}>Backup e restauração</Text>
          <Text style={styles.muted}>Guarde e recupere seus dados, incluindo os anexos.</Text></View>
        <FontAwesome name="angle-right" size={20} color={palette.muted} />
      </Pressable>
    </ScrollView>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  content: { padding: 18, gap: 14, paddingBottom: 30 },
  heading: { color: palette.text, fontSize: 21, fontWeight: '700', marginBottom: 3 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: palette.card, borderWidth: 1, borderColor: palette.border, borderRadius: 14, padding: 15, minHeight: 78 },
  icon: { width: 42, height: 42, borderRadius: 21, backgroundColor: palette.selected, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { color: palette.text, fontSize: 15, fontWeight: '700' },
  muted: { color: palette.muted, fontSize: 13, lineHeight: 18, marginTop: 4 },
  logout: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.danger },
  logoutText: { color: palette.danger, fontSize: 15, fontWeight: '700' },
  privacy: { color: palette.muted, fontSize: 13, lineHeight: 19, marginTop: 5 },
});
