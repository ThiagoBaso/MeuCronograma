import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import type { SQLiteDatabase } from 'expo-sqlite';
import { ChoicePopup } from './ChoicePopup';
import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { importNotePackage, inspectNotePackage, type InspectedNotePackage } from '@/features/noteShareService';
import { appAlert } from '@/features/alert';

export function NoteImportAction({ db, ownerId, subjectId, disabled, onImported }: {
  db: SQLiteDatabase; ownerId: string; subjectId: string; disabled: boolean; onImported: (id: string) => void;
}) {
  const palette = usePalette(); const styles = useThemedStyles(createStyles);
  const [archive, setArchive] = useState<InspectedNotePackage | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const current = useRef({ ownerId, subjectId, active: true });
  current.current.ownerId = ownerId; current.current.subjectId = subjectId;
  const held = useRef<InspectedNotePackage | null>(null);
  const running = useRef(false);
  useEffect(() => {
    current.current.active = true;
    setArchive(null); setError('');
    return () => { current.current.active = false; if (!running.current) { void held.current?.dispose(); held.current = null; } };
  }, [ownerId, subjectId]);
  const isCurrent = (owner: string, subject: string) => current.current.active && current.current.ownerId === owner && current.current.subjectId === subject;
  async function choose() {
    if (running.current) return;
    running.current = true; setBusy(true); setError('');
    const owner = ownerId; const subject = subjectId;
    try {
      const selected = await inspectNotePackage();
      if (!isCurrent(owner, subject)) { await selected?.dispose(); return; }
      held.current = selected; setArchive(selected);
    } catch { if (isCurrent(owner, subject)) appAlert.alert('Não foi possível abrir', 'Escolha um pacote de anotação válido do MeuCronograma.'); }
    finally { running.current = false; if (isCurrent(owner, subject)) setBusy(false); }
  }
  async function close() {
    if (running.current) return;
    const previous = held.current; held.current = null; setArchive(null);
    await previous?.dispose();
  }
  async function confirm() {
    if (!archive || running.current) return;
    const owner = ownerId; const subject = subjectId;
    running.current = true; setBusy(true); setError('');
    try {
      const id = await importNotePackage(db, owner, subject, archive, () => isCurrent(owner, subject));
      await archive.dispose().catch(() => undefined); held.current = null;
      if (isCurrent(owner, subject)) { setArchive(null); onImported(id); }
    } catch { if (isCurrent(owner, subject)) setError('Não foi possível importar. Os dados anteriores foram preservados; confira o arquivo e o espaço disponível.'); }
    finally {
      running.current = false;
      if (isCurrent(owner, subject)) setBusy(false);
      else { await held.current?.dispose(); held.current = null; }
    }
  }
  const root = archive?.data.tables.subject_notes.find((note) => note.parent_note_id === null);
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="Importar anotação" disabled={disabled || busy} onPress={() => void choose()} style={styles.action}>
      <FontAwesome name="download" size={12} color={palette.secondary} /><Text style={styles.link}>{busy && !archive ? 'Abrindo…' : 'Importar'}</Text>
    </Pressable>
    {archive && <ChoicePopup title="Importar anotação" onClose={() => void close()}>
      <Text style={styles.text}>{String(root?.title ?? 'Anotação')}</Text>
      <Text style={styles.detail}>{archive.data.tables.subject_notes.length} página(s) · {archive.data.attachments.length} anexo(s)</Text>
      <Text style={styles.detail}>Uma cópia será adicionada nesta disciplina, sem alterar seus dados atuais.</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => void confirm()} style={styles.button}>
        {busy ? <View style={styles.row}><ActivityIndicator color={palette.onPrimary} /><Text style={styles.buttonText}>Importando…</Text></View> : <Text style={styles.buttonText}>Importar cópia</Text>}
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
