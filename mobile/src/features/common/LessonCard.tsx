import { StyleSheet, View } from 'react-native';
import type { DayLesson, LessonPhase } from '../../domain/schedule';
import { lessonTypeLabel, readableSubject } from '../../domain/schedule';
import { findRooms, mainBuildingRefs } from '../../plan/rooms';
import { ACTIVE_PLAN } from '../../plan/activePlan';
import { Card, SmallButton } from './components';
import { usePlanOpener } from './PlanContext';
import { Text } from './text';
import { NotePencil, NoteStrip } from '../notes/NotePencil';
import { useTheme, type LessonKind } from './theme';
import { useTextScale, useTextWidth } from './useTextWidth';

/**
 * Карточка занятия: полоса цвета типа, время, предмет, строка «тип · неделя · подгруппа», аудитория с преподавателем и неоднозначности.
 * С `note` в углу появляется карандаш, а под парой текст заметки (пустой текст: заметки нет).
 */
export function LessonCard({ lesson, phase, showSubgroup, groups, note }: { lesson: DayLesson; phase?: LessonPhase; showSubgroup: boolean; groups?: string[]; note?: { text: string; onPress(): void } }) {
  const t = useTheme();
  const planOpener = usePlanOpener();
  // обычно колонка с запасом, при крупных буквах ровно под время: место нужнее названию предмета
  const timeWidth = Math.max(52, useTextWidth(44));
  // крупными буквами аудитория с фамилией не помещается рядом с кнопкой: кнопка уходит под них
  const stacked = useTextScale() >= 1.3;
  const e = lesson.entry;
  const subject = readableSubject(e.groupId, e.subject);
  // аудитория, которую можно показать на плане: первая из тех, что в главном корпусе и есть на плане
  const unitId = e.groupId.split('/')[0];
  const refs = planOpener === null ? [] : mainBuildingRefs(unitId, e.classroom);
  const planRef = refs.find((ref) => findRooms(ACTIVE_PLAN, ref).length > 0) ?? null;
  // номер аудитории есть, а на плане такой нет: об этом сказано, чтобы отсутствие кнопки не выглядело поломкой
  const unknown = refs.length > 0 && planRef === null;
  const kind = t.kinds[e.lessonType as LessonKind] ?? t.kinds.OTHER;
  const typeText = lessonTypeLabel(e.lessonType) || (e.rawLessonType ?? '');
  const details: string[] = [];
  if (e.weekType === 'NUMERATOR' && e.specificDate === null) details.push('только по числителю');
  if (e.weekType === 'DENOMINATOR' && e.specificDate === null) details.push('только по знаменателю');
  // неразрывный пробел: «1 подгруппа» не должна делиться между строками
  if (showSubgroup && e.subgroupNumber !== null) details.push(`${e.subgroupNumber}\u00a0подгруппа`);
  const place = [e.classroom || 'аудитория не указана', e.teacher].filter((x): x is string => !!x).join(' · ');
  const highlighted = phase === 'NOW' || phase === 'NEXT';
  return (
    <Card testID="lesson-card" style={[styles.card, phase === 'PAST' && (t.dark ? styles.pastDark : styles.past), highlighted && { borderColor: t.primary, borderWidth: 2, borderStyle: 'solid' }]}>
      <View testID="type-bar" style={[styles.bar, { backgroundColor: kind.bar }]} />
      <View style={styles.row}>
        <View testID="time-column" style={{ minWidth: timeWidth }}>
          <Text numberOfLines={1} style={[styles.start, { color: t.text }]}>{e.startTime}</Text>
          <Text numberOfLines={1} style={[styles.end, { color: t.secondary }]}>{e.endTime}</Text>
        </View>
        <View style={styles.main}>
          {phase === 'NOW' && <Text style={[styles.badge, { color: t.primary }]}>Сейчас идёт</Text>}
          {phase === 'NEXT' && <Text style={[styles.badge, { color: t.primary }]}>Следующее</Text>}
          {/* отступ под карандаш у обёртки: на самом тексте Android при крупном шрифте отводил лишнюю пустую строку */}
          <View testID="lesson-subject" style={note !== undefined && styles.besidePencil}>
            <Text style={[styles.subject, { color: t.text }]}>{subject}</Text>
          </View>
          {(typeText !== '' || details.length > 0) && (
            <Text testID="lesson-meta" style={[styles.meta, { color: t.muted }]}>
              {typeText !== '' && <Text style={[styles.kind, { color: kind.ink }]}>{typeText}</Text>}
              {typeText !== '' && details.length > 0 ? ' · ' : ''}
              {details.join(' · ')}
            </Text>
          )}
          <View testID="place-row" style={[styles.placeRow, stacked && styles.placeColumn]}>
            <Text style={[!stacked && styles.placeBeside, styles.place, { color: e.classroom ? t.text : t.muted }]}>{place}</Text>
            {planRef !== null && planOpener !== null && (
              <SmallButton testID="show-on-map" label="На карте" accessibilityLabel="Показать на карте" onPress={() => planOpener.openPlan(planRef, subject)} style={!stacked && styles.mapButton} />
            )}
          </View>
          {unknown && <Text style={[styles.meta, { color: t.muted }]}>Расположение неизвестно</Text>}
          {groups !== undefined && <Text style={[styles.meta, { color: t.muted }]}>{`Группы: ${groups.join(', ')}`}</Text>}
          {lesson.weekUncertain && <Text style={{ color: t.warningText, fontSize: 12, marginTop: 4 }}>Тип недели неизвестен: занятие бывает не каждую неделю</Text>}
        </View>
      </View>
      {note !== undefined && note.text !== '' && <NoteStrip text={note.text} />}
      {note !== undefined && <NotePencil filled={note.text !== ''} onPress={note.onPress} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden', paddingLeft: 17 },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  row: { flexDirection: 'row', gap: 14 },
  start: { fontSize: 17, fontWeight: '700' },
  end: { fontSize: 14, fontWeight: '500' },
  meta: { fontSize: 13 },
  kind: { fontWeight: '700' },
  main: { flex: 1, gap: 2 },
  subject: { fontSize: 16, fontWeight: '600' },
  // название не заезжает под карандаш
  besidePencil: { paddingRight: 36 },
  badge: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  past: { opacity: 0.55 },
  // в тёмных темах сильно приглушённый текст читается с трудом
  pastDark: { opacity: 0.75 },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  placeColumn: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  placeBeside: { flex: 1 },
  place: { fontSize: 14 },
  // кнопка стоит в строке с аудиторией: зона нажатия 44 точки выступает за строку на отрицательных полях
  mapButton: { marginVertical: -5 },
});
