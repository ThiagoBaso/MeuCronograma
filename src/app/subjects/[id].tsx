import { userMessage } from '@/features/userMessage';
import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import { NoteImportAction } from '@/components/NoteImportAction';
import type { Palette } from '@/features/appearance/palette';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { EmptyState } from '@/components/EmptyState';
import { SubjectEditor } from '@/components/SubjectEditor';
import { getSubject } from '@/data/repositories';
import { listSubjectNotes, noteAncestors, noteChildren } from '@/data/subjectNotes';
import { listSubjectNoteLabels, type SubjectNoteLabel } from '@/data/noteLabels';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTaskRefresh } from '@/features/useTaskRefresh';
import { SUBJECT_COLORS, type SubjectNote, type SubjectWithSchedule } from '@/types/domain';

function normalized(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

export default function SubjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ownerId } = useAuth();
  return <SubjectNotebook key={JSON.stringify([ownerId, id])} />;
}

function SubjectNotebook() {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ id: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const router = useRouter();
  const db = useSQLiteContext();
  const { ownerId, isReady, syncStatus, syncNow } = useAuth();
  const [subject, setSubject] = useState<SubjectWithSchedule | null>(null);
  const [notes, setNotes] = useState<SubjectNote[]>([]);
  const [readErrorDetail, setReadErrorDetail] = useState('');
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState('');
  const [labels, setLabels] = useState<SubjectNoteLabel[]>([]);
  const [labelId, setLabelId] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);

  const reload = useCallback(async (isCurrent: () => boolean) => {
    if (!isReady || !ownerId) return;
    try {
      const [nextSubject, nextNotes, nextLabels] = await Promise.all([
        getSubject(db, ownerId, id), listSubjectNotes(db, ownerId, id), listSubjectNoteLabels(db, ownerId, id),
      ]);
      if (!isCurrent()) return;
      setSubject(nextSubject);
      setNotes(nextNotes);
      setLabels(nextLabels);
      setLabelId((selected) => selected && !nextLabels.some((label) => label.id === selected) ? null : selected);
    } catch (failure) {
      if (isCurrent()) setReadErrorDetail(userMessage(failure, ''));
      throw failure;
    }
  }, [db, ownerId, isReady, id, syncStatus]);
  const refresh = useTaskRefresh(reload, { inline: true, ready: isReady && Boolean(ownerId), scope: `${ownerId}:${id}` });
  const { error, loading: refreshing } = refresh;
  const opening = !subject && !error && (refreshing || !isReady);

  const filtered = useMemo(() => {
    const needle = normalized(query.trim());
    const candidates = needle || labelId ? notes : noteChildren(notes, null);
    return candidates.filter((note) => {
      const attached = labels.filter((label) => label.noteId === note.id);
      return (!labelId || attached.some((label) => label.id === labelId))
        && (!needle || normalized(`${note.title}\n${note.content}\n${attached.map((label) => label.name).join('\n')}`).includes(needle));
    });
  }, [notes, query, labels, labelId]);
  const availableLabels = [...new Map(labels.map((label) => [label.id, label])).values()];
  const selectedLabel = availableLabels.find((label) => label.id === labelId);
  const color = SUBJECT_COLORS.find((item) => item.id === subject?.colorId)?.value ?? palette.accent;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'Disciplina' }} />
      {error && <View style={styles.feedback}>
        <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.muted}>
          {subject ? 'Não foi possível atualizar o caderno. O conteúdo anterior foi mantido.' : 'Não foi possível abrir o caderno.'}
          {readErrorDetail ? ` ${readErrorDetail}` : ''}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Tentar novamente" accessibilityState={{ busy: refreshing, disabled: refreshing }}
          disabled={refreshing} onPress={refresh.retryIfIdle} style={styles.action}>
          <Text style={refreshing ? styles.muted : styles.link}>{refreshing && !subject ? 'Tentando novamente…' : 'Tentar novamente'}</Text>
        </Pressable>
      </View>}
      {opening ? <ActivityIndicator accessibilityLabel="Carregando disciplina" style={styles.loading} color={palette.accent} />
        : !subject ? refresh.loaded && !error && <View style={styles.feedback}>
          <EmptyState title="Disciplina não encontrada" description="Esta disciplina não está disponível nesta conta." />
        </View> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {refreshing && <Text accessibilityLiveRegion="polite" style={styles.muted}>Atualizando caderno…</Text>}
          <View style={styles.subjectHeader}>
            <View style={[styles.subjectIcon, { backgroundColor: `${color}18` }]}>
              <FontAwesome name={subject.kind === 'academic' ? 'book' : 'folder-open-o'} size={22} color={color} />
            </View>
            <View style={styles.subjectInfo}>
              <Text style={styles.subjectName}>{subject.name}</Text>
              <Text style={styles.muted}>{subject.kind === 'academic' ? 'Matéria' : 'Cotidiano'}{subject.archivedAt ? ' · Arquivada' : ''}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Editar disciplina" onPress={() => setEditing(true)} style={styles.editAction}>
              <FontAwesome name="pencil" size={13} color={palette.secondary} /><Text style={styles.link}>Editar</Text>
            </Pressable>
          </View>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Anotações</Text>
            <NoteImportAction db={db} ownerId={ownerId} subjectId={subject.id} disabled={Boolean(subject.archivedAt)} onImported={(id) => {
              void syncNow();
              router.push({ pathname: '/notes/[id]', params: { id } });
            }} />
            <Pressable accessibilityRole="button" accessibilityLabel="Nova anotação da disciplina" style={styles.action}
              onPress={() => router.push({ pathname: '/notes/[id]', params: { id: 'new', subjectId: subject.id } })}>
              <FontAwesome name="plus" size={12} color={palette.secondary} /><Text style={styles.link}>Nova anotação</Text>
            </Pressable>
          </View>
          <View style={styles.searchRow}><View style={styles.search}>
            <FontAwesome name="search" size={14} color={palette.muted} />
            <TextInput accessibilityLabel="Buscar anotações" placeholder="Buscar anotações" placeholderTextColor={palette.placeholder}
              value={query} onChangeText={setQuery} style={styles.searchInput} />
          </View><Pressable accessibilityRole="button" accessibilityLabel="Filtrar por etiqueta" accessibilityState={{ selected: Boolean(labelId), expanded: filterOpen }} onPress={() => setFilterOpen(true)} style={[styles.filterButton, labelId && styles.filterActive]}>
            <FontAwesome name="filter" size={17} color={labelId ? palette.onPrimary : palette.muted} />
          </Pressable></View>
          {selectedLabel && <Pressable accessibilityRole="button" accessibilityLabel="Limpar filtro de etiqueta" onPress={() => setLabelId(null)} style={styles.activeLabel}><FontAwesome name="tag" size={11} color={palette.accent} /><Text style={styles.activeLabelText}>{selectedLabel.name}  ×</Text></Pressable>}
          {filtered.length === 0 ? (!error && !refreshing && <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{query.trim() || labelId ? 'Nenhuma anotação encontrada' : 'Seu caderno começa aqui'}</Text>
            <Text style={styles.muted}>{query.trim() || labelId ? 'Experimente outra busca ou etiqueta.' : 'Crie páginas para registrar suas aulas, resumos e ideias.'}</Text>
            {Boolean(query.trim() || labelId) && <Pressable accessibilityRole="button" style={styles.action}
              onPress={() => { setQuery(''); setLabelId(null); setFilterOpen(false); }}><Text style={styles.link}>Limpar busca e filtros</Text></Pressable>}
          </View>) : filtered.map((note) => <Pressable key={note.id} accessibilityRole="button" accessibilityLabel={`Abrir anotação ${note.title}`}
            onPress={() => router.push({ pathname: '/notes/[id]', params: { id: note.id } })} style={styles.noteRow}>
            <FontAwesome name="file-text-o" size={19} color={palette.muted} style={styles.noteIcon} />
            <View style={styles.noteInfo}>
              <Text style={styles.noteTitle}>{note.title}</Text>
              {(query.trim().length > 0 || labelId) && noteAncestors(notes, note).length > 0 &&
                <Text style={styles.date}>{noteAncestors(notes, note).map((parent) => parent.title).join(' › ')}</Text>}
              {note.content.trim() ? <Text style={styles.preview} numberOfLines={2}>{note.content.trim().replace(/\s+/g, ' ')}</Text> : null}
              <Text style={styles.date}>Atualizada em {new Date(note.updatedAt).toLocaleDateString('pt-BR')}</Text>
            </View>
            <FontAwesome name="angle-right" size={18} color={palette.muted} />
          </Pressable>)}
        </ScrollView>}
      {editing && subject && <SubjectEditor subject={subject} onClose={() => setEditing(false)} onSaved={refresh.retry} />}
      <Modal visible={filterOpen} transparent animationType="fade" onRequestClose={() => setFilterOpen(false)}>
        <View style={styles.filterBackdrop}><View style={styles.filterPanel}>
          <View style={styles.filterHeader}><Text style={styles.filterTitle}>Filtrar por etiqueta</Text><Pressable accessibilityRole="button" onPress={() => setFilterOpen(false)}><Text style={styles.link}>Fechar</Text></Pressable></View>
          <ScrollView keyboardShouldPersistTaps="handled"><Pressable accessibilityRole="button" accessibilityState={{ selected: !labelId }} onPress={() => { setLabelId(null); setFilterOpen(false); }} style={styles.filterOption}><Text style={styles.filterOptionText}>Todas as etiquetas{!labelId ? ' ✓' : ''}</Text></Pressable>
            {availableLabels.map((label) => <Pressable key={label.id} accessibilityRole="button" accessibilityState={{ selected: labelId === label.id }} onPress={() => { setLabelId(label.id); setFilterOpen(false); }} style={styles.filterOption}><Text style={styles.filterOptionText}>{label.name}{labelId === label.id ? ' ✓' : ''}</Text></Pressable>)}
            {availableLabels.length === 0 && <Text style={styles.muted}>Nenhuma etiqueta nas anotações desta disciplina.</Text>}
          </ScrollView>
        </View></View>
      </Modal>
    </View>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  content: { padding: 20, paddingBottom: 32 },
  loading: { marginTop: 40 },
  feedback: { padding: 20 },
  subjectHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  subjectIcon: { width: 46, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  subjectInfo: { flex: 1, gap: 4 },
  subjectName: { fontSize: 24, fontWeight: '700', color: palette.text },
  muted: { color: palette.muted, fontSize: 13, lineHeight: 20 },
  editAction: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 44, paddingHorizontal: 4 },
  action: { flexDirection: 'row', gap: 7, alignItems: 'center', minHeight: 44, alignSelf: 'flex-start' },
  link: { color: palette.link, fontSize: 13, fontWeight: '600' },
  sectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 28, marginBottom: 10 },
  sectionTitle: { color: palette.text, fontSize: 18, fontWeight: '600', flexShrink: 1 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.raised, borderRadius: 10, paddingHorizontal: 12 },
  filterButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.raised, borderRadius: 10 },
  filterActive: { backgroundColor: palette.primary },
  activeLabel: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, backgroundColor: palette.selected },
  activeLabelText: { color: palette.accent, fontSize: 12 },
  filterBackdrop: { flex: 1, backgroundColor: '#0006', justifyContent: 'flex-end' },
  filterPanel: { backgroundColor: palette.menu, padding: 20, borderTopLeftRadius: 18, borderTopRightRadius: 18, maxHeight: '70%' },
  filterHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  filterTitle: { fontSize: 18, fontWeight: '700', color: palette.text },
  filterOption: { minHeight: 44, justifyContent: 'center' },
  filterOptionText: { fontSize: 15, color: palette.text },
  searchInput: { flex: 1, minHeight: 44, color: palette.text, fontSize: 14 },
  empty: { gap: 6, paddingVertical: 32 },
  emptyTitle: { color: palette.text, fontSize: 16, fontWeight: '600' },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 17, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.border },
  noteIcon: { alignSelf: 'flex-start', marginTop: 2 },
  noteInfo: { flex: 1, gap: 5 },
  noteTitle: { color: palette.text, fontSize: 16, fontWeight: '600' },
  preview: { color: palette.muted, fontSize: 14, lineHeight: 20 },
  date: { color: palette.placeholder, fontSize: 12 },
});
