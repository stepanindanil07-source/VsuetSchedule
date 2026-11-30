import { useCallback, useState, type ReactNode } from 'react';
import { addDays, minutesOfDay, todayIso } from '../../domain/dates';
import { hasStarted, joinedText, nextSameLesson, notesForDay, onOtherWeek, targetOf, type LessonNote, type NoteTarget } from '../../domain/notes';
import { inRange, lessonsOn } from '../../domain/schedule';
import type { EntryRow } from '../../storage/datasetRepo';
import { useScheduleDates } from '../common/scheduleDates';
import { useAppStore } from '../common/StoreContext';
import { useWeekResolver } from '../common/week';
import { NoteEditor, shortDate, type NoteRequest } from './NoteEditor';
import { SavedNotice } from './SavedNotice';

export interface DayNotes {
  /** Для карточки пары: текст её заметки (пустой, если её нет) и открытие окна. */
  note(entry: EntryRow): { text: string; onPress(): void };
  /** Заметки этой даты, чьей пары в расписании больше нет. */
  changed: LessonNote[];
  /** Пара этой заметки бывает не каждую неделю: расписание не менялось. */
  otherWeek(note: LessonNote): boolean;
  editChanged(note: LessonNote): void;
  /** Есть ли что показать: заметка на одной из этих пар или заметка изменившейся пары. */
  marked(entryIds: string[]): boolean;
}

/** Заметки выбранной группы по дням и окно редактирования; `editor` нужно положить на экран поверх списка. */
export function useLessonNotes(): { forDay(date: string): DayNotes; editor: ReactNode } {
  const entries = useAppStore((s) => s.entries);
  // группа, чьи занятия сейчас загружены: при смене группы они меняются вместе
  const groupId = useAppStore((s) => s.group?.id);
  const notes = useAppStore((s) => s.notes);
  const subgroup = useAppStore((s) => s.subgroup);
  const resolve = useWeekResolver();
  const { term, range } = useScheduleDates(entries);
  const [request, setRequest] = useState<NoteRequest | null>(null);
  /** Дата другой пары, на которую только что ушла заметка. */
  const [movedTo, setMovedTo] = useState<string | null>(null);
  const hideNotice = useCallback(() => setMovedTo(null), []);

  const matched = (date: string) => {
    const covered = range === undefined || inRange(date, range);
    return notesForDay(notes, groupId ?? '', date, covered ? lessonsOn(entries, date, resolve(date).type, null, term) : []);
  };

  const open = (source: NoteTarget, current: LessonNote[], changed: boolean): void => {
    const now = new Date();
    const today = todayIso(now);
    const minutes = minutesOfDay(now);
    const next = nextSameLesson(entries, source, { today, minutes, lastDay: range?.end ?? addDays(today, 180), term, subgroup, weekTypeOn: (iso) => resolve(iso).type });
    // новую заметку на идущей или прошедшей паре обычно пишут «на следующий раз»
    const forNext = current.length === 0 && next !== null && hasStarted(source, today, minutes);
    setRequest({
      source,
      current,
      next,
      nextNotes: next === null ? [] : (matched(next.date).byEntry.get(next.entry.id) ?? []),
      initial: forNext ? 'next' : 'this',
      changed,
    });
  };

  return {
    forDay(date) {
      const { byEntry, changed } = matched(date);
      return {
        note(entry) {
          const own = byEntry.get(entry.id) ?? [];
          return { text: joinedText(own), onPress: () => open(targetOf(entry, date), own, false) };
        },
        changed,
        otherWeek: (note) => onOtherWeek(note, entries),
        editChanged({ id, text, ...target }) {
          open(target, [{ ...target, id, text }], true);
        },
        marked: (entryIds) => changed.length > 0 || entryIds.some((id) => byEntry.has(id)),
      };
    },
    editor: (
      <>
        {request !== null && <NoteEditor request={request} onClose={() => setRequest(null)} onMoved={setMovedTo} />}
        {movedTo !== null && <SavedNotice text={`Заметка сохранена на ${shortDate(movedTo)}`} onHide={hideNotice} />}
      </>
    ),
  };
}
