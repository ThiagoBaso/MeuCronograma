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

const BACKUP_ACTIONS = {
  create: { progress: 'Criando backup…', failure: 'Não foi possível criar o backup. Use “Criar backup completo” para tentar novamente.' },
  choose: { progress: 'Escolhendo arquivo de backup…', failure: 'Não foi possível abrir o arquivo de backup. Use “Escolher backup para restaurar” para tentar novamente ou selecionar outro arquivo.' },
  save: { progress: 'Salvando o arquivo de backup…', failure: 'Não foi possível concluir o salvamento. O backup preparado continua disponível. Use “Salvar arquivo de backup” para tentar novamente.' },
  restore: { progress: 'Restaurando backup…', failure: 'Não foi possível concluir a restauração. Confira a prévia e use “Adicionar dados deste backup” para tentar novamente.' },
  confirm: { progress: 'Confirmando cópia externa…', failure: 'Não foi possível registrar a confirmação. Use “Confirmei que o backup foi salvo” para tentar novamente sem salvar outra cópia.' },
  cleanup: { progress: 'Limpando arquivos temporários…', failure: 'Não foi possível limpar os arquivos temporários. Você pode tentar limpar novamente.' },
};

type BackupAction = keyof typeof BACKUP_ACTIONS;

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
  const { ownerId, isReady } = useAuth();
  return <BackupSession key={JSON.stringify([ownerId, isReady])} />;
}

