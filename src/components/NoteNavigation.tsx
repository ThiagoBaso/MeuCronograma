import { useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { noteAncestors, noteChildren } from '@/data/subjectNotes';
import type { SubjectNote } from '@/types/domain';

export function NoteNavigation({ notes, noteId, parentId, subjectName, disabled, onSubject, onOpen, onCreate }: {
  notes: SubjectNote[]; noteId?: string; parentId?: string; subjectName: string; disabled: boolean;
  onSubject: () => void; onOpen: (id: string) => void; onCreate: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const current = notes.find((note) => note.id === noteId);
  const parent = notes.find((note) => note.id === parentId);
  const ancestors = current ? noteAncestors(notes, current)
    : parent ? [...noteAncestors(notes, parent), parent] : [];
  const children = noteId ? noteChildren(notes, noteId) : [];
  return <View style={styles.container}>
    {ancestors.length > 0 && <View style={styles.row}>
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
    </View>}
    {children.length > 0 && <ScrollView style={styles.children} keyboardShouldPersistTaps="handled">
      {children.map((note) => <Pressable key={note.id} accessibilityRole="button"
        accessibilityLabel={`Abrir subpágina ${note.title}`} disabled={disabled} onPress={() => onOpen(note.id)} style={styles.child}>
        <Text numberOfLines={1} style={styles.childText}>↳ {note.title}</Text><Text style={styles.separator}>›</Text>
      </Pressable>)}
    </ScrollView>}
  </View>;
}

const createStyles = (palette: Palette) => StyleSheet.create({
  container: { paddingHorizontal: 24, marginBottom: 8, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  trail: { flex: 1 },
  separator: { color: palette.placeholder, fontSize: 16 },
  link: { color: palette.link, fontSize: 13, paddingVertical: 10 },
  create: { minHeight: 44, justifyContent: 'center' },
  children: { maxHeight: 112 },
  child: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 40 },
  childText: { flex: 1, color: palette.text, fontSize: 14 },
});
