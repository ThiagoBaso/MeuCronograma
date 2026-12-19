import { userMessage } from '@/features/userMessage';
import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { useCallback, useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import type { SQLiteDatabase } from 'expo-sqlite';
import { deleteLabel, listLabels, saveLabel, setNoteLabel, type NoteLabel } from '@/data/noteLabels';

export function NoteLabels({ db, ownerId, ensureNoteId, syncNow, onChanged }: { db: SQLiteDatabase; ownerId: string; ensureNoteId: () => Promise<string | undefined>; syncNow: () => Promise<void>; onChanged?: () => void }) {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const [visible, setVisible] = useState(false); const [labels, setLabels] = useState<NoteLabel[]>([]);
  const [noteId, setNoteId] = useState<string>(); const [name, setName] = useState(''); const [editing, setEditing] = useState<string>();
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const reload = useCallback(async (id: string) => setLabels(await listLabels(db, ownerId, id)), [db, ownerId]);
  async function open() {
    setBusy(true);
    try { const id = await ensureNoteId(); if (!id) return; setNoteId(id); await reload(id); setVisible(true); setError(''); }
    catch { setError('Não foi possível abrir as etiquetas.'); } finally { setBusy(false); }
  }
  async function run(action: () => Promise<unknown>) {
    if (!noteId || busy) return; setBusy(true);
    try { await action(); await reload(noteId); onChanged?.(); setError(''); void syncNow(); }
    catch (failure) { setError(userMessage(failure, 'Não foi possível atualizar as etiquetas.')); }
    finally { setBusy(false); }
  }
  function remove(label: NoteLabel) {
    const execute = () => void run(() => deleteLabel(db, ownerId, label.id));
    if (Platform.OS === 'web') { if (window.confirm(`Excluir a etiqueta “${label.name}”? Ela deixará de aparecer nas anotações.`)) execute(); }
    else Alert.alert('Excluir etiqueta?', `“${label.name}” deixará de aparecer nas anotações.`, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Excluir', style: 'destructive', onPress: execute }]);
  }
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel="Gerenciar etiquetas" disabled={busy} onPress={() => void open()} style={{ minWidth: 40, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><FontAwesome name="tag" size={17} color={palette.onChrome} /></Pressable>
    {!!error && !visible && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Modal visible={visible} animationType="slide" transparent onRequestClose={() => setVisible(false)}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}><View style={styles.panel}>
        <View style={styles.header}><Text style={styles.title}>Etiquetas</Text><Pressable accessibilityRole="button" onPress={() => setVisible(false)}><Text style={styles.link}>Concluído</Text></Pressable></View>
        <Text style={styles.hint}>Selecione as etiquetas desta anotação.</Text>
        <View style={styles.form}><TextInput accessibilityLabel="Nome da etiqueta" placeholder="Nome da etiqueta" placeholderTextColor={palette.muted} maxLength={80} value={name} onChangeText={setName} style={styles.input} />
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void run(async () => { await saveLabel(db, ownerId, name, editing); setName(''); setEditing(undefined); })}><Text style={styles.link}>{editing ? 'Salvar' : 'Criar'}</Text></Pressable>
          {editing && <Pressable accessibilityRole="button" onPress={() => { setName(''); setEditing(undefined); }}><Text style={styles.link}>Cancelar</Text></Pressable>}
        </View>
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <ScrollView keyboardShouldPersistTaps="handled">{labels.map((label) => <View style={styles.row} key={label.id}>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: Boolean(label.selected) }} onPress={() => void run(() => setNoteLabel(db, ownerId, noteId!, label.id, !label.selected))} style={styles.choice}><Text style={styles.label}>{label.selected ? '☑' : '☐'}  {label.name}</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Editar ${label.name}`} onPress={() => { setEditing(label.id); setName(label.name); }}><Text style={styles.link}>Editar</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Excluir ${label.name}`} onPress={() => remove(label)}><Text style={styles.remove}>Excluir</Text></Pressable>
        </View>)}</ScrollView>
      </View></KeyboardAvoidingView>
    </Modal>
  </>;
}
const createStyles = (palette: Palette) => StyleSheet.create({ open: { alignSelf: 'flex-start', paddingHorizontal: 24, paddingVertical: 8 }, link: { color: palette.link, fontWeight: '600' }, error: { color: palette.danger, marginHorizontal: 20, marginVertical: 6 }, backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0006' }, panel: { backgroundColor: palette.surface, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 20, maxHeight: '80%', minHeight: 280 }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, title: { color: palette.text, fontSize: 20, fontWeight: '700' }, hint: { color: palette.muted, marginVertical: 12 }, form: { flexDirection: 'row', alignItems: 'center', gap: 12 }, input: { flex: 1, minWidth: 0, minHeight: 44, backgroundColor: palette.raised, borderRadius: 8, paddingHorizontal: 10, color: palette.text }, row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.border }, choice: { flex: 1 }, label: { color: palette.text, fontSize: 15 }, remove: { color: palette.danger } });
