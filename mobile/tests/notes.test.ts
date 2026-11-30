import { joinedText, hasStarted, nextSameLesson, notesForDay, parseNotes, targetOf, type LessonNote } from '../src/domain/notes';
import { lessonsOn } from '../src/domain/schedule';
import { createAppStore, type Services } from '../src/state/store';
import type { EntryRow } from '../src/storage/datasetRepo';
import { createEnv, type Env } from './support/env';

const GROUP = 'uits/У-251';
const MONDAY = '2026-11-23';

let counter = 0;
const entry = (over: Partial<EntryRow> = {}): EntryRow => ({
  id: `e${++counter}`, groupId: GROUP, subject: 'Иностранный язык', lessonType: 'PRACTICE', rawLessonType: 'пр.', teacher: 'Петрова А.А.', classroom: '214',
  dayOfWeek: 1, specificDate: null, startTime: '09:45', endTime: '11:20', weekType: 'EVERY_WEEK', subgroupNumber: null, sourceId: 'uits', originalText: null,
  ...over,
});
const note = (of: EntryRow, date: string, over: Partial<LessonNote> = {}): LessonNote => ({ ...targetOf(of, date), id: `n${++counter}`, text: 'Тест', ...over });
const day = (entries: EntryRow[], date: string) => lessonsOn(entries, date, 'NUMERATOR', null);

describe('сохранённые заметки', () => {
  it('пусто или мусор: заметок нет', () => {
    for (const raw of [null, '', 'заметки', '42', 'null', '{}']) expect(parseNotes(raw)).toEqual([]);
  });

  it('испорченная запись пропускается, остальные остаются', () => {
    const good = note(entry(), MONDAY);
    expect(parseNotes(JSON.stringify([good, null, 7, { ...good, text: 42 }, { ...good, date: 'вчера' }]))).toEqual([good]);
  });
});

describe('заметка на своей паре', () => {
  const english = entry();

  it('предмет, вид, дата, время и подгруппа совпали: заметка на паре', () => {
    const n = note(english, MONDAY);
    const found = notesForDay([n], GROUP, MONDAY, day([english], MONDAY));
    expect(found.byEntry.get(english.id)).toEqual([n]);
    expect(found.changed).toEqual([]);
  });

  it('после обновления у пары новый внутренний номер: заметка всё равно на ней', () => {
    const renumbered = { ...english, id: 'uits/У-251#99' };
    expect(notesForDay([note(english, MONDAY)], GROUP, MONDAY, day([renumbered], MONDAY)).byEntry.has(renumbered.id)).toBe(true);
  });

  it.each([
    ['другой предмет', { subject: 'Философия' }],
    ['другой вид', { lessonType: 'LECTURE' }],
    ['другое время', { startTime: '11:50', endTime: '13:25' }],
    ['другая подгруппа', { subgroupNumber: 2 }],
  ])('%s: пара считается изменившейся, заметка не пропадает', (_name, over) => {
    const n = note(english, MONDAY);
    const found = notesForDay([n], GROUP, MONDAY, day([entry(over)], MONDAY));
    expect(found.byEntry.size).toBe(0);
    expect(found.changed).toEqual([n]);
  });

  it('у пар без распознанного типа вид различается по исходному обозначению', () => {
    const seminar = entry({ lessonType: 'OTHER', rawLessonType: 'сем.' });
    const n = note(seminar, MONDAY);
    expect(notesForDay([n], GROUP, MONDAY, day([entry({ lessonType: 'OTHER', rawLessonType: 'конс.' })], MONDAY)).changed).toEqual([n]);
    expect(notesForDay([n], GROUP, MONDAY, day([seminar], MONDAY)).changed).toEqual([]);
  });

  it('две пары в одно время: каждая заметка у своего преподавателя; преподаватель сменился: заметка всё равно на паре', () => {
    const first = entry({ teacher: 'Петрова А.А.' });
    const second = entry({ teacher: 'Сидоров Б.Б.' });
    const mine = note(second, MONDAY);
    const found = notesForDay([mine], GROUP, MONDAY, day([first, second], MONDAY));
    expect(found.byEntry.get(second.id)).toEqual([mine]);
    expect(found.byEntry.has(first.id)).toBe(false);
    const replaced = entry({ teacher: 'Новый В.В.' });
    expect(notesForDay([mine], GROUP, MONDAY, day([replaced], MONDAY)).byEntry.get(replaced.id)).toEqual([mine]);
  });

  it('две заметки сошлись на одной паре: видны обе', () => {
    const a = note(english, MONDAY, { teacher: 'Петрова А.А.', text: 'Первая' });
    const b = note(english, MONDAY, { teacher: 'Ушедший Г.Г.', text: 'Вторая' });
    const found = notesForDay([a, b], GROUP, MONDAY, day([english], MONDAY));
    expect(joinedText(found.byEntry.get(english.id)!)).toBe('Первая\nВторая');
    expect(found.changed).toEqual([]);
  });

  it('заметки другой группы и другого дня не учитываются', () => {
    const notes = [note(english, MONDAY, { groupId: 'uits/У-252' }), note(english, '2026-11-30')];
    const found = notesForDay(notes, GROUP, MONDAY, day([english], MONDAY));
    expect(found.byEntry.size).toBe(0);
    expect(found.changed).toEqual([]);
  });
});

