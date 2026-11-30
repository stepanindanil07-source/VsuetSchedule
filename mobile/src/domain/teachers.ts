import type { EntryRow } from '../storage/datasetRepo';

/**
 * Преподаватели собираются из занятий групп: своего расписания преподавателей университет не публикует. Поэтому список и недели могут
 * быть неточными, и экран об этом говорит.
 */

export type GroupEntry = EntryRow & { groupName: string };

export interface Teacher {
  /** Фамилия и инициалы в сравнимом виде: одинаков для разных записей одного имени. */
  key: string;
  /** «Иванов И.И.» */
  name: string;
}

export interface TeacherLesson {
  /** Занятие без подгруппы; в поле teacher только остальные преподаватели этого занятия. */
  entry: EntryRow;
  /** Группы на этом занятии, у части групп с номером подгруппы. */
  groups: string[];
}

const plain = (text: string): string => text.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();

/** Одно имя из поля «преподаватель»: фамилия и инициалы отдельно, чтобы узнавать неполные записи. */
interface Written extends Teacher {
  surname: string;
  initials: string;
}

/** Разбирает одно имя: точки, пробелы и «_» не важны; одиночные буквы (и слитные «ИИ») в конце это инициалы. */
function parseName(raw: string): Written | null {
  const words = raw.split(/[\s._]+/).filter((w) => /[а-яёa-z]/i.test(w));
  const initials: string[] = [];
  while (words.length > 1) {
    const last = words[words.length - 1];
    if (last.length > 2 || (last.length === 2 && last !== last.toUpperCase())) break;
    initials.unshift(...words.pop()!.toUpperCase().split(''));
  }
  const surname = words.join(' ');
  if (surname.length < 2) return null;
  return {
    key: `${plain(surname)}|${plain(initials.join(''))}`,
    name: initials.length > 0 ? `${surname} ${initials.map((i) => `${i}.`).join('')}` : surname,
    surname: plain(surname),
    initials: plain(initials.join('')),
  };
}

const namesIn = (field: string | null): Written[] => (field ?? '').split(/[,;/]+/).map(parseName).filter((t): t is Written => t !== null);

/** `longer` дописывает инициалы `shorter`: «ВГ» дописывает «В» и пустые, но не «А». */
const extendsInitials = (longer: Written, shorter: Written): boolean => longer.initials.length > shorter.initials.length && longer.initials.startsWith(shorter.initials);

/**
 * Кто назван в поле «преподаватель» с учётом всех занятий. Неполная запись («Абрамова Е.» или одна фамилия) это тот же человек, что и
 * более полное имя с той же фамилией, если такое подходит ровно одно. Если подходящих несколько (В.Г. и В.В.), запись остаётся
 * отдельной: угадывать нельзя. Разбор занятий запоминается для переданного списка.
 */
function peopleOf(entries: readonly GroupEntry[]): Map<string | null, Teacher[]> {
  const known = people.get(entries);
  if (known !== undefined) return known;
  const fields = new Map([...new Set(entries.map((e) => e.teacher))].map((field) => [field, namesIn(field)]));
  const surnames = new Map<string, Map<string, Written>>();
  for (const n of [...fields.values()].flat()) {
    const namesakes = surnames.get(n.surname) ?? new Map<string, Written>();
    if (!namesakes.has(n.key)) namesakes.set(n.key, n);
    surnames.set(n.surname, namesakes);
  }
  const person = (n: Written): Teacher => {
    const namesakes = [...surnames.get(n.surname)!.values()];
    const longer = namesakes.filter((other) => extendsInitials(other, n));
    const fullest = longer.filter((candidate) => !longer.some((other) => extendsInitials(other, candidate)));
    const { key, name } = fullest.length === 1 ? fullest[0] : namesakes.find((other) => other.key === n.key)!;
    return { key, name };
  };
  const result = new Map([...fields].map(([field, names]) => [field, names.map(person)]));
  people.set(entries, result);
  return result;
}

const people = new WeakMap<readonly GroupEntry[], Map<string | null, Teacher[]>>();

const byName = (a: string, b: string): number => a.localeCompare(b, 'ru');

/** Все преподаватели из занятий, по алфавиту. */
export function teacherList(entries: readonly GroupEntry[]): Teacher[] {
  const found = new Map([...peopleOf(entries).values()].flat().map((t) => [t.key, t]));
  return [...found.values()].sort((a, b) => byName(a.name, b.name));
}

/** Поиск по фамилии: сначала те, чья фамилия начинается с запроса, затем те, где он внутри; пустой запрос даёт всех. */
export function searchTeachers(list: readonly Teacher[], query: string): Teacher[] {
  const wanted = plain(query);
  const starts = list.filter((t) => plain(t.name).startsWith(wanted));
  return [...starts, ...list.filter((t) => !starts.includes(t) && plain(t.name).includes(wanted))];
}

/**
 * Занятия преподавателя. Общее занятие нескольких групп это одна строка: совпадают день или дата, время, тип недели, предмет и
 * аудитория.
 */
export function teacherLessons(entries: readonly GroupEntry[], key: string): TeacherLesson[] {
  const merged = new Map<string, { entry: GroupEntry; groups: Set<string>; others: Map<string, string> }>();
  const people = peopleOf(entries);
  for (const e of entries) {
    const names = people.get(e.teacher)!;
    if (!names.some((t) => t.key === key)) continue;
    const id = [e.dayOfWeek, e.specificDate, e.startTime, e.endTime, e.weekType, plain(e.subject), plain(e.classroom ?? '').replace(/ /g, '')].join('|');
    const row = merged.get(id) ?? { entry: e, groups: new Set<string>(), others: new Map<string, string>() };
    merged.set(id, row);
    row.groups.add(e.subgroupNumber === null ? e.groupName : `${e.groupName} (${e.subgroupNumber} подгр.)`);
    for (const t of names) if (t.key !== key) row.others.set(t.key, t.name);
    if (row.entry.lessonType === 'OTHER' && e.lessonType !== 'OTHER') row.entry = e;
  }
  return [...merged].map(([id, { entry, groups, others }]) => ({
    entry: { ...entry, id, subgroupNumber: null, teacher: others.size > 0 ? [...others.values()].join(', ') : null },
    groups: [...groups].sort(byName),
  }));
}
