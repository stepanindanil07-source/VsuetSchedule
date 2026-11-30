import type { ParsedEntry, ParsedSchedule } from '../../model/types';
import type { ParserInput } from '../../parser/types';
import { GridWorkbookParser } from '../grid/workbookParser';
import { SPO_FORMAT } from './spoParser';

export const SPO_PROF_PARSER_ID = 'spo-prof-xls';

/**
 * Расписание рабочих профессий СПО (`fspo/raboch_prof.xls`). Нотация ячеек та же, что у остальных расписаний СПО, но:
 * - столбец дней подписан «№№ пп», а не «Дни»;
 * - внутри пары бывают скрытые строки: числитель и знаменатель определяются по видимым;
 * - курсы на листе не названы: курс берётся из года набора в коде группы («ОИС-259» принят в 2025);
 * - занятие, записанное дважды на одно и то же время, показывается один раз (в файле осени 2026 так записана суббота ОИС-2652:
 *   пятая и шестая пары обе подписаны «14 50»). Решение владельца проекта.
 */
export class SpoProfExcelParser extends GridWorkbookParser {
  static readonly VERSION = '2';

  constructor() {
    super(
      SPO_PROF_PARSER_ID,
      SpoProfExcelParser.VERSION,
      { ...SPO_FORMAT, daysLabel: /^\s*№№\s*пп\s*$/i, ignoresHiddenSlotRows: true, courseFromCodeWhenUnnamed: true },
      false,
    );
  }

  override parse(input: ParserInput): ParsedSchedule {
    return mergeRepeated(super.parse(input));
  }
}

/** Оставляет первое из полностью совпадающих занятий (всё, кроме места в файле) и пишет о каждом убранном в диагностику. */
function mergeRepeated(schedule: ParsedSchedule): ParsedSchedule {
  const seen = new Map<string, ParsedEntry>();
  const entries: ParsedEntry[] = [];
  const issues = [...schedule.diagnostics.issues];
  for (const e of schedule.entries) {
    const key = JSON.stringify([e.groupCode, e.dayOfWeek, e.date, e.startTime, e.endTime, e.weekType, e.subgroup, e.subject, e.lessonType, e.teacher, e.room]);
    const first = seen.get(key);
    if (first === undefined) {
      seen.set(key, e);
      entries.push(e);
      continue;
    }
    issues.push({
      severity: 'WARNING',
      code: 'REPEATED_LESSON_MERGED',
      message: `Group '${e.groupCode}': the same lesson is written twice at ${e.startTime} (${first.range} and ${e.range}); it is shown once`,
      sheet: e.sheet,
      range: e.range,
      rawText: e.rawText,
    });
  }
  return { ...schedule, entries, diagnostics: { ...schedule.diagnostics, issues } };
}
