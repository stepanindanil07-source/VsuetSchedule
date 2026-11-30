import type { EntryRow } from '../storage/datasetRepo';
import { addDays, parseMinutes, weekdayOf } from './dates';
import { lessonsOn, type DateRange, type DayLesson } from './schedule';
import type { PairedWeek } from './weeks';

/**
 * Заметки к парам. Пара запоминается по тому, что видит студент: группа, дата, предмет, вид, время начала, подгруппа и преподаватель.
 * Внутренний номер занятия не годится: при обновлении расписания номера достаются другим парам.
 */
export interface NoteTarget {
  groupId: string;
  date: string;
  subject: string;
  lessonType: string;
  rawLessonType: string | null;
  startTime: string;
  subgroup: number | null;
  /** Только подсказка: различает пары, совпадающие во всём остальном. */
  teacher: string | null;
}

export interface LessonNote extends NoteTarget {
  id: string;
  text: string;
}

export const targetOf = (entry: EntryRow, date: string): NoteTarget => ({
  groupId: entry.groupId,
  date,
  subject: entry.subject,
  lessonType: entry.lessonType,
  rawLessonType: entry.rawLessonType,
  startTime: entry.startTime,
  subgroup: entry.subgroupNumber,
  teacher: entry.teacher,
});

const isText = (value: unknown): value is string => typeof value === 'string';
const isTextOrNull = (value: unknown): boolean => value === null || isText(value);

function isNote(value: unknown): value is LessonNote {
  if (typeof value !== 'object' || value === null) return false;
  const n = value as Record<string, unknown>;
  return (
    [n.id, n.text, n.groupId, n.subject, n.lessonType, n.startTime].every(isText) &&
    isText(n.date) && /^\d{4}-\d{2}-\d{2}$/.test(n.date) &&
    isTextOrNull(n.rawLessonType) && isTextOrNull(n.teacher) &&
    (n.subgroup === null || typeof n.subgroup === 'number')
  );
}

/** Сохранённый список заметок. Испорченная запись пропускается, остальные не теряются. */
export function parseNotes(raw: string | null): LessonNote[] {
  if (raw === null) return [];
  try {
    const saved: unknown = JSON.parse(raw);
    return Array.isArray(saved) ? saved.filter(isNote) : [];
  } catch {
    return [];
  }
}

/** Тот же вид занятия; у нераспознанного типа (OTHER) виды различаются по исходному обозначению. */
const sameKind = (a: NoteTarget, e: EntryRow): boolean => a.lessonType === e.lessonType && (e.lessonType !== 'OTHER' || a.rawLessonType === e.rawLessonType);

const sameLesson = (n: NoteTarget, e: EntryRow): boolean => e.subject === n.subject && sameKind(n, e) && e.startTime === n.startTime && e.subgroupNumber === n.subgroup;

/**
 * Заметки группы на дату: `byEntry` по парам этого дня, `changed` те, чьей пары в этот день больше нет. `dayLessons` берутся без отбора
 * по подгруппе: пара другой подгруппы скрыта на экране, но не исчезла из расписания.
 */
export function notesForDay(notes: readonly LessonNote[], groupId: string, date: string, dayLessons: readonly DayLesson[]) {
  const byEntry = new Map<string, LessonNote[]>();
  const changed: LessonNote[] = [];
  const waiting: Array<{ note: LessonNote; candidates: EntryRow[] }> = [];
  const attach = (entry: EntryRow, note: LessonNote): void => void byEntry.set(entry.id, [...(byEntry.get(entry.id) ?? []), note]);

  // сначала заметки, нашедшие пару своего преподавателя: остальным достаются свободные
  for (const note of notes) {
    if (note.groupId !== groupId || note.date !== date) continue;
    const candidates = dayLessons.map((l) => l.entry).filter((e) => sameLesson(note, e));
    const own = candidates.find((e) => e.teacher === note.teacher);
    if (own !== undefined) attach(own, note);
    else if (candidates.length > 0) waiting.push({ note, candidates });
    else changed.push(note);
  }
  for (const { note, candidates } of waiting) attach(candidates.find((e) => !byEntry.has(e.id)) ?? candidates[0], note);
  return { byEntry, changed };
}

/** Пара заметки в расписании осталась, но бывает не каждую неделю: на этой её нет, а само расписание не менялось. */
export function onOtherWeek(note: NoteTarget, entries: readonly EntryRow[]): boolean {
  const weekday = weekdayOf(note.date);
  return entries.some((e) => e.specificDate === null && e.dayOfWeek === weekday && e.weekType !== 'EVERY_WEEK' && sameLesson(note, e));
}

export const joinedText = (notes: readonly LessonNote[]): string => notes.map((n) => n.text).join('\n');

/** Началась ли пара к моменту «сегодня, `minutes` минут от начала суток». */
export const hasStarted = (target: { date: string; startTime: string }, today: string, minutes: number): boolean =>
  target.date < today || (target.date === today && !(parseMinutes(target.startTime) > minutes));

/**
 * Ближайшая ещё не начавшаяся пара того же предмета и вида в один из дней после дня исходной пары, не дальше `lastDay`. Тот же день не
 * годится: вторая половина сдвоенной пары это не «следующий раз».
 */
export function nextSameLesson(
  entries: readonly EntryRow[],
  from: NoteTarget,
  context: { today: string; minutes: number; lastDay: string; term?: DateRange; subgroup: number | null; weekTypeOn(iso: string): PairedWeek | null },
): { date: string; entry: EntryRow } | null {
  const after = addDays(from.date, 1);
  // подгруппа самой пары важнее выбранной в настройках
  const subgroup = from.subgroup ?? context.subgroup;
  for (let date = after > context.today ? after : context.today; date <= context.lastDay; date = addDays(date, 1)) {
    const fitting = lessonsOn(entries, date, context.weekTypeOn(date), subgroup, context.term)
      .map((l) => l.entry)
      .filter((e) => e.subject === from.subject && sameKind(from, e) && !hasStarted({ date, startTime: e.startTime }, context.today, context.minutes));
    if (fitting.length === 0) continue;
    // пары идут по порядку времени; из самых ранних берётся пара того же преподавателя
    const earliest = fitting.filter((e) => e.startTime === fitting[0].startTime);
    return { date, entry: earliest.find((e) => e.teacher === from.teacher) ?? earliest[0] };
  }
  return null;
}
