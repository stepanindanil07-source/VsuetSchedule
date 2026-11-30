import { SpoProfExcelParser } from '../src/parsers/spo/spoProfParser';
import { ZaoExcelParser } from '../src/parsers/zao/zaoParser';
import { contextFromPeriodStart } from '../src/parser/types';
import type { ParsedEntry } from '../src/model/types';
import { KNOWN_GAPS, SOURCES } from '../src/sources/registry';
import { fileBytes } from './support';

/**
 * Два файла, подключённые 2026-11-28: заочная магистратура (2 курс) и рабочие профессии СПО. Ожидаемые значения прочитаны прямо из
 * ячеек файлов, эталона Java для них нет.
 */
const context = contextFromPeriodStart('2026-09-01');

describe('заочная магистратура, 2 курс (zao-2_kurs_mag.xlsx) разбирается разборщиком заочной формы', () => {
  const parsed = new ZaoExcelParser().parse({ bytes: fileBytes('zao-2_kurs_mag.xlsx'), context });

  it('11 групп, 253 занятия, ни одного пропуска', () => {
    expect(parsed.groups.map((g) => g.code)).toEqual(['ЗБТ-25м', 'ЗВС-25м', 'ЗРСб-25м', 'ЗРСж-25м', 'ЗРСс-25м', 'ЗРСх-25м', 'ЗУК-25м', 'ЗМЭ-251м', 'ЗМЭ-252м', 'ЗТП-25м', 'ЗЭЭ-25м']);
    expect(parsed.entries).toHaveLength(253);
    expect(parsed.diagnostics.skipped).toBe(0);
  });

  it('занятия по датам с 24.11.2026 по 15.01.2027, год подставляется верно', () => {
    const dates = parsed.entries.map((e) => e.date!).sort();
    expect([dates[0], dates[dates.length - 1]]).toEqual(['2026-11-24', '2027-01-15']);
  });

  it('первое занятие ЗБТ-25м и зачёт ЗУК-25м', () => {
    expect(parsed.entries.find((e) => e.groupCode === 'ЗБТ-25м')).toMatchObject({
      date: '2026-11-24', startTime: '08:00', endTime: '09:35', subject: 'Биоинженерия', lessonType: 'LECTURE', teacher: 'Черенков Д.А.', room: '418',
    });
    expect(parsed.entries.find((e) => e.groupCode === 'ЗУК-25м' && e.date === '2026-11-27' && e.startTime === '09:45')).toMatchObject({
      lessonType: 'CREDIT', subject: 'Защита интеллектуальной собственности и патентоведение', teacher: 'Куцова А.Е.', room: '039',
    });
  });
});