describe('«Следующая» пара', () => {
  const monday = entry({ startTime: '09:45' });
  const mondayAgain = entry({ startTime: '11:30', endTime: '13:05' });
  const thursdayLecture = entry({ dayOfWeek: 4, lessonType: 'LECTURE', startTime: '08:00', endTime: '09:35' });
  const thursday = entry({ dayOfWeek: 4, startTime: '11:50', endTime: '13:25' });
  const week = [monday, mondayAgain, thursdayLecture, thursday];
  const context = { today: MONDAY, minutes: 10 * 60, lastDay: '2026-12-31', subgroup: null as number | null, weekTypeOn: () => 'NUMERATOR' as const };
  const next = (entries: EntryRow[], from: EntryRow, date: string, over: Partial<typeof context> = {}) => nextSameLesson(entries, targetOf(from, date), { ...context, ...over });

  it('в один из следующих дней, тот же вид: вторая половина сдвоенной и лекция не годятся', () => {
    expect(next(week, monday, MONDAY)).toEqual({ date: '2026-11-26', entry: thursday });
  });

  it('с давно прошедшей пары не уезжает в прошлое: ещё не начавшаяся пара сегодня годится, начавшаяся нет', () => {
    expect(next(week, monday, '2026-11-09')).toEqual({ date: MONDAY, entry: mondayAgain });
    expect(next(week, monday, '2026-11-09', { minutes: 12 * 60 })).toEqual({ date: '2026-11-26', entry: thursday });
  });

  it('числитель и знаменатель: пропускается неделя, на которой пары нет', () => {
    const numeratorOnly = entry({ dayOfWeek: 4, weekType: 'NUMERATOR' });
    const typeOn = (iso: string) => (iso < '2026-11-30' ? ('DENOMINATOR' as const) : ('NUMERATOR' as const));
    expect(nextSameLesson([numeratorOnly], targetOf(monday, MONDAY), { ...context, weekTypeOn: typeOn })?.date).toBe('2026-12-03');
  });

  it('подгруппа пары, а без неё выбранная в настройках', () => {
    const second = entry({ dayOfWeek: 2, subgroupNumber: 2 });
    const first = entry({ dayOfWeek: 3, subgroupNumber: 1 });
    expect(next([second, first], entry({ subgroupNumber: 1 }), MONDAY)?.entry).toBe(first);
    expect(next([second, first], entry(), MONDAY, { subgroup: 1 })?.entry).toBe(first);
    expect(next([second, first], entry(), MONDAY)?.entry).toBe(second);
  });

  it('из подходящих пар в одно время берётся пара того же преподавателя', () => {
    const other = entry({ dayOfWeek: 4, teacher: 'Авдеев А.А.' });
    const same = entry({ dayOfWeek: 4, teacher: 'Петрова А.А.' });
    expect(next([other, same], monday, MONDAY)?.entry).toBe(same);
  });

  it('разовые занятия заочников берутся по дате', () => {
    const later = entry({ specificDate: '2026-12-12', dayOfWeek: 6 });
    expect(next([later], entry({ specificDate: MONDAY }), MONDAY)).toEqual({ date: '2026-12-12', entry: later });
  });

  it('дальше расписания и вне семестра пары нет', () => {
    expect(next(week, monday, MONDAY, { lastDay: '2026-11-25' })).toBeNull();
    expect(nextSameLesson(week, targetOf(monday, MONDAY), { ...context, term: { start: '2026-09-01', end: '2026-11-25' } })).toBeNull();
  });

  it('началась ли пара', () => {
    const at = (date: string, startTime: string) => hasStarted({ date, startTime }, MONDAY, 10 * 60);
    expect([at('2026-11-22', '23:00'), at(MONDAY, '9:45'), at(MONDAY, '10:00'), at(MONDAY, '10:01'), at('2026-11-24', '08:00')]).toEqual([true, true, true, false, false]);
  });
});

describe('заметки в приложении', () => {
  let env: Env;
  afterEach(async () => {
    await env?.dispose();
  });

  async function store() {
    const services: Services = { app: env.app, datasets: env.datasets, sync: env.service, now: () => new Date(2026, 10, 23) };
    const created = createAppStore(services);
    await created.getState().boot();
    return created;
  }
  const target = targetOf(entry(), MONDAY);

  it('сохраняются, переживают перезапуск, заменяются и удаляются', async () => {
    env = await createEnv();
    const first = await store();
    const revision = first.getState().revision;
    await first.getState().saveNote({ ...target, text: 'Тест по темам' }, []);
    // расписание не менялось: экраны, следящие за данными, не должны перечитывать его заново
    expect(first.getState().revision).toBe(revision);
    await first.getState().saveNote({ ...target, date: '2026-11-30', text: 'Словарь' }, []);
    const [a, b] = (await store()).getState().notes;
    expect([a.text, b.text]).toEqual(['Тест по темам', 'Словарь']);
    expect(a.id).not.toBe(b.id);

    await first.getState().saveNote({ ...target, date: '2026-11-30', text: 'Словарь и тест' }, [a.id, b.id]);
    const [only, ...rest] = first.getState().notes;
    expect([only.text, only.date, rest.length]).toEqual(['Словарь и тест', '2026-11-30', 0]);

    await first.getState().removeNotes([only.id]);
    expect((await store()).getState().notes).toEqual([]);
  });

  it('запись не удалась: ошибка наружу, заметки прежние', async () => {
    env = await createEnv();
    const app = await store();
    await app.getState().saveNote({ ...target, text: 'Прежняя' }, []);
    const before = app.getState().notes;
    const broken = jest.spyOn(env.app, 'setSetting').mockRejectedValue(new Error('нет места'));
    await expect(app.getState().saveNote({ ...target, text: 'Новая' }, [before[0].id])).rejects.toThrow('нет места');
    await expect(app.getState().removeNotes([before[0].id])).rejects.toThrow('нет места');
    expect(app.getState().notes).toBe(before);
    broken.mockRestore();
  });
});
