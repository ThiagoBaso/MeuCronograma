import { userMessage } from '@/features/userMessage';
import { useThemedStyles, usePalette } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { Stack, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { PrimaryButton } from '@/components/PrimaryButton';
import { confirmBackupSaved } from '@/data/backups';
import { useAuth } from '@/features/auth/AuthProvider';
import { backupSummary, createLocalBackup, inspectLocalBackup, restoreLocalBackup, saveLocalBackup,
  type CreatedBackup, type InspectedBackup } from '@/features/backupService';
import { BackupCancelledError, type BackupJob } from '@/features/backupArchive';
import type { BackupData } from '@/data/backupFormat';

function Summary({ data }: { data: BackupData }) {
  const styles = useThemedStyles(createStyles);
  const summary = backupSummary(data);
  const count = (value: number, singular: string, plural: string) => `${value} ${value === 1 ? singular : plural}`;
  return <Text style={styles.description}>
    {count(summary.disciplines,'disciplina','disciplinas')} · {count(summary.activities,'atividade','atividades')} · {count(summary.notes,'anotação','anotações')}{ '\n' }
    {count(summary.trash,'anotação na lixeira','anotações na lixeira')} · {count(summary.versions,'versão','versões')} · {count(summary.attachments,'anexo','anexos')}
  </Text>;
}

export default function BackupsScreen() {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const db = useSQLiteContext();
  const { ownerId, isReady, syncNow } = useAuth();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const canceled = useRef(false);
  const activeOwner = useRef(ownerId);
  activeOwner.current = ownerId;
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedBackup | null>(null);
  const [preview, setPreview] = useState<InspectedBackup | null>(null);
  const createdRef = useRef<CreatedBackup | null>(null);
  const previewRef = useRef<InspectedBackup | null>(null);
  const [confirmSave, setConfirmSave] = useState(false);
  usePreventRemove(busy, () => {});
  useEffect(() => {
    setCreated(null); setPreview(null); setConfirmSave(false); setError(null); setNotice(null);
    return () => {
      canceled.current = true;
      void createdRef.current?.dispose().catch(() => undefined);
      void previewRef.current?.dispose().catch(() => undefined);
      createdRef.current = null; previewRef.current = null;
    };
  }, [ownerId]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !busy) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [busy]);
  const job: BackupJob = {
    check() { if (canceled.current || activeOwner.current !== ownerId) throw new BackupCancelledError(); },
    progress(message) { setProgress(message); },
  };

  async function run(action: () => Promise<void>) {
    if (!isReady || !ownerId || running.current) return;
    running.current = true; canceled.current = false;
    setBusy(true); setError(null); setNotice(null); setProgress('Preparando…');
    try { await action(); }
    catch (failure) {
      if (activeOwner.current !== ownerId) return;
      if (failure instanceof BackupCancelledError) setNotice('Operação cancelada. Seus dados foram preservados. Você pode tentar novamente.');
      else setError(userMessage(failure, 'Não foi possível concluir. Tente novamente.'));
    }
    finally { running.current = false; setBusy(false); setProgress(''); }
  }

  async function create() {
    const backup = await createLocalBackup(db, ownerId, job);
    try { job.check(); } catch (failure) { await backup.dispose(); throw failure; }
    await createdRef.current?.dispose(); await previewRef.current?.dispose();
    createdRef.current = backup; previewRef.current = null;
    setCreated(backup); setPreview(null); setConfirmSave(false);
  }
  async function choose() {
    const backup = await inspectLocalBackup(job);
    if (!backup) return;
    try { job.check(); } catch (failure) { await backup.dispose(); throw failure; }
    await previewRef.current?.dispose(); await createdRef.current?.dispose();
    previewRef.current = backup; createdRef.current = null;
    setPreview(backup); setCreated(null); setConfirmSave(false);
  }
  async function save() {
    if (!created) return;
    setProgress('Salvando o arquivo de backup…');
    const result = await saveLocalBackup(db, ownerId, created);
    if (result === 'saved') { setNotice('Backup salvo e conferido na pasta escolhida.'); setConfirmSave(false); }
    else if (result === 'confirm') setConfirmSave(true);
    else setNotice('O arquivo continua preparado. Você pode escolher outra pasta para salvá-lo.');
  }
  async function restore() {
    if (!preview) return;
    const result = await restoreLocalBackup(db, ownerId, preview, job);
    setNotice(result.alreadyImported ? 'Este backup já foi restaurado neste perfil. Nenhuma cópia adicional foi criada.'
      : 'Backup restaurado. Os dados foram adicionados e seus registros anteriores foram mantidos.');
    await preview.dispose(); previewRef.current = null; setPreview(null);
    void syncNow().catch(() => undefined);
  }

  return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <Stack.Screen options={{ title: 'Backup e restauração' }} />
    <Text style={styles.heading}>Seus dados com você</Text>
    <Text style={styles.description}>Guarde disciplinas, atividades, anotações, lixeira, histórico e anexos em um único arquivo. Funciona sem conta ou internet.</Text>
    <PrimaryButton label="Criar backup completo" disabled={busy || !isReady} onPress={() => void run(create)} />
    <PrimaryButton label="Escolher backup para restaurar" disabled={busy || !isReady} onPress={() => void run(choose)} />
    {busy && <View style={styles.feedback}>
      <ActivityIndicator color={palette.accent} />
      <Text accessibilityRole="alert" style={styles.description}>{progress}</Text>
      {!progress.startsWith('Gravando') && !progress.startsWith('Salvando') && <Pressable accessibilityRole="button"
        onPress={() => { canceled.current = true; }} style={styles.action}><Text style={styles.link}>Cancelar operação</Text></Pressable>}
    </View>}
    {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {notice && <Text accessibilityRole="alert" style={styles.description}>{notice}</Text>}
    {created && <View style={styles.section}>
      <Text style={styles.title}>Backup preparado</Text>
      <Text numberOfLines={2} style={styles.description}>{created.name}</Text>
      <Summary data={created.data} />
      <PrimaryButton label="Salvar arquivo de backup" disabled={busy} onPress={() => void run(save)} />
      {confirmSave && <>
        <Text style={styles.description}>O download ou compartilhamento foi aberto. Confirme abaixo somente depois de salvar e conferir o arquivo fora do aplicativo.</Text>
        <PrimaryButton label="Confirmei que o backup foi salvo" disabled={busy} onPress={() => void run(async () => {
          await confirmBackupSaved(db, ownerId, created.data.attachments.map((asset) => asset.id));
          setConfirmSave(false); setNotice('Cópia externa confirmada. Seus anexos estão incluídos neste backup.');
        })} />
      </>}
    </View>}
    {preview && <View style={styles.section}>
      <Text style={styles.title}>Conferir antes de restaurar</Text>
      <Text numberOfLines={2} style={styles.description}>{preview.name}</Text>
      <Text style={styles.description}>Criado em {new Date(preview.data.createdAt).toLocaleString('pt-BR')}</Text>
      <Summary data={preview.data} />
      <Text style={styles.description}>Os dados serão adicionados como cópias neste perfil. Seus registros atuais serão mantidos. Restaurar o mesmo backup novamente não cria cópias repetidas.</Text>
      <PrimaryButton label="Adicionar dados deste backup" disabled={busy} onPress={() => void run(restore)} />
    </View>}
    <Text style={styles.footer}>O arquivo contém seus dados e anexos, sem senhas ou sessão de login. Guarde a cópia em um local seguro. Limites deste formato: 512 MB e 5.000 anexos por backup.</Text>
  </ScrollView>;
}

const createStyles = (palette: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.surface },
  content: { padding: 20, gap: 16, paddingBottom: 36 },
  heading: { fontSize: 22, fontWeight: '700', color: palette.text },
  title: { fontSize: 17, fontWeight: '600', color: palette.text },
  description: { fontSize: 14, lineHeight: 21, color: palette.muted },
  section: { gap: 12, paddingTop: 20, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border },
  feedback: { alignItems: 'center', gap: 10, paddingVertical: 12 },
  error: { color: palette.danger, fontSize: 14, lineHeight: 21 },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  link: { color: palette.link, fontSize: 14 },
  footer: { color: palette.muted, fontSize: 12, lineHeight: 18, marginTop: 12 },
});
