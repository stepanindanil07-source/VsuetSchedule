import { normalizeRoomRef } from './rooms';
import type { Route } from './routing';
import type { PlanFloor, PlanRoom, Point, RoomHit } from './types';

/** Подпись этажа на переключателе («−1», «2»). */
export const levelLabel = (level: number): string => (level < 0 ? `−${-level}` : String(level));

/**
 * Совпадения номера в порядке показа: сначала этаж из первой цифры трёхзначного номера («201» это 2 этаж), затем этажи 1, 2, …,
 * подвальные последними.
 */
export function orderHits(hits: RoomHit[], ref: string): RoomHit[] {
  const wanted = normalizeRoomRef(ref);
  const own = /^[1-9]\d{2}/.test(wanted) ? Number(wanted[0]) : null;
  const rank = (level: number): number => (level === own ? 0 : level > 0 ? level : 100 - level);
  return [...hits].sort((a, b) => rank(a.floor.level) - rank(b.floor.level));
}

/** Этажи с этими помещениями, снизу вверх. */
export const floorsOf = (hits: RoomHit[]): PlanFloor[] => [...new Set(hits.map((h) => h.floor))].sort((a, b) => a.level - b.level);

/** Где пользователь отметил себя: комната или вход в здание. */
export type Place = { floor: PlanFloor; room: PlanRoom } | { floor: PlanFloor; entrance: Point };

/** Подсказка под планом: что делать дальше или почему нет маршрута. */
export function describeTrip(start: Place | null, targets: RoomHit[], route: Route | null): string {
  if (start === null) return 'Нажмите на комнату, где вы находитесь, или на вход: появится маршрут до аудитории (зелёная это вы, оранжевая цель).';
  const room = 'room' in start ? start.room.ref || (start.room.title ?? '') : null;
  const from = room ?? 'входа';
  const marked = room === null ? 'вход' : `комнату ${room}`;
  const here = targets.filter((h) => h.floor === start.floor);
  if (here.length === 0) {
    if (targets.length === 0) return `Вы отметили ${marked}. Аудитория на плане не найдена.`;
    const there = floorsOf(targets).map((f) => f.title).join(', ');
    return `Вы отметили ${marked} (${start.floor.title}), а аудитория на другом этаже: ${there}. Маршрут между этажами появится позже: отметьте комнату на этаже аудитории.`;
  }
  if (route !== null) return `Маршрут от ${from}. Схематично: масштаба в метрах на плане нет.`;
  if (here.some((h) => h.room.access === 'UPPER_FLOOR')) return 'Маршрут не построен: в эту часть здания можно попасть только со 2 этажа.';
  return `От ${from} до аудитории на этом этаже прохода нет: нужно идти через другой этаж, такой маршрут появится позже.`;
}
