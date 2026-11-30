import type { Endpoint } from './navigate';
import { areaOf, centroid } from './rooms';
import type { PlanArea, PlanBuilding, PlanRoom } from './types';

/**
 * Один номер в разных местах корпуса: какие есть варианты, как их назвать и какой вероятнее по предмету. Приложение между ними не
 * выбирает само: маршрут строится только к тому, что указал студент.
 */

export type RoomPlace = Extract<Endpoint, { room: PlanRoom }>;

export interface RoomOption {
  /** Помещения этого места: обычно одно, у соседних двойников несколько. */
  places: RoomPlace[];
  /** «Название части, этаж» или только этаж. */
  label: string;
  title: string | null;
  /** Почему этот вариант вероятен; null: догадки нет. */
  reason: string | null;
}

/** Помещения с одним номером не дальше этого друг от друга (на одном этаже) стоят рядом: это одно место, выбирать нечего. */
const TWIN_REACH = 120;

export { areaOf };

const near = (a: RoomPlace, b: RoomPlace): boolean => {
  if (a.floor !== b.floor) return false;
  const [ax, ay] = centroid(a.room.polygon);
  const [bx, by] = centroid(b.room.polygon);
  return Math.hypot(ax - bx, ay - by) <= TWIN_REACH;
};

/** Группы соседних помещений в порядке первого появления. */
export function spotsOf(places: readonly RoomPlace[]): RoomPlace[][] {
  let spots: RoomPlace[][] = [];
  for (const place of places) {
    const joined = spots.filter((spot) => spot.some((other) => near(other, place)));
    if (joined.length === 0) spots.push([place]);
    else {
      joined[0].push(...joined.slice(1).flat(), place);
      spots = spots.filter((spot) => !joined.slice(1).includes(spot));
    }
  }
  return spots;
}

const plain = (value: string): string => value.toLowerCase().replace(/ё/g, 'е');

function suits(area: PlanArea | null, place: RoomPlace, subject: string): boolean {
  if (area === null || (area.refs !== undefined && !area.refs.includes(place.room.ref))) return false;
  return area.subjects?.some((word) => plain(subject).includes(plain(word))) ?? false;
}

/**
 * Варианты для номера, который есть в разных местах; null, если место одно. Вероятный по предмету стоит первым и только у него есть
 * причина. Догадка делается, лишь когда подходит ровно одно помещение.
 */
export function roomOptions(building: PlanBuilding, places: readonly Endpoint[], subject?: string): RoomOption[] | null {
  const spots = spotsOf(places.filter((p): p is RoomPlace => 'room' in p));
  if (spots.length < 2) return null;
  const options: RoomOption[] = spots.map((spot) => {
    const area = areaOf(building, spot[0]);
    const { title } = spot[0].floor;
    return { places: spot, label: area ? `${area.name}, ${title}` : title, title: spot[0].room.title ?? null, reason: null };
  });
  if (subject === undefined) return options;
  const matched = options.filter((o) => suits(areaOf(building, o.places[0]), o.places[0], subject));
  if (matched.length !== 1 || matched[0].places.length !== 1) return options;
  const likely = { ...matched[0], reason: `по предмету «${subject}»` };
  return [likely, ...options.filter((o) => o !== matched[0])];
}
