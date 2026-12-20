import { userMessage } from '@/features/userMessage';
import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSQLiteContext } from 'expo-sqlite';
import NoteBodyEditor from './blocks/NoteBodyEditor';
import { EmptyState } from './EmptyState';
import { useAuth } from '@/features/auth/AuthProvider';
import { useNoteAttachments } from '@/features/useNoteAttachments';
import { checkpointSubjectNote, getNoteVersion, listNoteVersions,
  type NoteVersion, type NoteVersionDocument, type NoteVersionKind } from '@/data/noteVersions';

const labels: Record<NoteVersionKind, string> = {
  automatic: 'Versão automática', manual: 'Versão manual', before_delete: 'Antes de excluir',
  before_restore: 'Antes de restaurar', restored: 'Versão restaurada', before_sync: 'Antes da sincronização',
};
const noChange = async () => undefined;

type NoteHistoryProps = {
  ownerId: string; noteId: string; onClose: () => void;
  onRestore: (versionId: string) => Promise<void>;
};

export function NoteHistoryModal(props: NoteHistoryProps) {
  return <NoteHistoryContent key={JSON.stringify([props.ownerId, props.noteId])} {...props} />;
}

function NoteHistoryContent({ ownerId, noteId, onClose, onRestore }: NoteHistoryProps) {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const db = useSQLiteContext();
  const { syncNow } = useAuth();
  const { onResolveAttachment, onOpenAttachment } = useNoteAttachments(db, ownerId, undefined, syncNow);
  const [versions, setVersions] = useState<NoteVersion[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<NoteVersionDocument | null>(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const listRequest = useRef(0);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; listRequest.current++; }; }, []);
  const reload = useCallback(async () => {
    if (!active.current) return;
    const request = ++listRequest.current;
    const canApply = () => active.current && request === listRequest.current;
    setLoading(true);
    try {
      const next = await listNoteVersions(db, ownerId, noteId);
      if (canApply()) { setVersions(next); setListError(null); }
    }
    catch { if (canApply()) setListError('Não foi possível carregar o histórico. Tente novamente.'); }
    finally { if (canApply()) setLoading(false); }
  }, [db, ownerId, noteId]);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    setConfirming(false);
    setPreview(null);
    setError(null);
    if (!selected) return;
    let active = true;
    void getNoteVersion(db, ownerId, noteId, selected).then((version) => {
      if (!version) throw new Error('Esta versão não está disponível nesta conta.');
      if (active) { setPreview(version); setError(null); }
    }).catch((failure) => { if (active) setError(userMessage(failure, 'Não foi possível abrir esta versão.')); });
    return () => { active = false; };
  }, [db, ownerId, noteId, selected, previewAttempt]);

  async function createVersion() {
    if (busy || loading) return;
    setBusy(true);
    setNotice(null);
    try {
      const created = await checkpointSubjectNote(db, ownerId, noteId);
      setCreateError(null);
      setNotice(created ? 'Versão guardada no histórico.' : 'O conteúdo atual já está guardado no histórico.');
      void syncNow().catch(() => undefined);
      await reload();
    }
    catch { setCreateError('Não foi possível criar uma versão. Tente novamente.'); }
    finally { setBusy(false); }
  }
  async function restore() {
    if (!preview || busy) return;
    setBusy(true);
    try { await onRestore(preview.id); }
    catch (failure) { setError(userMessage(failure, 'Não foi possível restaurar esta versão.')); }
    finally { setBusy(false); }
  }

  const displayError = selected ? error : listError;

  return <Modal visible animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={selected ? 'Voltar à lista de versões' : 'Fechar histórico'}
          disabled={busy} style={styles.headerAction} onPress={() => selected ? setSelected(null) : onClose()}>
          <FontAwesome name={selected ? 'arrow-left' : 'close'} size={19} color={palette.onChrome} />
        </Pressable>
        <Text style={styles.headerTitle}>{selected ? 'Visualizar versão' : 'Histórico de versões'}</Text>
      </View>
      {!selected && notice && <Text accessibilityLiveRegion="polite" style={[styles.description, styles.feedback]}>{notice}</Text>}
      {!selected && createError && <View style={styles.feedback}>
        <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.error}>{createError}</Text>
        <Pressable accessibilityRole="button" disabled={busy || loading} onPress={() => void createVersion()}>
          <Text style={styles.link}>Tentar guardar versão novamente</Text>
        </Pressable>
      </View>}
      {displayError && <View style={styles.feedback}>
        <Text accessibilityRole="alert" style={styles.error}>{displayError}</Text>
        {!selected && <Pressable accessibilityRole="button" disabled={busy} onPress={() => void reload()}>
          <Text style={styles.link}>Tentar novamente</Text>
        </Pressable>}
        {selected && !preview && <Pressable accessibilityRole="button" disabled={busy} onPress={() => setPreviewAttempt((value) => value + 1)}>
          <Text style={styles.link}>Tentar abrir versão novamente</Text>
        </Pressable>}
      </View>}
      {selected ? preview ? <View style={styles.preview} accessibilityLabel="Prévia da versão">
        <View style={styles.previewInfo}>
          <Text style={styles.title}>{preview.title}</Text>
          <Text style={styles.description}>{labels[preview.kind]} · {new Date(preview.createdAt).toLocaleString('pt-BR')}</Text>
          {confirming ? <View style={styles.confirmation}>
            <Text style={styles.description}>Restaurar esta versão? O conteúdo atual será preservado no histórico.</Text>
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => setConfirming(false)} style={styles.button}>
                <Text style={styles.link}>Cancelar</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void restore()} style={styles.button}>
                <Text style={styles.link}>{busy ? 'Restaurando…' : 'Confirmar restauração'}</Text>
              </Pressable>
            </View>
          </View> : <Pressable accessibilityRole="button" onPress={() => setConfirming(true)} style={styles.button}>
            <Text style={styles.link}>Restaurar esta versão</Text>
          </Pressable>}
        </View>
        <NoteBodyEditor key={preview.id} palette={palette} initialDocument={preview.document} editable={false}
          onDocumentChange={noChange} onOpenLink={noChange} scrollOnWeb={Platform.OS === 'web'}
          onResolveAttachment={onResolveAttachment} onOpenAttachment={onOpenAttachment}
          dom={{ style: styles.body, showsHorizontalScrollIndicator: false }} />
      </View> : !error && <ActivityIndicator accessibilityLabel="Carregando versão" color={palette.accent} style={styles.feedback} />
        : <ScrollView contentContainerStyle={styles.list}>
          <Text style={styles.description}>Versões automáticas agrupam alterações em intervalos de cinco minutos. Você também pode guardar uma versão do conteúdo atual.</Text>
          <Pressable accessibilityRole="button" disabled={busy || loading} onPress={() => void createVersion()} style={styles.button}>
            <Text style={styles.link}>{busy ? 'Guardando versão…' : 'Guardar versão atual'}</Text>
          </Pressable>
          {loading ? <ActivityIndicator accessibilityLabel="Carregando histórico" color={palette.accent} />
            : versions.length === 0 ? (listError || createError ? null : <EmptyState title="Seu histórico começa aqui" description="Guarde uma versão atual ou continue editando para criar versões automáticas." />)
              : versions.map((version) => <Pressable key={version.id} accessibilityRole="button"
                accessibilityLabel={`Visualizar versão de ${version.title} em ${new Date(version.createdAt).toLocaleString('pt-BR')}`} disabled={busy}
                onPress={() => setSelected(version.id)} style={styles.version}>
                <FontAwesome name="history" size={18} color={palette.muted} />
                <View style={styles.versionBody}>
                  <Text style={styles.versionTitle}>{version.title}</Text>
                  <Text style={styles.description}>{labels[version.kind]}</Text>
                  <Text style={styles.date}>{new Date(version.createdAt).toLocaleString('pt-BR')}</Text>
                </View>
                <FontAwesome name="angle-right" size={18} color={palette.muted} />
              </Pressable>)}
        </ScrollView>}
    </SafeAreaView>
  </Modal>;
}

const createStyles = (palette: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  header: { flexDirection: 'row', alignItems: 'center', backgroundColor: palette.chrome, paddingHorizontal: 8, minHeight: 58, gap: 4 },
  headerAction: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: palette.onChrome, fontSize: 18, fontWeight: '600', flex: 1 },
  list: { padding: 20, paddingBottom: 36, gap: 10 },
  description: { color: palette.muted, fontSize: 13, lineHeight: 20 },
  button: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 8 },
  link: { color: palette.link, fontSize: 13, fontWeight: '600' },
  version: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.border },
  versionBody: { flex: 1, gap: 4 },
  versionTitle: { color: palette.text, fontSize: 16, fontWeight: '600' },
  date: { color: palette.muted, fontSize: 11 },
  preview: { flex: 1, minHeight: 0 },
  previewInfo: { padding: 20, gap: 8 },
  title: { color: palette.text, fontSize: 24, fontWeight: '700' },
  body: { flex: 1, minHeight: 0, backgroundColor: palette.background },
  confirmation: { gap: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  feedback: { padding: 20, gap: 8 },
  error: { color: palette.danger, fontSize: 13, lineHeight: 19 },
});
