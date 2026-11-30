import { useMemo, useState, type ReactNode } from 'react';
import type { EntryRow } from '../../storage/datasetRepo';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { addDays, dayMonth, mondayOf, todayIso, weekdayName, weekdayOf } from '../../domain/dates';
import { datedOnly, inRange, lessonsOn, weekDates } from '../../domain/schedule';
import { weekTypeLabel } from '../../domain/weeks';
import { Backing } from './Backing';
import { Body, Card } from './components';
import { LessonCard } from './LessonCard';
import { Screen } from './Screen';
import { Text } from './text';
import { useTheme } from './theme';
import { WeekTypePrompt } from './WeekTypePrompt';
import { useWeekResolver } from './week';
import { useScheduleDates } from './scheduleDates';
import { useSideSwipe } from './useSideSwipe';
import { ChangedNote } from '../notes/ChangedNote';
import { useLessonNotes } from '../notes/useLessonNotes';

/** Неделя занятий (группы или преподавателя): переключение недель в пределах дат расписания, тип недели в заголовке. */
export function WeekSchedule({ entries, subgroup, groupsOf, header, withNotes }: {
  entries: readonly EntryRow[];
  subgroup: number | null;
  /** Заметки есть только в расписании своей группы. */
  withNotes?: boolean;
  /** Группы на занятии: нужны в расписании преподавателя. */
  groupsOf?(entryId: string): string[] | undefined;
  header: ReactNode;
}) {
  const t = useTheme();
  const resolve = useWeekResolver();
  const notes = useLessonNotes();
  const { term, range } = useScheduleDates(entries);
  /** Неделя, до которой долистали; null: та, что открывается сама. */
  const [chosen, setMonday] = useState<string | null>(null);
  const today = todayIso();

  // дальше первой и последней недели с данными листать нечего; после смены группы выбранная неделя подтягивается в её границы
  const first = range === undefined ? undefined : mondayOf(range.start);
  const last = range === undefined ? undefined : mondayOf(range.end);
  const within = (week: string): string => (first !== undefined && week < first ? first : last !== undefined && week > last ? last : week);
  const current = mondayOf(today);
  // в свободное воскресенье вся неделя уже прошла: открывается следующая
  const freeSunday =
    weekdayOf(today) === 7 &&
    lessonsOn(entries, today, resolve(today).type, subgroup, term).length === 0 &&
    (!withNotes || notes.forDay(today).changed.length === 0);
  const monday = within(chosen ?? (freeSunday ? addDays(current, 7) : current));

  const swipe = useSideSwipe((direction) => {
    if (monday !== (direction === 1 ? last : first)) setMonday(addDays(monday, 7 * direction));
  });

  const days = useMemo(() => weekDates(monday), [monday]);
  const week = resolve(monday);
  // тип недели имеет смысл только в семестре и там, где расписание повторяется по неделям
  const weekly = (term === undefined || days.some((d) => inRange(d, term))) && !datedOnly(entries);
  const upcoming = freeSunday && monday === addDays(current, 7);
  const hint = monday === current ? 'текущая неделя' : upcoming ? 'следующая неделя' : within(current) === current ? 'к этой неделе' : last !== undefined && current > last ? 'семестр закончился' : null;
  const away = hint === 'к этой неделе';
  const caption = [weekly ? weekTypeLabel(week.type) : null, hint].filter(Boolean).join(' · ');

  return (
    <Screen margin>
    <View style={styles.swipe} {...swipe}>
    <ScrollView contentContainerStyle={styles.content}>
      {header}

      <View style={styles.nav}>
        <NavButton label="‹" hint="Предыдущая неделя" disabled={monday === first} onPress={() => setMonday(addDays(monday, -7))} />
        {/* когда открыта другая неделя, середина это кнопка возврата и выглядит как кнопка */}
        <Pressable testID="week-middle" accessibilityRole="button" onPress={() => away && setMonday(current)} style={[styles.navCenter, { borderRadius: t.radius.button }, away && { backgroundColor: t.accent }]}>
          <MiddleBacking away={away}>
            <Text style={{ color: t.text, fontWeight: '700', fontSize: 16, textAlign: 'center' }}>
              {dayMonth(days[0])} – {dayMonth(days[6])}
            </Text>
            {caption !== '' && <Text style={{ color: away ? t.primary : t.muted, fontSize: 13, fontWeight: away ? '700' : '400', textAlign: 'center' }}>{caption}</Text>}
          </MiddleBacking>
        </Pressable>
        <NavButton label="›" hint="Следующая неделя" disabled={monday === last} onPress={() => setMonday(addDays(monday, 7))} />
      </View>

      {weekly && week.type === null && <WeekTypePrompt />}

      {days.map((date) => {
        const covered = range === undefined || inRange(date, range);
        const lessons = covered ? lessonsOn(entries, date, resolve(date).type, subgroup, term) : [];
        const isToday = date === today;
        const dayNotes = withNotes ? notes.forDay(date) : undefined;
        const changed = dayNotes?.changed ?? [];
        if (lessons.length === 0 && changed.length === 0 && date > addDays(monday, 5)) return null; // пустое воскресенье не показываем
        return (
          <View key={date} style={styles.day}>
            <Backing>
              <Text style={{ color: isToday ? t.primary : t.text, fontWeight: '700', fontSize: 16 }}>
                {capitalize(weekdayName(days.indexOf(date) + 1))}, {dayMonth(date)}
                {isToday ? ' · сегодня' : ''}
              </Text>
            </Backing>
            {changed.map((note) => (
              <ChangedNote key={note.id} note={note} otherWeek={dayNotes!.otherWeek(note)} onPress={() => dayNotes!.editChanged(note)} />
            ))}
            {lessons.length === 0 ? (
              <Card>
                <Body muted>{covered ? 'Занятий нет' : 'Нет данных на этот период'}</Body>
              </Card>
            ) : (
              lessons.map((l) => <LessonCard key={l.entry.id} lesson={l} showSubgroup={subgroup === null} groups={groupsOf?.(l.entry.id)} note={dayNotes?.note(l.entry)} />)
            )}
          </View>
        );
      })}
    </ScrollView>
    </View>
    {notes.editor}
    </Screen>
  );
}

/** Даты недели лежат на фоне, пока это не кнопка возврата с собственной заливкой. */
function MiddleBacking({ away, children }: { away: boolean; children: ReactNode }) {
  return away ? <>{children}</> : <Backing style={styles.middle}>{children}</Backing>;
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function NavButton({ label, hint, disabled, onPress }: { label: string; hint: string; disabled: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      // рамка задана в любой теме: Android не сбрасывает пропавшие свойства
      style={[styles.navButton, { borderRadius: t.radius.button, backgroundColor: t.accent, borderWidth: t.softEdge === null ? 0 : 1.2, borderColor: t.softEdge ?? t.accent, opacity: disabled ? 0.35 : 1 }]}
    >
      <Text style={{ color: t.primary, fontSize: 24, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  swipe: { flex: 1 },
  content: { padding: 16, gap: 12 },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 },
  navButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  navCenter: { flex: 1, alignItems: 'center', minHeight: 48, justifyContent: 'center' },
  day: { gap: 8, marginTop: 6 },
  middle: { alignSelf: 'center' },
});