describe('рабочие профессии СПО (fspo-raboch_prof.xls)', () => {
  const parsed = new SpoProfExcelParser().parse({ bytes: fileBytes('fspo-raboch_prof.xls'), context });
  const find = (group: string, day: number, time: string): ParsedEntry[] => parsed.entries.filter((e) => e.groupCode === group && e.dayOfWeek === day && e.startTime === time);

  it('семестр из заголовка, 5 групп, курс по коду группы', () => {
    expect(parsed.period).toMatchObject({ term: 'AUTUMN', yearFrom: 2026, yearTo: 2027 });
    expect(parsed.groups).toEqual([
      { code: 'ОИС-2651', course: 1 }, { code: 'ОИС-2652', course: 1 }, { code: 'ОИС-259', course: 2 }, { code: 'П-262', course: 1 }, { code: 'АО-2610', course: 1 },
    ]);
    expect(parsed.diagnostics.issues.map((i) => i.code)).toContain('COURSE_FROM_GROUP_CODE');
  });

  it('прочитано всё видимое: 118 занятий без пропусков', () => {
    expect(parsed.diagnostics.skipped).toBe(0);
    expect(parsed.entries).toHaveLength(118);
    const per = Object.fromEntries(parsed.groups.map((g) => [g.code, parsed.entries.filter((e) => e.groupCode === g.code).length]));
    expect(per).toEqual({ 'ОИС-2651': 26, 'ОИС-2652': 25, 'ОИС-259': 28, 'П-262': 21, 'АО-2610': 18 });
  });

  it('занятие на две строки идёт каждую неделю, конец пары вычислен', () => {
    expect(find('АО-2610', 1, '08:00')).toEqual([expect.objectContaining({ weekType: 'EVERY_WEEK', endTime: '09:35', teacher: 'Земсков Ю.П.', room: 'СиВ', subgroup: null })]);
    expect(find('АО-2610', 1, '08:00')[0].subject).toBe('ОСНОВЫ БЕРЕЖЛИВОГО ПРОИЗВОДСТВА');
  });

  it('общая лекция трёх групп повторяется для каждой', () => {
    for (const group of ['ОИС-2651', 'ОИС-2652', 'ОИС-259']) {
      expect(find(group, 1, '15:20')).toEqual([expect.objectContaining({ subject: 'БАЗЫ ДАННЫХ', lessonType: 'LECTURE', teacher: 'Нагайцева И.А.', weekType: 'EVERY_WEEK' })]);
    }
  });

  it('скрытая строка внутри пары не мешает различать числитель и знаменатель', () => {
    expect(find('ОИС-2651', 2, '09:45')).toEqual([expect.objectContaining({ weekType: 'EVERY_WEEK', teacher: 'Дзюбенко Е.В.' })]);
    expect(find('ОИС-2652', 2, '09:45').map((e) => [e.weekType, e.subgroup, e.subject.slice(0, 9)])).toEqual([['NUMERATOR', 1, 'МДК.02.01'], ['DENOMINATOR', 1, 'МДК.02.02']]);
    expect(find('П-262', 4, '17:05')).toEqual([expect.objectContaining({ weekType: 'EVERY_WEEK', subject: 'БЕЗОПАСНОСТЬ ЖИЗНЕДЕЯТЕЛЬНОСТИ' })]);
  });

  it('левый и правый столбец группы это подгруппы', () => {
    expect(find('ОИС-259', 6, '08:00').map((e) => [e.subgroup, e.teacher])).toEqual([[1, 'Помигуев Д.А.'], [2, 'Морозов С.В.']]);
  });

  // В субботу пары 5 и 6 обе подписаны «14 50» и содержат одно и то же: по решению владельца проекта это одна строка.
  it('одно и то же занятие, записанное дважды на 14:50, показывается один раз, и это видно в диагностике', () => {
    expect(find('ОИС-2652', 6, '14:50')).toEqual([expect.objectContaining({ teacher: 'Помигуев Д.А.', room: '20', endTime: '16:25' })]);
    expect(parsed.diagnostics.issues.filter((i) => i.code === 'REPEATED_LESSON_MERGED')).toEqual([
      expect.objectContaining({ severity: 'WARNING', sheet: 'Лист3', range: 'G119:H120' }),
    ]);
  });

  it('одинаковые занятия в разное время не склеиваются', () => {
    expect(find('ОИС-2651', 6, '11:30').concat(find('ОИС-2651', 6, '13:05'))).toHaveLength(2);
  });
});

describe('реестр источников', () => {
  it('новые файлы подключены, в пробелах осталось пять', () => {
    expect(SOURCES.find((s) => s.id === 'zao-2m')).toMatchObject({ organizationUnitId: 'zao', parserId: 'zao-xlsx', periodId: '2026-autumn', defaultCourse: 2, required: true, enabled: true });
    expect(SOURCES.find((s) => s.id === 'fspo-prof')).toMatchObject({ organizationUnitId: 'fspo', parserId: 'spo-prof-xls', periodId: '2026-autumn', required: true, enabled: true });
    expect(KNOWN_GAPS).toHaveLength(5);
    for (const url of ['zao/2_kurs_mag.xlsx', 'fspo/raboch_prof.xls']) {
      expect(SOURCES.some((s) => s.url.endsWith(url))).toBe(true);
      expect(KNOWN_GAPS.some((g) => g.url.endsWith(url))).toBe(false);
    }
  });
});
