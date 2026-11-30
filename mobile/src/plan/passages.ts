import { areaOf } from './areas';
import { samePlace, type Leg, type Trip } from './navigate';
import type { PlanArea, PlanBuilding, Point } from './types';

/**
 * Шаг «дойдите до перехода»: там, где путь входит в отдельную часть корпуса с целью, этап делится надвое. Одна фраза «дойдите до
 * аудитории» через два корпуса не помогает тому, кто здание не знает.
 */

/** Ближе этого к началу этапа переход отдельным шагом не становится. */
const MIN_APPROACH = 20;

const inside = ([x, y]: Point, { box: [[x0, y0], [x1, y1]] }: PlanArea): boolean => x >= x0 && x <= x1 && y >= y0 && y <= y1;

/** Доля отрезка, с которой он идёт внутри прямоугольника; null, если не заходит в него. */
function entry([ax, ay]: Point, [bx, by]: Point, { box: [[x0, y0], [x1, y1]] }: PlanArea): number | null {
  let from = 0;
  let to = 1;
  for (const [start, step, low, high] of [[ax, bx - ax, x0, x1], [ay, by - ay, y0, y1]] as const) {
    if (step === 0) {
      if (start < low || start > high) return null;
      continue;
    }
    const [near, away] = [(low - start) / step, (high - start) / step].sort((a, b) => a - b);
    from = Math.max(from, near);
    to = Math.min(to, away);
  }
  return from < to ? from : null;
}

/** Этап до границы части и этап внутри неё; null, если этап в неё не входит или входит сразу. */
function split(leg: Leg, area: PlanArea, into: string): [Leg, Leg] | null {
  let walked = 0;
  for (let i = 0; i + 1 < leg.points.length; i += 1) {
    const [a, b] = [leg.points[i], leg.points[i + 1]];
    const share = entry(a, b, area);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (share === null) {
      walked += length;
      continue;
    }
    if (walked + share * length < MIN_APPROACH) return null;
    const cut: Point = [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
    return [
      { floor: leg.floor, points: [...leg.points.slice(0, i + 1), cut], end: { kind: 'passage', into } },
      { floor: leg.floor, points: [cut, ...leg.points.slice(i + 1)], end: leg.end },
    ];
  }
  return null;
}

export function withPassages(building: PlanBuilding, trip: Trip): Trip {
  const { target, start } = trip;
  if (!('room' in target) || samePlace(start, target)) return trip;
  const area = areaOf(building, target);
  if (area?.passage === undefined) return trip;
  for (let i = 0; i < trip.legs.length; i += 1) {
    const leg = trip.legs[i];
    if (!area.levels.includes(leg.floor.level)) continue;
    // уже внутри (начали здесь или поднялись по здешней лестнице): переход пройден или не нужен
    if (inside(leg.points[0], area)) return trip;
    const parts = split(leg, area, area.passage);
    if (parts !== null) return { ...trip, legs: [...trip.legs.slice(0, i), ...parts, ...trip.legs.slice(i + 1)] };
  }
  return trip;
}
