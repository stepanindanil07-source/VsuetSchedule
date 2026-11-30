import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { addDays, dayMonth, longDate, minutesOfDay, todayIso, weekdayOf } from '../../domain/dates';
import { datedOnly, daySummary, inRange, lessonsOn, nextLessonDay, phasesAt } from '../../domain/schedule';
import { weekTypeLabel } from '../../domain/weeks';
import { Backing } from '../common/Backing';
import { Banner, Body, Card, Segmented } from '../common/components';
import { LessonCard } from '../common/LessonCard';
import { Screen } from '../common/Screen';
import { Text } from '../common/text';
import { useAppStore } from '../common/StoreContext';
import { useTheme } from '../common/theme';
import { WeekTypePrompt } from '../common/WeekTypePrompt';
import { useWeekResolver } from '../common/week';
import { ChangedNote } from '../notes/ChangedNote';
import { useLessonNotes } from '../notes/useLessonNotes';
import { useScheduleDates } from '../common/scheduleDates';

/**
 * Вкладка «День»: занятия на сегодня с подсветкой текущего и ближайшего, по переключателю занятия на завтра. Сам экран на «Завтра» не
 * переключается: когда пары кончились, под ними появляется карточка-подсказка. Время обновляется раз в минуту.
 */
export function TodayScreen() {
  const t = useTheme();
  const entries = useAppStore((s) => s.entries);
  const group = useAppStore((s) => s.group);
  const subgroup = useAppStore((s) => s.subgroup);
  const syncing = useAppStore((s) => s.syncing);
  const resolve = useWeekResolver();
  const notes = useLessonNotes();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const today = todayIso(now);
  const tomorrow = addDays(today, 1);
  // выбор помнится только до конца суток: утром «вчерашнее завтра» не должно остаться на экране
  const [choice, setChoice] = useState<{ day: string; view: DayView }>({ day: today, view: 'today' });
  const view = choice.day === today ? choice.view : 'today';
  const show = (next: DayView): void => setChoice({ day: today, view: next });
  const date = view === 'today' ? today : tomorrow;

  const week = resolve(date);
  const { term, range } = useScheduleDates(entries);
  const covered = range === undefined || inRange(date, range);
  const inTerm = term === undefined || inRange(date, term);
  // тип недели имеет смысл только в семестре и там, где расписание повторяется по неделям
  const weekly = inTerm && !datedOnly(entries);
  const lessons = useMemo(() => (covered ? lessonsOn(entries, date, week.type, subgroup, term) : []), [covered, entries, date, week.type, subgroup, term]);
  const phases = view === 'today' ? phasesAt(lessons, minutesOfDay(now)) : [];
  const dayNotes = notes.forDay(date);
  const nextDay = useMemo(
    () => (view === 'today' && covered && lessons.length === 0 ? nextLessonDay(entries, today, (d) => resolve(d).type, subgroup, undefined, term) : null),
    [view, covered, lessons.length, entries, today, resolve, subgroup, term],
  );

  // подсказка о завтрашнем дне: сегодняшние пары кончились или их не было, и про завтра есть данные
  let hint: string | null = null;
  if (view === 'today' && phases.every((p) => p === 'PAST') && (range === undefined || inRange(tomorrow, range))) {
    const next = lessonsOn(entries, tomorrow, resolve(tomorrow).type, subgroup, term);
    hint = next.length === 0 ? 'Завтра выходной 🎉' : `${lessons.length > 0 ? 'Пары на сегодня закончились. ' : ''}Завтра ${daySummary(next)}`;
    if (notes.forDay(tomorrow).marked(next.map((l) => l.entry.id))) hint += ' · есть заметка';
  }

  return (
    <Screen margin>
    <ScrollView contentContainerStyle={styles.content}>
      <Segmented
        stretch
        options={[
          { label: 'Сегодня', value: 'today' as DayView },
          { label: 'Завтра', value: 'tomorrow' as DayView },
        ]}
        value={view}
        onChange={show}
      />
      <Backing style={styles.header}>
        <Body muted>
          {longDate(date)} · {group?.name}
          {subgroup !== null ? ` · ${subgroup} подгруппа` : ''}
        </Body>
        {weekly && <Body muted>Неделя: {weekTypeLabel(week.type)}</Body>}
      </Backing>

      {weekly && week.type === null && <WeekTypePrompt />}
      {syncing && <Banner tone="info">Проверяю обновления расписания…</Banner>}
      {dayNotes.changed.map((note) => (
        <ChangedNote key={note.id} note={note} otherWeek={dayNotes.otherWeek(note)} onPress={() => dayNotes.editChanged(note)} />
      ))}

      {!covered ? (
        <Card style={styles.noData}>
          <Body>Нет данных на этот период</Body>
          {range !== undefined && (
            <Body muted>{date > range.end ? `Семестр закончился ${dayMonth(range.end)}. Новое расписание появится после обновления.` : `Расписание начинается ${dayMonth(range.start)}.`}</Body>
          )}
        </Card>
      ) : lessons.length > 0 ? (
        lessons.map((lesson, i) => <LessonCard key={lesson.entry.id} lesson={lesson} phase={phases[i]} showSubgroup={subgroup === null} note={dayNotes.note(lesson.entry)} />)
      ) : view === 'tomorrow' ? (
        <Card style={styles.dayOff}>
          <Text style={[styles.dayOffText, { color: t.text }]}>Выходной 🎉</Text>
        </Card>
      ) : (
        <Card>
          <Body>{weekdayOf(today) === 7 ? 'Сегодня воскресенье, занятий нет.' : 'Сегодня занятий нет.'}</Body>
          {nextDay !== null && nextDay !== today && <Text style={{ color: t.muted, marginTop: 6, fontSize: 14 }}>Ближайшие занятия: {longDate(nextDay)}.</Text>}
        </Card>
      )}

      {hint !== null && (
        <Pressable accessibilityRole="button" onPress={() => show('tomorrow')}>
          {({ pressed }) => (
            <View style={[styles.hint, { borderRadius: t.radius.card, backgroundColor: t.accent, opacity: pressed ? 0.8 : 1 }]}>
              <Text style={[styles.hintText, { color: t.text }]}>{hint}</Text>
              <Text style={[styles.hintArrow, { color: t.primary }]}>›</Text>
            </View>
          )}
        </Pressable>
      )}
    </ScrollView>
    {notes.editor}
    </Screen>
  );
}

type DayView = 'today' | 'tomorrow';

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  header: { gap: 2, marginBottom: 4 },
  noData: { gap: 6 },
  dayOff: { alignItems: 'center', paddingVertical: 28 },
  dayOffText: { fontSize: 20, fontWeight: '700' },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 48 },
  hintText: { flex: 1, fontSize: 15, lineHeight: 21 },
  hintArrow: { fontSize: 20, fontWeight: '700' },
});
