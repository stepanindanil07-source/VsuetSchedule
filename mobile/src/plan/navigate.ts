import { buildGrid, nearestCell, terminals, type Grid, type Terminal } from './grid';
import { centroid } from './rooms';
import { corners, port, routeBetween, search, type Jump, type Port } from './routing';
import type { PlanBuilding, PlanFloor, PlanRoom, Point, Stair } from './types';

/**
 * Маршрут по корпусу по этапам: идти по этажу до лестницы, перейти на другой этаж, идти дальше. Ищется один кратчайший путь сразу по
 * всем этажам, поэтому лестницу выбирает программа.
 */

/** Цена перехода по лестнице в единицах плана: за сам переход и за каждый этаж. Без неё путь «прыгал» бы между этажами. */
const STAIR_COST = 60;
const FLOOR_COST = 120;

/** Место, откуда или куда идти: помещение или вход в здание. */
export type Endpoint = { floor: PlanFloor; room: PlanRoom } | { floor: PlanFloor; entrance: Point };

export type LegEnd =
  | { kind: 'stair'; stair: Stair; to: PlanFloor }
  /** Вход в отдельную часть корпуса, `into`: «в …» (см. passages.ts). */
  | { kind: 'passage'; into: string }
  | { kind: 'arrive'; target: Endpoint };

export interface Leg {
  floor: PlanFloor;
  /** Ломаная этого этапа на этаже. */
  points: Point[];
  end: LegEnd;
}

export interface Trip {
  start: Endpoint;
  target: Endpoint;
  /** Пусто, если начало и цель это одно место. */
  legs: Leg[];
}

/** Подпись этажа («−1», «2»). */
export const levelLabel = (level: number): string => (level < 0 ? `−${-level}` : String(level));

export const samePlace = (a: Endpoint, b: Endpoint): boolean =>
  'room' in a ? 'room' in b && a.room === b.room : 'entrance' in b && a.floor === b.floor && a.entrance === b.entrance;

// сетка этажа строится один раз: данные плана не меняются, пока приложение работает
const grids = new WeakMap<PlanFloor, Grid>();
function gridOf(floor: PlanFloor): Grid {
  let grid = grids.get(floor);
  if (grid === undefined) {
    grid = buildGrid(floor);
    grids.set(floor, grid);
  }
  return grid;
}

/** План без контуров (демо): только в пределах этажа, по осям коридоров. */
function flatTrip(from: readonly Endpoint[], to: readonly Endpoint[]): Trip | null {
  let best: { trip: Trip; length: number } | null = null;
  for (const start of from) {
    for (const target of to) {
      if (start.floor !== target.floor || !('room' in target)) continue;
      const route = routeBetween(start.floor, 'room' in start ? start.room : { at: start.entrance }, target.room);
      if (route === null || (best !== null && route.length >= best.length)) continue;
      best = { length: route.length, trip: { start, target, legs: [{ floor: start.floor, points: route.points, end: { kind: 'arrive', target } }] } };
    }
  }
  return best?.trip ?? null;
}

/** Кратчайший путь от любого из начал до ближайшей из целей; null, если пройти нельзя. */
export function planTrip(building: PlanBuilding, from: readonly Endpoint[], to: readonly Endpoint[]): Trip | null {
  for (const start of from) {
    const target = to.find((t) => samePlace(start, t));
    if (target !== undefined) return { start, target, legs: [] };
  }
  const floors = building.floors.filter((f) => f.outline !== undefined && f.outline.length > 0);
  if (floors.length === 0) return flatTrip(from, to);
  const layers = floors.map(gridOf);

  const collect = (places: readonly Endpoint[]): { ports: Port[]; found: Array<{ place: Endpoint; terminal: Terminal }> } => {
    const ports: Port[] = [];
    const found: Array<{ place: Endpoint; terminal: Terminal }> = [];
    for (const place of places) {
      const layer = floors.indexOf(place.floor);
      if (layer === -1) continue;
      for (const terminal of terminals(place.floor, layers[layer], 'room' in place ? place.room : { at: place.entrance })) {
        ports.push(port(layers[layer], terminal, layer, found.length));
        found.push({ place, terminal });
      }
    }
    return { ports, found };
  };
  const starts = collect(from);
  const goals = collect(to);

  const jumps: Jump[] = [];
  const rides: Array<{ stair: Stair; to: PlanFloor }> = [];
  for (const stair of building.stairs ?? []) {
    const stops = stair.stops.flatMap((stop) => {
      const layer = floors.findIndex((f) => f.level === stop.level);
      const node = layer === -1 ? -1 : nearestCell(layers[layer], stop.at);
      return node === -1 ? [] : [{ layer, node, level: stop.level }];
    });
    for (const a of stops) {
      for (const b of stops) {
        if (a === b) continue;
        jumps.push({ from: a, to: b, cost: STAIR_COST + FLOOR_COST * Math.abs(a.level - b.level), tag: rides.length });
        rides.push({ stair, to: floors[b.layer] });
      }
    }
  }

  const found = search(layers, starts.ports, goals.ports, jumps);
  if (found === null) return null;
  const start = starts.found[found.start.tag];
  const goal = goals.found[found.goal.tag];
  const legs: Leg[] = found.pieces.map((piece, i) => {
    const cells = piece.cells.map((node) => layers[piece.layer].points[node]);
    const path = [...(i === 0 ? [start.terminal.door] : []), ...cells, ...(i === found.pieces.length - 1 ? [goal.terminal.door] : [])];
    return {
      floor: floors[piece.layer],
      points: corners(path),
      end: piece.jump === null ? { kind: 'arrive', target: goal.place } : { kind: 'stair', ...rides[piece.jump] },
    };
  });
  return { start: start.place, target: goal.place, legs };
}

/** Что сделать на этом этапе. */
export function instruction(leg: Leg): string {
  const { end } = leg;
  if (end.kind === 'stair') {
    return `Дойдите до лестницы и ${end.to.level > leg.floor.level ? 'поднимитесь' : 'спуститесь'} на ${levelLabel(end.to.level)} этаж`;
  }
  if (end.kind === 'passage') return `Дойдите до перехода ${end.into}`;
  if (!('room' in end.target)) return 'Дойдите до выхода';
  const { ref, title } = end.target.room;
  if (ref === '') return `Идите по линии: ${title ?? 'помещение'}`;
  return `Дойдите до аудитории ${ref}${title ? ` (${title})` : ''}`;
}

/** Точка, по которой помещение или вход показывают на плане. */
export const placePoint = (place: Endpoint): Point => ('room' in place ? centroid(place.room.polygon) : place.entrance);