function BackupSession() {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const db = useSQLiteContext();
  const { ownerId, isReady, syncNow } = useAuth();
  const [operation, setOperation] = useState<BackupAction | null>(null);
  const busy = operation !== null;
  const [cancelRequested, setCancelRequested] = useState(false);
  const [cancelable, setCancelable] = useState(false);
  const cancelableRef = useRef(false);
  const retryingCleanup = operation === 'cleanup';
  const running = useRef(false);
  const canceled = useRef(false);
  const active = useRef(true);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedBackup | null>(null);
  const [preview, setPreview] = useState<InspectedBackup | null>(null);
  const createdRef = useRef<CreatedBackup | null>(null);
  const previewRef = useRef<InspectedBackup | null>(null);
  const pendingCleanup = useRef(new Set<CreatedBackup | InspectedBackup>());
  const [cleanupNeeded, setCleanupNeeded] = useState(false);
  const [cleanupMessage, setCleanupMessage] = useState('');
  const [confirmSave, setConfirmSave] = useState<'manual' | 'saved' | null>(null);
  usePreventRemove(busy, () => {});
  function cleanupOnExit() {
    const items = new Set([...pendingCleanup.current, createdRef.current, previewRef.current]);
    pendingCleanup.current.clear(); createdRef.current = null; previewRef.current = null;
    for (const item of items) if (item) void item.dispose().catch(() => undefined);
  }
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      canceled.current = true;
      // In-flight operations may still be reading these files. Release them when they finish.
      if (!running.current) cleanupOnExit();
    };
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'web' || !busy) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [busy]);
  const job: BackupJob = {
    check() { if (canceled.current || !active.current) throw new BackupCancelledError(); },
    progress(message, options) {
      if (!active.current || canceled.current) return;
      if (options) updateCancellation(options.cancelable);
      setProgress(message);
    },
  };

  function updateCancellation(allowed: boolean) {
    cancelableRef.current = allowed;
    setCancelable(allowed);
  }

  async function run(kind: BackupAction, action: () => Promise<void>) {
    if (!active.current || !isReady || !ownerId || running.current) return;
    running.current = true; canceled.current = false;
    setOperation(kind); setCancelRequested(false); setError(null); setNotice(null); setProgress('');
    updateCancellation(kind === 'create' || kind === 'restore');
    try { await action(); }
    catch (failure) {
      if (!active.current) return;
      if (failure instanceof BackupCancelledError) setNotice('Operação cancelada. Seus dados foram preservados. Você pode tentar novamente.');
      else {
        const detail = userMessage(failure, '');
        const guidance = BACKUP_ACTIONS[kind].failure;
        setError(detail ? `${guidance} ${detail}` : guidance);
      }
    }
    finally {
      running.current = false;
      if (active.current) { setOperation(null); setCancelRequested(false); updateCancellation(false); setProgress(''); }
      else cleanupOnExit();
    }
  }

  function requestCancel() {
    if (!active.current || !running.current || !cancelableRef.current || canceled.current) return;
    canceled.current = true;
    setCancelRequested(true);
  }

  async function create() {
    const backup = await createLocalBackup(db, ownerId, job);
    try { job.check(); } catch (failure) { await backup.dispose().catch(() => undefined); throw failure; }
    updateCancellation(false);
    const previous = [createdRef.current, previewRef.current];
    createdRef.current = backup; previewRef.current = null;
    setCreated(backup); setPreview(null); setConfirmSave(null);
    for (const item of previous) if (item && item !== backup) await disposeTemporary(item, 'replace');
  }
  async function choose() {
    const backup = await inspectLocalBackup(job);
    if (!backup) {
      job.check();
      setNotice('Seleção de arquivo cancelada. Você pode escolher um backup novamente.');
      return;
    }
    try { job.check(); } catch (failure) { await backup.dispose().catch(() => undefined); throw failure; }
    updateCancellation(false);
    const previous = [createdRef.current, previewRef.current];
    previewRef.current = backup; createdRef.current = null;
    setPreview(backup); setCreated(null); setConfirmSave(null);
    for (const item of previous) if (item && item !== backup) await disposeTemporary(item, 'replace');
  }
  async function save() {
    if (!created) return;
    const result = await saveLocalBackup(db, ownerId, created);
    if (!active.current) return;
    if (result === 'saved') { setNotice('Backup salvo e conferido na pasta escolhida.'); setConfirmSave(null); }
    else if (result === 'saved-unconfirmed') setConfirmSave('saved');
    else if (result === 'confirm') setConfirmSave('manual');
    else setNotice('O arquivo continua preparado. Você pode escolher outra pasta para salvá-lo.');
  }
  async function restore() {
    if (!preview) return;
    const result = await restoreLocalBackup(db, ownerId, preview, job);
    if (!active.current) return;
    updateCancellation(false);
    setNotice(result.alreadyImported ? 'Este backup já foi restaurado neste perfil. Nenhuma cópia adicional foi criada.'
      : 'Backup restaurado. Os dados foram adicionados e seus registros anteriores foram mantidos.');
    previewRef.current = null; setPreview(null);
    void syncNow().catch(() => undefined);
    await disposeTemporary(preview, 'restore');
  }
  async function disposeTemporary(item: CreatedBackup | InspectedBackup, reason: 'restore' | 'replace') {
    job.progress('Limpando arquivos temporários…');
    try { await item.dispose(); pendingCleanup.current.delete(item); }
    catch { pendingCleanup.current.add(item); }
    if (active.current) {
      setCleanupNeeded(pendingCleanup.current.size > 0);
      setCleanupMessage(reason === 'restore'
        ? 'A restauração foi concluída. Alguns arquivos temporários ainda precisam ser removidos; seus dados estão preservados.'
        : 'O novo backup está disponível. Não foi possível limpar alguns arquivos temporários anteriores; seus dados estão preservados.');
    }
  }
  async function retryCleanup() {
    for (const item of [...pendingCleanup.current]) {
      try { await item.dispose(); pendingCleanup.current.delete(item); } catch { /* Keep it available for retry. */ }
    }
    if (!active.current) return;
    const remaining = pendingCleanup.current.size > 0;
    setCleanupNeeded(remaining);
    if (remaining) setCleanupMessage('Ainda há arquivos temporários para remover. Seus dados estão preservados. Você pode tentar limpar novamente.');
    else setNotice('Arquivos temporários removidos.');
  }

  return <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
    <Stack.Screen options={{ title: 'Backup e restauração' }} />
    <Text style={styles.heading}>Seus dados com você</Text>
    <Text style={styles.description}>Guarde disciplinas, atividades, anotações, lixeira, histórico e anexos em um único arquivo. Funciona sem conta ou internet.</Text>
    <PrimaryButton label="Criar backup completo" disabled={busy || !isReady} onPress={() => void run('create', create)} />
    <PrimaryButton label="Escolher backup para restaurar" disabled={busy || !isReady} onPress={() => void run('choose', choose)} />
    {operation && <View style={styles.feedback}>
      <ActivityIndicator accessible={false} color={palette.accent} />
      <Text accessibilityLiveRegion="polite" style={styles.description}>{BACKUP_ACTIONS[operation].progress}</Text>
      {(cancelRequested || progress) && <Text accessibilityLiveRegion="polite" style={styles.description}>
        {cancelRequested ? 'Cancelamento solicitado. Aguarde…' : progress}
      </Text>}
      {cancelable && <Pressable accessibilityRole="button"
        accessibilityState={{ disabled: cancelRequested }} disabled={cancelRequested}
        onPress={requestCancel} style={styles.action}><Text style={styles.link}>Cancelar operação</Text></Pressable>}
    </View>}
    {error && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text>}
    {notice && <Text accessibilityLiveRegion="polite" style={styles.description}>{notice}</Text>}
    {cleanupNeeded && <View style={styles.feedback}>
      <Text accessibilityLiveRegion="polite" style={styles.description}>{cleanupMessage}</Text>
      <Pressable accessibilityRole="button" accessibilityState={{ busy: retryingCleanup, disabled: busy }}
        disabled={busy} onPress={() => void run('cleanup', retryCleanup)} style={styles.action}><Text style={styles.link}>Tentar limpar arquivos temporários</Text></Pressable>
    </View>}
    {created && <View style={styles.section}>
      <Text accessibilityLiveRegion="polite" style={styles.title}>Backup preparado</Text>
      <Text numberOfLines={2} style={styles.description}>{created.name}</Text>
      <Summary data={created.data} />
      {confirmSave !== 'saved' && <PrimaryButton label="Salvar arquivo de backup" disabled={busy} onPress={() => void run('save', save)} />}
      {confirmSave && <>
        <Text accessibilityLiveRegion="polite" style={styles.description}>{confirmSave === 'saved'
          ? 'O arquivo foi salvo, mas a confirmação não foi registrada. Confirme a cópia abaixo sem salvar novamente.'
          : 'O download ou compartilhamento foi aberto. Confirme abaixo somente depois de salvar e conferir o arquivo fora do aplicativo.'}</Text>
        <PrimaryButton label="Confirmei que o backup foi salvo" disabled={busy} onPress={() => void run('confirm', async () => {
          await confirmBackupSaved(db, ownerId, created.data.attachments.map((asset) => asset.id));
          if (!active.current) return;
          setConfirmSave(null); setNotice('Cópia externa confirmada. Seus anexos estão incluídos neste backup.');
        })} />
      </>}
    </View>}
    {preview && <View style={styles.section}>
      <Text accessibilityLiveRegion="polite" style={styles.title}>Conferir antes de restaurar</Text>
      <Text numberOfLines={2} style={styles.description}>{preview.name}</Text>
      <Text style={styles.description}>Criado em {new Date(preview.data.createdAt).toLocaleString('pt-BR')}</Text>
      <Summary data={preview.data} />
      <Text style={styles.description}>Os dados serão adicionados como cópias neste perfil. Seus registros atuais serão mantidos. Restaurar o mesmo backup novamente não cria cópias repetidas.</Text>
      <PrimaryButton label="Adicionar dados deste backup" disabled={busy} onPress={() => void run('restore', restore)} />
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
