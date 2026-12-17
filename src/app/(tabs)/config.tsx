import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
  const db = useSQLiteContext();
  const router = useRouter();
  const { email, ownerId, isGuest, isConfigured, syncStatus, syncMessage, syncNow, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [demoLoaded, setDemoLoaded] = useState(false);

  async function loadExamples() {
    setBusy(true);
    try {
      await loadDemoData(db, ownerId);
      setDemoLoaded(true);
      Alert.alert('Exemplos carregados', 'Abra Início, Atividades ou Matérias para ver os dados.');
    } catch (error) {
      Alert.alert('Não foi possível carregar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  async function exitAccount() {
    setBusy(true);
    try {
      await signOut();
      Alert.alert('Você saiu da conta', 'Seus dados sincronizados foram removidos deste aparelho.');
    } catch (error) {
      Alert.alert('Não foi possível sair', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>Conta e sincronização</Text>
      <View style={styles.card}>
        <View style={styles.icon}><FontAwesome name={isGuest ? 'user-o' : 'user'} size={20} color="#1A4B8C" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{isGuest ? 'Modo visitante' : email ?? 'Conta conectada'}</Text>
          <Text style={styles.muted}>{isGuest ? 'Seus dados ficam neste aparelho até você entrar numa conta.' : 'Sua conta está pronta para sincronizar.'}</Text>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.icon}><FontAwesome name={syncStatus === 'error' ? 'exclamation-triangle' : 'refresh'} size={19} color={syncStatus === 'error' ? '#BA1A1A' : '#1A4B8C'} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{STATUS[syncStatus]}</Text>
          <Text style={styles.muted}>{syncMessage ?? (isGuest ? 'Entre ou crie uma conta para ativar a nuvem.' : 'A sincronização acontece automaticamente quando há conexão.')}</Text>
        </View>
      </View>

      {isGuest ? (
        <>
          {!isConfigured ? <Text style={styles.warning}>A conexão com a nuvem será ativada depois de configurar as variáveis do Supabase.</Text> : null}
          <PrimaryButton label="Entrar ou criar conta" onPress={() => router.push('/auth')} disabled={!isConfigured} />
          {__DEV__ && !demoLoaded ? (
            <PrimaryButton label="Carregar dados de exemplo" onPress={() => void loadExamples()} loading={busy} />
          ) : null}
        </>
      ) : (
        <>
          <PrimaryButton label="Sincronizar agora" onPress={() => void syncNow()} loading={syncStatus === 'syncing'} />
          <Pressable onPress={() => void exitAccount()} disabled={busy} style={styles.logout}>
            <Text style={styles.logoutText}>{busy ? 'Saindo…' : 'Sair da conta'}</Text>
          </Pressable>
        </>
      )}

      <Text style={styles.privacy}>As alterações feitas offline permanecem no aparelho e entram na fila de sincronização quando a conexão voltar.</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Abrir backup e restauração" style={styles.card} onPress={() => router.push('/backups')}>
        <View style={styles.icon}><FontAwesome name="download" size={20} color="#1A4B8C" /></View>
        <View style={{ flex: 1 }}><Text style={styles.cardTitle}>Backup e restauração</Text>
          <Text style={styles.muted}>Guarde e recupere seus dados, incluindo os anexos.</Text></View>
        <FontAwesome name="angle-right" size={20} color="#69717D" />
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F5F7FA' },
  content: { padding: 18, gap: 14, paddingBottom: 30 },
  heading: { color: '#191C1E', fontSize: 21, fontWeight: '700', marginBottom: 3 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E0E3E6', borderRadius: 14, padding: 15, minHeight: 78 },
  icon: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#EAF1FB', alignItems: 'center', justifyContent: 'center' },
  cardTitle: { color: '#191C1E', fontSize: 15, fontWeight: '700' },
  muted: { color: '#69717D', fontSize: 13, lineHeight: 18, marginTop: 4 },
  warning: { color: '#8C3A00', backgroundColor: '#FFF0E4', padding: 13, borderRadius: 10, lineHeight: 19 },
  logout: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#BA1A1A' },
  logoutText: { color: '#BA1A1A', fontSize: 15, fontWeight: '700' },
  privacy: { color: '#69717D', fontSize: 13, lineHeight: 19, marginTop: 5 },
});
