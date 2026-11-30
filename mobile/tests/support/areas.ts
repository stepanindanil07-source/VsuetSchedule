import type { PlanData, PlanRoom } from '../../src/plan/types';
import { campus } from './building';

/** Выдуманные места для корпуса из building.ts: аудитория 7 есть на 3 этаже («Дальний корпус») и на −1 («У столовой»). */
export const annexed: PlanData = {
  ...campus,
  buildings: [{
    ...campus.buildings[0],
    areas: [
      { name: 'Дальний корпус', levels: [3], box: [[400, 0], [600, 400]], subjects: ['история', 'счётоводство'], refs: ['7'] },
      { name: 'У столовой', levels: [-1], box: [[0, 0], [150, 400]], subjects: ['иностранный язык'] },
    ],
  }],
};

/** Тот же корпус, где расписание пишет аудитории «У столовой» с припиской: «7и». */
export const lettered: PlanData = {
  ...annexed,
  buildings: [{ ...annexed.buildings[0], areas: annexed.buildings[0].areas!.map((a) => (a.name === 'У столовой' ? { ...a, suffix: 'и' } : a)) }],
};

/** Квадратное помещение с левым верхним углом в точке (x, y). */
export const room = (ref: string, x: number, y: number): PlanRoom => ({ ref, polygon: [[x, y], [x + 40, y], [x + 40, y + 40], [x, y + 40]] });

export const withRooms = (plan: PlanData, level: number, rooms: PlanRoom[]): PlanData => ({
  ...plan,
  buildings: [{ ...plan.buildings[0], floors: plan.buildings[0].floors.map((f) => (f.level === level ? { ...f, rooms: [...f.rooms, ...rooms] } : f)) }],
});
