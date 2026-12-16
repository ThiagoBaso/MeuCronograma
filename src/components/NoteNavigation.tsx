import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { noteAncestors, noteChildren } from '@/data/subjectNotes';
import type { SubjectNote } from '@/types/domain';

export function NoteNavigation({ notes, noteId, parentId, subjectName, disabled, onSubject, onOpen, onCreate }: {
  notes: SubjectNote[]; noteId?: string; parentId?: string; subjectName: string; disabled: boolean;
  onSubject: () => void; onOpen: (id: string) => void; onCreate: () => void;
}) {
  const current = notes.find((note) => note.id === noteId);
  const parent = notes.find((note) => note.id === parentId);
  const ancestors = current ? noteAncestors(notes, current)
    : parent ? [...noteAncestors(notes, parent), parent] : [];
  const children = noteId ? noteChildren(notes, noteId) : [];
  return <View style={styles.container}>
    <View style={styles.row}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.trail}>
        <View style={styles.row}>
          <Pressable accessibilityRole="button" accessibilityLabel="Abrir caderno da disciplina" disabled={disabled} onPress={onSubject}>
            <Text style={styles.link}>{subjectName}</Text>
          </Pressable>
          {ancestors.map((note) => <View style={styles.row} key={note.id}>
            <Text style={styles.separator}>›</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Abrir página ${note.title}`}
              disabled={disabled} onPress={() => onOpen(note.id)}><Text style={styles.link}>{note.title}</Text></Pressable>
          </View>)}
        </View>
      </ScrollView>
      <Pressable accessibilityRole="button" accessibilityLabel="Nova subpágina" disabled={disabled} onPress={onCreate} style={styles.create}>
        <Text style={styles.link}>+ Subpágina</Text>
      </Pressable>
    </View>
    {children.length > 0 && <ScrollView style={styles.children} keyboardShouldPersistTaps="handled">
      {children.map((note) => <Pressable key={note.id} accessibilityRole="button"
        accessibilityLabel={`Abrir subpágina ${note.title}`} disabled={disabled} onPress={() => onOpen(note.id)} style={styles.child}>
        <Text numberOfLines={1} style={styles.childText}>↳ {note.title}</Text><Text style={styles.separator}>›</Text>
      </Pressable>)}
    </ScrollView>}
  </View>;
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 24, marginBottom: 8, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  trail: { flex: 1 },
  separator: { color: '#858B94', fontSize: 16 },
  link: { color: '#005DB7', fontSize: 13, paddingVertical: 10 },
  create: { minHeight: 44, justifyContent: 'center' },
  children: { maxHeight: 112 },
  child: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 40 },
  childText: { flex: 1, color: '#434750', fontSize: 14 },
});
