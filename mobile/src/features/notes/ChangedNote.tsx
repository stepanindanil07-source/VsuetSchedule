import { StyleSheet } from 'react-native';
import type { LessonNote } from '../../domain/notes';
import { readableSubject } from '../../domain/schedule';
import { Card } from '../common/components';
import { Text } from '../common/text';
import { useTheme } from '../common/theme';
import { NotePencil, NoteStrip } from './NotePencil';

/** Заметка, чьей пары в расписании этого дня нет: стоит вверху дня и не пропадает молча. */
export function ChangedNote({ note, otherWeek, onPress }: { note: LessonNote; otherWeek: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Card>
      <Text style={[styles.title, { color: t.text }]}>{otherWeek ? 'На этой неделе этой пары нет' : 'Пара изменилась в расписании'}</Text>
      <Text style={[styles.was, { color: t.muted }]}>{`Было: ${readableSubject(note.groupId, note.subject)}, ${note.startTime}`}</Text>
      <NoteStrip text={note.text} />
      <NotePencil filled onPress={onPress} />
    </Card>
  );
}

const styles = StyleSheet.create({
  // текст не заезжает под карандаш
  title: { fontSize: 15, fontWeight: '700', paddingRight: 36 },
  was: { fontSize: 13, marginTop: 2, paddingRight: 36 },
});
