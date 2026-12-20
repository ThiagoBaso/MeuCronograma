import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import type { SQLiteDatabase } from 'expo-sqlite';
import { ChoicePopup } from './ChoicePopup';
import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { importNotePackage, inspectNotePackage, type InspectedNotePackage } from '@/features/noteShareService';
import { appAlert } from '@/features/alert';
import { noteImportMessage } from '@/features/noteImportMessage';

export function NoteImportAction({ db, ownerId, subjectId, disabled, onImported }: {
  db: SQLiteDatabase; ownerId: string; subjectId: string; disabled: boolean; onImported: (id: string) => void | Promise<void>;
}) {
  const palette = usePalette(); const styles = useThemedStyles(createStyles);
  const [archive, setArchive] = useState<InspectedNotePackage | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const current = useRef({ ownerId, subjectId, active: true });
  current.current.ownerId = ownerId; current.current.subjectId = subjectId;
  const held = useRef<InspectedNotePackage | null>(null);
  const pendingCleanup = useRef(new Set<InspectedNotePackage>());
  const [cleanupNeeded, setCleanupNeeded] = useState(false);
  const [importedId, setImportedId] = useState<string | null>(null);
  const running = useRef(false);
  useEffect(() => {
    current.current.active = true;
    setArchive(null); setError(''); setImportedId(null); setCleanupNeeded(false);
    return () => {
      current.current.active = false;
      for (const item of pendingCleanup.current) void item.dispose().catch(() => undefined);
      pendingCleanup.current.clear();
      if (!running.current) { void held.current?.dispose().catch(() => undefined); held.current = null; }
    };
  }, [ownerId, subjectId]);
  const isCurrent = (owner: string, subject: string) => current.current.active && current.current.ownerId === owner && current.current.subjectId === subject;
  async function disposeSafely(item: InspectedNotePackage, owner: string, subject: string) {
    try { await item.dispose(); pendingCleanup.current.delete(item); }
    catch { pendingCleanup.current.add(item); }
    if (isCurrent(owner, subject)) setCleanupNeeded(pendingCleanup.current.size > 0);
  }
  async function retryCleanup() {
    if (running.current) return;
    running.current = true; setBusy(true);
    const owner = ownerId; const subject = subjectId;
    try { for (const item of [...pendingCleanup.current]) await disposeSafely(item, owner, subject); }
    finally { running.current = false; if (isCurrent(owner, subject)) setBusy(false); }
  }
  async function openImported(id: string, owner: string, subject: string) {
    try { await onImported(id); if (isCurrent(owner, subject)) { setImportedId(null); setError(''); } }
    catch { if (isCurrent(owner, subject)) { setImportedId(id); setError('A cópia foi importada, mas não foi possível abrir a anotação. Tente abrir novamente ou acesse o caderno.'); } }
  }
  async function choose() {
    if (running.current) return;
    running.current = true; setBusy(true); setError(''); setImportedId(null);
    const owner = ownerId; const subject = subjectId;
    try {
      const selected = await inspectNotePackage();
      if (!isCurrent(owner, subject)) { if (selected) await disposeSafely(selected, owner, subject); return; }
      held.current = selected; setArchive(selected);
    } catch (failure) { if (isCurrent(owner, subject)) appAlert.alert('Não foi possível abrir', noteImportMessage(failure, 'Não foi possível abrir o pacote. Escolha uma cópia editável de anotação do MeuCronograma e tente novamente.')); }
    finally { running.current = false; if (isCurrent(owner, subject)) setBusy(false); }
  }
  async function close() {
    if (running.current) return;
    running.current = true; setBusy(true);
    const previous = held.current; held.current = null; setArchive(null);
    try { if (previous) await disposeSafely(previous, ownerId, subjectId); }
    finally { running.current = false; if (isCurrent(ownerId, subjectId)) setBusy(false); }
  }
  async function confirm() {
    if (!archive || running.current) return;
    const owner = ownerId; const subject = subjectId;
    running.current = true; setBusy(true); setError('');
    try {
      let id: string;
      try { id = await importNotePackage(db, owner, subject, archive, () => isCurrent(owner, subject)); }
      catch (failure) { if (isCurrent(owner, subject)) setError(noteImportMessage(failure, 'Não foi possível importar. Os dados anteriores foram preservados; confira o arquivo e o espaço disponível.')); return; }
      held.current = null;
      if (isCurrent(owner, subject)) setArchive(null);
      await disposeSafely(archive, owner, subject);
      if (isCurrent(owner, subject)) await openImported(id, owner, subject);
    }
    finally {
      running.current = false;
      if (isCurrent(owner, subject)) setBusy(false);
      else { const previous = held.current; held.current = null; if (previous) await disposeSafely(previous, owner, subject); }
    }
  }
  const root = archive?.data.tables.subject_notes.find((note) => note.parent_note_id === null);
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="Importar anotação" disabled={disabled || busy} onPress={() => void choose()} style={styles.action}>
      <FontAwesome name="download" size={12} color={palette.secondary} /><Text style={styles.link}>{busy && !archive ? 'Abrindo…' : 'Importar'}</Text>
    </Pressable>
    {importedId && <View>
      <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => {
        if (running.current) return;
        running.current = true; setBusy(true);
        void openImported(importedId, ownerId, subjectId).finally(() => { running.current = false; if (isCurrent(ownerId, subjectId)) setBusy(false); });
      }} style={styles.action}><Text style={styles.link}>Abrir anotação importada</Text></Pressable>
    </View>}
    {cleanupNeeded && <View>
      <Text accessibilityLiveRegion="polite" style={styles.detail}>Não foi possível limpar alguns arquivos temporários. Suas anotações foram preservadas.</Text>
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void retryCleanup()} style={styles.action}><Text style={styles.link}>Tentar limpar arquivos temporários</Text></Pressable>
    </View>}
    {archive && <ChoicePopup title="Importar anotação" onClose={() => void close()}>
      <Text style={styles.text}>{String(root?.title ?? 'Anotação')}</Text>
      <Text style={styles.detail}>{archive.data.tables.subject_notes.length} {archive.data.tables.subject_notes.length === 1 ? 'página' : 'páginas'} · {archive.data.attachments.length} {archive.data.attachments.length === 1 ? 'anexo' : 'anexos'}</Text>
      <Text style={styles.detail}>Uma cópia será adicionada nesta disciplina, sem alterar seus dados atuais.</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel="Importar cópia" accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={() => void confirm()} style={styles.button}>
        {busy ? <View style={styles.row}><ActivityIndicator accessible={false} color={palette.onPrimary} /><Text style={styles.buttonText}>Importando…</Text></View> : <Text style={styles.buttonText}>Importar cópia</Text>}
      </Pressable>
    </ChoicePopup>}
  </>;
}
const createStyles = (palette: Palette) => StyleSheet.create({
  action: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingHorizontal: 6 },
  link: { color: palette.secondary, fontSize: 13, fontWeight: '600' },
  text: { color: palette.text, fontSize: 16, fontWeight: '600', paddingVertical: 8 },
  detail: { color: palette.muted, fontSize: 13, lineHeight: 19, marginBottom: 8 },
  error: { color: palette.danger, fontSize: 12, paddingVertical: 8 },
  button: { backgroundColor: palette.primary, borderRadius: 10, padding: 13, alignItems: 'center', marginTop: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  buttonText: { color: palette.onPrimary, fontWeight: '700' },
});
