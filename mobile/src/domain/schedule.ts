import type { EntryRow } from '../storage/datasetRepo';
import { addDays, mondayOf, parseMinutes, weekdayOf } from './dates';
import type { PairedWeek } from './weeks';

export interface DayLesson {
  entry: EntryRow;
  /**
   * Тип недели неизвестен, а занятие бывает только в числитель или только в знаменатель: показываем его с пометкой, а не
   * прячем (потерять занятие хуже, чем показать лишнее).
   */
  weekUncertain: boolean;
}

/** Отрезок дат «YYYY-MM-DD», обе границы включительно. */
export interface DateRange {
  start: string;
  end: string;
}

export const inRange = (isoDate: string, range: DateRange): boolean => isoDate >= range.start && isoDate <= range.end;

/** Даты, на которые у группы есть расписание: семестр, а если занятия с датой идут дольше (заочная форма), то до последнего из них. */
export function scheduleRange(term: DateRange, entries: readonly EntryRow[]): DateRange {
  return { start: term.start, end: entries.reduce((end, e) => (e.specificDate !== null && e.specificDate > end ? e.specificDate : end), term.end) };
}

/**
 * Занятия группы на дату.
 * - Разовые занятия (заочная форма) берутся по дате, повторяющиеся по дню недели.
 * - Тип недели `weekType` null означает «неизвестно»: занятия «только числитель» и «только знаменатель» остаются с пометкой.
 * - Подгруппа `subgroup` null означает «показывать все»; занятие с номером подгруппы тогда подписывается в интерфейсе.
 */
export function lessonsOn(entries: readonly EntryRow[], isoDate: string, weekType: PairedWeek | null, subgroup: number | null, term?: DateRange): DayLesson[] {
  const weekday = weekdayOf(isoDate);
  // повторяющиеся занятия идут только в семестре: вне его дней недели у расписания нет
  const termDay = term === undefined || inRange(isoDate, term);
  const result: DayLesson[] = [];
  for (const entry of entries) {
    if (entry.specificDate !== null ? entry.specificDate !== isoDate : !termDay || entry.dayOfWeek !== weekday) continue;
    if (subgroup !== null && entry.subgroupNumber !== null && entry.subgroupNumber !== subgroup) continue;
    let weekUncertain = false;
    // у разовых занятий типа недели нет по смыслу; для повторяющихся он обязателен
    if (entry.specificDate === null && entry.weekType !== 'EVERY_WEEK') {
      if (weekType === null) weekUncertain = true;
      else if (entry.weekType !== weekType) continue;
    }
    result.push({ entry, weekUncertain });
  }
  return result.sort(
    (a, b) =>
      (parseMinutes(a.entry.startTime) || 0) - (parseMinutes(b.entry.startTime) || 0) ||
      (parseMinutes(a.entry.endTime) || 0) - (parseMinutes(b.entry.endTime) || 0) ||
      // в одно время подгруппы идут по порядку: общее, первая, вторая
      (a.entry.subgroupNumber ?? 0) - (b.entry.subgroupNumber ?? 0) ||
      a.entry.subject.localeCompare(b.entry.subject),
  );
}

export type LessonPhase = 'PAST' | 'NOW' | 'NEXT' | 'LATER';

/** Состояние занятий сегодня относительно текущего времени: прошло, идёт сейчас, ближайшее, позже. */
export function phasesAt(lessons: readonly DayLesson[], minutesNow: number): LessonPhase[] {
  let nextAssigned = false;
  return lessons.map((l) => {
    const start = parseMinutes(l.entry.startTime);
    const end = parseMinutes(l.entry.endTime);
    if (Number.isNaN(start) || Number.isNaN(end)) return 'LATER';
    if (minutesNow >= end) return 'PAST';
    if (minutesNow >= start) return 'NOW';
    if (!nextAssigned) {
      nextAssigned = true;
      return 'NEXT';
    }
    return 'LATER';
  });
}

