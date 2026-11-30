import { instruction, planTrip, type Trip } from '../src/plan/navigate';
import { withPassages } from '../src/plan/passages';
import { findRooms } from '../src/plan/rooms';
import type { PlanArea, PlanBuilding } from '../src/plan/types';
import { campus } from './support/building';

/** Выдуманная часть корпуса: правый край 3 этажа (x от 400), аудитория 7. */
const far: PlanArea = { name: 'Дальний корпус', passage: 'в дальний корпус', levels: [3], box: [[400, 0], [600, 400]] };
const building = (area: PlanArea = far): PlanBuilding => ({ ...campus.buildings[0], areas: [area] });
const at = (ref: string, level: number) => {
  const hit = findRooms(campus, ref).find((h) => h.floor.level === level)!;
  return [{ floor: hit.floor, room: hit.room }];
};
const route = (of: PlanBuilding, from: [string, number], to: [string, number]): Trip => withPassages(of, planTrip(of, at(...from), at(...to))!);
const steps = (trip: Trip) => trip.legs.map((leg) => `${leg.floor.level}: ${instruction(leg)}`);

describe('шаг «до перехода» в маршруте', () => {
  it('отдельный шаг там, где путь входит в часть корпуса с целью; линия не разрывается', () => {
    const trip = route(building(), ['101', 1], ['7', 3]);
    expect(steps(trip)).toEqual([
      '1: Дойдите до лестницы и поднимитесь на 3 этаж',
      '3: Дойдите до перехода в дальний корпус',
      '3: Дойдите до аудитории 7',
    ]);
    const [, before, after] = trip.legs;
    expect(before.points.at(-1)).toEqual(after.points[0]);
    expect(after.points[0][0]).toBe(400);
    for (const [x] of before.points) expect(x).toBeLessThanOrEqual(400);
    for (const [x] of after.points) expect(x).toBeGreaterThanOrEqual(400);
  });

  const unsplit = (trip: Trip) => expect(steps(trip).filter((s) => s.includes('переход'))).toEqual([]);

  it('начали уже внутри: шага нет', () => {
    unsplit(route(building({ ...far, box: [[0, 0], [600, 400]] }), ['101', 1], ['7', 3]));
    unsplit(route(building({ ...far, levels: [1, 3], box: [[0, 0], [600, 400]] }), ['101', 1], ['102', 1]));
  });

  it('цель вне этой части, даже если путь идёт через неё: шага нет', () => {
    unsplit(route(building({ ...far, levels: [1], box: [[250, 0], [350, 400]] }), ['101', 1], ['102', 1]));
  });

  it('путь пересекает часть корпуса одним отрезком: шаг ставится на её границе', () => {
    const trip = route(building({ ...far, levels: [1], box: [[300, 0], [600, 400]] }), ['101', 1], ['102', 1]);
    expect(steps(trip)).toEqual(['1: Дойдите до перехода в дальний корпус', '1: Дойдите до аудитории 102']);
    expect(trip.legs[1].points[0][0]).toBe(300);
  });

  it('у части без перехода и в плане без частей маршрут прежний', () => {
    const { passage: _unused, ...silent } = far;
    for (const of of [building(silent), campus.buildings[0]]) expect(route(of, ['101', 1], ['7', 3]).legs).toHaveLength(2);
  });

  it('граница у самого начала пути отдельным шагом не становится', () => {
    unsplit(route(building({ ...far, levels: [1], box: [[60, 140], [600, 400]] }), ['101', 1], ['102', 1]));
  });
});
