import { createContext, useContext } from 'react';

/** Открывает план корпуса на нужной аудитории. null: плана нет (в тестах и до подключения), кнопки «На плане» не показываются. */
export interface PlanOpener {
  /** Предмет нужен, когда номер есть в разных местах: по нему карта подсказывает вероятное. */
  openPlan(roomRef: string, subject?: string): void;
}

export const PlanContext = createContext<PlanOpener | null>(null);

export const usePlanOpener = (): PlanOpener | null => useContext(PlanContext);
