import { useContext, useEffect, useState } from 'react';
import { NavigationContext } from '@react-navigation/native';
import { StyleSheet, View } from 'react-native';
import { Backing } from '../common/Backing';
import { Body, SmallButton } from '../common/components';
import { useAppStore } from '../common/StoreContext';
import { WeekSchedule } from '../common/WeekSchedule';
import { TeacherScreen } from '../teachers/TeacherScreen';

/**
 * Вкладка «Неделя»: неделя выбранной группы; отсюда же открывается поиск преподавателя. Нажатие на саму вкладку всегда возвращает к
 * своей группе и неделе по умолчанию; при возврате кнопкой «назад» открытое остаётся.
 */
export function ScheduleScreen() {
  const entries = useAppStore((s) => s.entries);
  const group = useAppStore((s) => s.group);
  const subgroup = useAppStore((s) => s.subgroup);
  const [teachers, setTeachers] = useState(false);
  const [visit, setVisit] = useState(0);
  const navigation = useContext(NavigationContext) as unknown as { addListener(event: 'tabPress', listener: () => void): () => void } | undefined;

  useEffect(
    () =>
      navigation?.addListener('tabPress', () => {
        setTeachers(false);
        setVisit((n) => n + 1);
      }),
    [navigation],
  );

  if (teachers) return <TeacherScreen onClose={() => setTeachers(false)} />;

  return (
    <WeekSchedule
      key={visit}
      entries={entries}
      subgroup={subgroup}
      withNotes
      header={
        <View testID="week-header" style={styles.header}>
          <View testID="week-group" style={styles.group}>
            <Backing>
              <Body muted>
                {group?.name}
                {subgroup !== null ? ` · ${subgroup} подгруппа` : ''}
              </Body>
            </Backing>
          </View>
          <SmallButton label="Расписание преподавателя" onPress={() => setTeachers(true)} />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  // при крупном шрифте кнопка уходит на следующую строку, а не сжимает название группы
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 },
  group: { flexGrow: 1 },
});
