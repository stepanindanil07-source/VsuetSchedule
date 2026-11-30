import { useContext, useEffect, useMemo, useState } from 'react';
import { NavigationContext } from '@react-navigation/native';
import { BackHandler, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { searchTeachers, teacherLessons, teacherList, type GroupEntry, type Teacher } from '../../domain/teachers';
import { Backing } from '../common/Backing';
import { Banner, Body, SmallButton, Title } from '../common/components';
import { useAppStore, useServices } from '../common/StoreContext';
import { Screen } from '../common/Screen';
import { Text, TextInput } from '../common/text';
import { useTheme } from '../common/theme';
import { WeekSchedule } from '../common/WeekSchedule';
import { useKeyboardOverlap } from '../map/useKeyboardOverlap';

const NOTE = 'Составлено из расписаний групп, возможны неточности';

/** Поиск преподавателя по фамилии и его неделя, собранная из расписаний групп. */
export function TeacherScreen({ onClose }: { onClose(): void }) {
  const t = useTheme();
  const { datasets } = useServices();
  const revision = useAppStore((s) => s.revision);
  const navigation = useContext(NavigationContext);
  const keyboard = useKeyboardOverlap();
  const [entries, setEntries] = useState<GroupEntry[] | null>(null);
  const [query, setQuery] = useState('');
  const [teacher, setTeacher] = useState<Teacher | null>(null);

  useEffect(() => {
    void datasets.entriesWithGroups().then(setEntries);
  }, [datasets, revision]);

  // системная «назад»: от недели к списку, от списка к расписанию группы; на других вкладках не вмешивается
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navigation !== undefined && !navigation.isFocused()) return false;
      if (teacher !== null) setTeacher(null);
      else onClose();
      return true;
    });
    return () => subscription.remove();
  }, [navigation, teacher, onClose]);

  const list = useMemo(() => teacherList(entries ?? []), [entries]);
  const found = useMemo(() => searchTeachers(list, query), [list, query]);
  const lessons = useMemo(() => (teacher === null ? [] : teacherLessons(entries ?? [], teacher.key)), [entries, teacher]);
  const rows = useMemo(() => lessons.map((l) => l.entry), [lessons]);
  const groups = useMemo(() => new Map(lessons.map((l) => [l.entry.id, l.groups])), [lessons]);

  if (teacher !== null) {
    return (
      <WeekSchedule
        key={teacher.key}
        entries={rows}
        subgroup={null}
        groupsOf={(id) => groups.get(id)}
        header={
          <View style={styles.header}>
            <View style={styles.links}>
              <SmallButton label="‹ Другой преподаватель" onPress={() => setTeacher(null)} />
              <SmallButton label="‹ Расписание группы" onPress={onClose} />
            </View>
            <Backing>
              <Title>{teacher.name}</Title>
            </Backing>
            <Banner tone="info">{NOTE}</Banner>
          </View>
        }
      />
    );
  }

  return (
    <Screen margin ref={keyboard.ref} style={[styles.screen, { paddingBottom: keyboard.overlap }]}>
      <SmallButton label="‹ Расписание группы" onPress={onClose} style={styles.back} />
      <TextInput
        testID="teacher-search"
        accessibilityLabel="Фамилия преподавателя"
        placeholder="Фамилия преподавателя"
        placeholderTextColor={t.muted}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        style={[styles.input, { borderRadius: t.radius.button, color: t.text, backgroundColor: t.card, borderColor: t.border }]}
      />
      <Banner tone="info">{NOTE}</Banner>
      <FlatList
        data={found}
        keyExtractor={(item) => item.key}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" onPress={() => setTeacher(item)} style={[styles.row, { borderRadius: t.radius.button, backgroundColor: t.card, borderColor: t.border }]}>
            <Text style={{ color: t.text, fontSize: 16 }}>{item.name}</Text>
          </Pressable>
        )}
        ListEmptyComponent={
          <Backing>
            <Body muted>{entries === null ? 'Собираю список…' : 'Такого преподавателя в расписаниях групп нет'}</Body>
          </Backing>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  header: { gap: 8 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 8 },
  back: { alignSelf: 'flex-start' },
  input: { borderWidth: StyleSheet.hairlineWidth, minHeight: 48, paddingHorizontal: 14, fontSize: 16 },
  list: { gap: 6, paddingBottom: 24 },
  row: { borderWidth: StyleSheet.hairlineWidth, minHeight: 48, justifyContent: 'center', paddingHorizontal: 14 },
});