/** Ближайший день с занятиями начиная с даты (включительно), не дальше `horizonDays`; null, если занятий нет. */
export function nextLessonDay(
  entries: readonly EntryRow[],
  from: string,
  weekTypeOn: (iso: string) => PairedWeek | null,
  subgroup: number | null,
  horizonDays = 21,
  term?: DateRange,
): string | null {
  for (let i = 0; i <= horizonDays; i++) {
    const date = addDays(from, i);
    if (lessonsOn(entries, date, weekTypeOn(date), subgroup, term).length > 0) return date;
  }
  return null;
}

/** «3 пары, первая в 8:00»: пара это одно время начала, сколько бы подгрупп в нём ни занималось. Занятия идут по порядку времени. */
export function daySummary(lessons: readonly DayLesson[]): string {
  const count = new Set(lessons.map((l) => l.entry.startTime)).size;
  const tail = count % 100;
  const one = count % 10;
  const word = tail >= 11 && tail <= 14 ? 'пар' : one === 1 ? 'пара' : one >= 2 && one <= 4 ? 'пары' : 'пар';
  return `${count} ${word}, первая в ${(lessons[0]?.entry.startTime ?? '').replace(/^0/, '')}`;
}

/** Даты понедельник–воскресенье недели, в которую входит дата. */
export function weekDates(isoDate: string): string[] {
  const monday = mondayOf(isoDate);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** Номера подгрупп, которые встречаются в занятиях группы (1..N), для выбора подгруппы. */
export function subgroupNumbers(entries: readonly EntryRow[], declaredCount: number | null): number[] {
  const max = Math.max(declaredCount ?? 0, ...entries.map((e) => e.subgroupNumber ?? 0));
  return Array.from({ length: max }, (_, i) => i + 1);
}

const LESSON_TYPE_LABELS: Record<string, string> = {
  LECTURE: 'Лекция',
  PRACTICE: 'Практика',
  LAB: 'Лабораторная',
  EXAM: 'Экзамен',
  CREDIT: 'Зачёт',
  OTHER: '',
};

/** Название типа занятия для интерфейса; для неклассифицированного (OTHER) пусто, исходное обозначение показывается отдельно. */
export const lessonTypeLabel = (type: string): string => LESSON_TYPE_LABELS[type] ?? '';

/** Расписание только по датам (так у заочников): числитель и знаменатель на него не влияют. */
export const datedOnly = (entries: readonly EntryRow[]): boolean => entries.length > 0 && entries.every((e) => e.specificDate !== null);

/** Подразделение, чьи файлы набраны заглавными буквами. */
const SHOUTING_UNIT = 'fspo/';
/** Сокращения, которые так и пишутся. */
const ABBREVIATIONS = new Set(['МДК', 'ПМ', 'ИС', 'БЖД']);
/** Слова, у которых заглавная буква своя. */
const PROPER = new Set(['РОССИИ', 'РОДИНЫ']);
/** Код модуля в начале названия: после него начинается само название. */
const CODE = /^(?:(?:ПМ|МДК)[ .]*[\d.]+\s*)*/;

const capitalized = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();

/**
 * Название предмета для экрана: у колледжа слова, набранные заглавными, пишутся обычными буквами. В данных название остаётся как в файле
 * (по нему заметки находят свою пару), опечатки вуза не исправляются.
 */
export function readableSubject(groupId: string, subject: string): string {
  // заглавных слов нет: название набрано обычно, трогать нечего
  if (!groupId.startsWith(SHOUTING_UNIT) || !(subject.match(/[А-ЯЁ]{4,}/g) ?? []).some((w) => !ABBREVIATIONS.has(w))) return subject;
  const plain = subject.replace(/[А-ЯЁа-яё]+/g, (word, at: number) => {
    // слова, где уже есть строчные, набраны как надо
    if (word !== word.toUpperCase() || ABBREVIATIONS.has(word)) return word;
    const after = subject.slice(at + word.length);
    // инициалы: «С.В.», «ВА.»
    if (word.length <= 2 && /^\.|^,[А-ЯЁ]\./.test(after)) return word;
    // фамилия перед инициалами и имена собственные
    if (PROPER.has(word) || /^\s+[А-ЯЁ]\./.test(after)) return capitalized(word);
    return word.toLowerCase();
  });
  const code = plain.match(CODE)![0];
  const name = plain.slice(code.length);
  return code + name.charAt(0).toUpperCase() + name.slice(1);
}

