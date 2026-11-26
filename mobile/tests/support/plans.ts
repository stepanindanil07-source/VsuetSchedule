import type { PlanData, PlanFloor, PlanRoom } from '../../src/plan/types';

const box = (ref: string, x0: number, extra: Partial<PlanRoom> = {}): PlanRoom => ({ ref, polygon: [[x0, 0], [x0 + 100, 0], [x0 + 100, 100], [x0, 100]], ...extra });

const floor = (level: number, rooms: PlanRoom[]): PlanFloor => ({
  id: `f${level}`, level, title: `${level < 0 ? '−' : ''}${Math.abs(level)} этаж`, width: 600, height: 200, rooms, corridors: [], stairs: [],
  outline: [[[0, 0], [600, 0], [600, 160], [0, 160]]],
});

/** Выдуманный корпус из трёх этажей: для проверок выбора этажа и подсказок. */
export const twoFloors: PlanData = {
  provenance: 'тестовый план',
  buildings: [{
    id: 'main',
    name: 'Главный корпус',
    context: [[[0, 0], [600, 0], [600, 200], [0, 200]]],
    floors: [
      floor(-1, [box('7', 0)]),
      { ...floor(1, [box('101', 0), box('019', 200, { access: 'UPPER_FLOOR' })]), entrances: [[450, 160]] },
      floor(2, [box('201', 0), box('202', 200), box('7', 400)]),
    ],
  }],
};
