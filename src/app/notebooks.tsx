import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { Stack, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { EmptyState } from '@/components/EmptyState';
import { filterNotebookNotes, listNotebookNotes, type NotebookNote } from '@/data/subjectNotes';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTaskRefresh } from '@/features/useTaskRefresh';
import { listLabels, noteIdsForLabel, type NoteLabel } from '@/data/noteLabels';

export default function NotebooksScreen() {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const db = useSQLiteContext();
  const router = useRouter();
  const { ownerId, isReady, syncStatus } = useAuth();
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [labelId, setLabelId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<{ ownerId: string; labelId: string | null; notes: NotebookNote[]; labels: NoteLabel[]; labeledIds: string[] } | null>(null);
  const reload = useCallback(async (isCurrent: () => boolean) => {
    if (!isReady || !ownerId) return;
    const [notes, labels, labeledIds] = await Promise.all([
      listNotebookNotes(db, ownerId), listLabels(db, ownerId),
      labelId ? noteIdsForLabel(db, ownerId, labelId) : Promise.resolve([]),
    ]);
    if (isCurrent()) setSnapshot({ ownerId, labelId, notes, labels, labeledIds });
  }, [db, ownerId, isReady, syncStatus, labelId]);
  const refresh = useTaskRefresh(reload, { inline: true, ready: isReady && Boolean(ownerId), scope: JSON.stringify([ownerId, labelId]) });
  const current = isReady && snapshot?.ownerId === ownerId ? snapshot : null;
  const labels = current?.labels ?? [];
  const { error, loading: refreshing } = refresh;
  const previousFilter = Boolean(current && current.labelId !== labelId);
  const results = filterNotebookNotes(current?.notes ?? [], query, favoritesOnly).filter((note) => !current?.labelId || current.labeledIds.includes(note.id));

  function selectLabel(nextLabel: string | null) {
    if (nextLabel === labelId) return;
    refresh.reset();
    setLabelId(nextLabel);
  }

  return <View style={styles.screen}>
    <Stack.Screen options={{ title: 'Anotações', headerRight: () =>
      <Pressable accessibilityRole="button" accessibilityLabel="Abrir lixeira de anotações" style={styles.trash}
        onPress={() => router.push('/note-trash')}>
        <FontAwesome name="trash-o" size={20} color={palette.onChrome} />
      </Pressable> }} />
    <View style={styles.controls}>
      <View style={styles.search}>
        <FontAwesome name="search" size={16} color={palette.muted} />
        <TextInput accessibilityLabel="Buscar em todas as anotações" placeholder="Buscar nas disciplinas e notas"
          placeholderTextColor={palette.placeholder} value={query} onChangeText={setQuery} style={styles.input} />
      </View>
      <Text style={styles.subject}>Busque por título, trecho ou disciplina. Para etiquetas, use os filtros abaixo.</Text>
      <View style={styles.filters}>
        {([false, true] as const).map((favorite) => <Pressable key={String(favorite)} accessibilityRole="button"
          accessibilityState={{ selected: favoritesOnly === favorite }} onPress={() => setFavoritesOnly(favorite)}
          style={[styles.filter, favoritesOnly === favorite && styles.selected]}>
          <Text style={[styles.filterText, favoritesOnly === favorite && styles.selectedText]}>{favorite ? 'Favoritas' : 'Todas'}</Text>
        </Pressable>)}
      </View>
      {labels.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        <Pressable accessibilityRole="button" accessibilityState={{ selected: !labelId }} onPress={() => selectLabel(null)} style={[styles.filter, !labelId && styles.selected]}><Text style={[styles.filterText, !labelId && styles.selectedText]}>Todas as etiquetas</Text></Pressable>
        {labels.map((label) => <Pressable key={label.id} accessibilityRole="button" accessibilityState={{ selected: labelId === label.id }} onPress={() => selectLabel(label.id)} style={[styles.filter, labelId === label.id && styles.selected]}><Text style={[styles.filterText, labelId === label.id && styles.selectedText]}>{label.name}</Text></Pressable>)}
      </ScrollView>}
    </View>
    {error && <View style={styles.feedback}>
      <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.subject}>
        {current ? 'Não foi possível atualizar as anotações.' : 'Não foi possível carregar as anotações.'}
        {current && !previousFilter && ' Os resultados anteriores foram mantidos.'}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Tentar novamente" accessibilityState={{ busy: refreshing, disabled: refreshing }}
        disabled={refreshing} onPress={refresh.retryIfIdle}>
        <Text style={refreshing ? [styles.retry, styles.subject] : styles.retry}>
          {refreshing && !current ? 'Tentando novamente…' : 'Tentar novamente'}
        </Text>
      </Pressable>
    </View>}
    {!current && !error ? <ActivityIndicator accessibilityLabel="Carregando anotações" color={palette.accent} style={styles.feedback} />
      : current && <ScrollView contentContainerStyle={styles.results} keyboardShouldPersistTaps="handled">
        {refreshing && <Text accessibilityLiveRegion="polite" style={styles.subject}>Atualizando anotações…</Text>}
        {previousFilter && <Text accessibilityLiveRegion="polite" style={styles.subject}>
          {error && !refreshing ? 'A consulta falhou. A lista ainda mostra os resultados do filtro anterior.' : 'Exibindo os resultados do filtro anterior até atualizar a consulta.'}
        </Text>}
        {results.length === 0 ? (!error && !refreshing && !previousFilter && <EmptyState title={labelId || query.trim() ? 'Nenhuma anotação encontrada' : favoritesOnly ? 'Nenhuma anotação favorita' : 'Seus cadernos começam nas disciplinas'}
          description={labelId ? 'Experimente outra etiqueta ou altere os filtros.' : query.trim() ? 'Busque por título, trecho ou disciplina. Para etiquetas, use os filtros acima.' : favoritesOnly ? 'Abra o menu de três pontos de uma anotação e escolha “Adicionar aos favoritos”.' : 'Crie uma anotação dentro de uma disciplina.'} />
          ) : results.map((note) => <Pressable key={note.id} accessibilityRole="button"
            accessibilityLabel={`Abrir anotação ${note.title} de ${note.subjectName}`}
            onPress={() => router.push({ pathname: '/notes/[id]', params: { id: note.id } })} style={styles.note}>
            <FontAwesome name={note.favoritedAt ? 'star' : 'file-text-o'} size={18} color={note.favoritedAt ? palette.warning : palette.muted} />
            <View style={styles.noteBody}>
              <Text style={styles.noteTitle}>{note.title}</Text>
              <Text style={styles.subject}>{note.subjectName}{note.subjectArchivedAt ? ' · Arquivada' : ''}</Text>
              {note.content.trim().length > 0 && <Text numberOfLines={2} style={styles.preview}>{note.content.trim().replace(/\s+/g, ' ')}</Text>}
            </View>
            <FontAwesome name="angle-right" size={18} color={palette.muted} />
          </Pressable>)}
        {results.length === 0 && !error && !refreshing && !previousFilter && !query.trim() && !labelId && !favoritesOnly && <Pressable accessibilityRole="button"
          onPress={() => router.push('/(tabs)/subjects')} style={styles.emptyAction}>
          <Text style={styles.retry}>Ir para disciplinas</Text>
        </Pressable>}
        {results.length === 0 && Boolean(query.trim() || labelId || favoritesOnly) && <Pressable accessibilityRole="button"
          onPress={() => { setQuery(''); selectLabel(null); setFavoritesOnly(false); }}>
          <Text style={styles.retry}>Limpar busca e filtros</Text>
        </Pressable>}
      </ScrollView>}
  </View>;
}

const createStyles = (palette: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  trash: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  controls: { padding: 20, gap: 12 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.raised, borderRadius: 10, paddingHorizontal: 12 },
  input: { flex: 1, minHeight: 44, minWidth: 0, color: palette.text, fontSize: 14 },
  filters: { flexDirection: 'row', gap: 8 },
  filter: { paddingHorizontal: 16, minHeight: 42, justifyContent: 'center', borderRadius: 9, backgroundColor: palette.raised },
  selected: { backgroundColor: palette.primary },
  filterText: { color: palette.text, fontSize: 13, fontWeight: '600' },
  selectedText: { color: palette.onPrimary },
  results: { paddingHorizontal: 20, paddingBottom: 30 },
  emptyAction: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  note: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 17, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.border },
  noteBody: { flex: 1, gap: 5 },
  noteTitle: { color: palette.text, fontSize: 16, fontWeight: '600' },
  subject: { color: palette.muted, fontSize: 12 },
  preview: { color: palette.muted, fontSize: 14, lineHeight: 20 },
  feedback: { padding: 20 },
  retry: { color: palette.secondary, paddingVertical: 12 },
});
