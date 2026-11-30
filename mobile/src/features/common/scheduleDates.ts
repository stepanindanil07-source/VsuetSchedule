import { useMemo } from 'react';
import { scheduleRange, type DateRange } from '../../domain/schedule';
import type { EntryRow } from '../../storage/datasetRepo';
import { useAppStore } from './StoreContext';

/** Семестр набора и даты, на которые есть расписание с этими занятиями; без набора обе границы неизвестны. */
export function useScheduleDates(entries: readonly EntryRow[]): { term: DateRange | undefined; range: DateRange | undefined } {
  const period = useAppStore((s) => s.dataset?.manifest.academicPeriod);
  const term = useMemo(() => (period === undefined ? undefined : { start: period.startDate, end: period.endDate }), [period]);
  const range = useMemo(() => (term === undefined ? undefined : scheduleRange(term, entries)), [term, entries]);
  return { term, range };
}
