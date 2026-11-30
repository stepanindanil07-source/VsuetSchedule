import { areaOf, spotsOf, type RoomPlace } from './areas';
import { findRooms, normalizeRoomRef } from './rooms';
import { levelLabel, samePlace, type Endpoint } from './navigate';
import type { PlanBuilding, PlanData, PlanFloor, RoomHit } from './types';

/** Поиск мест корпуса по тому, что набрал пользователь: номер, название, вход или выход. */
export interface SearchEntry {
  key: string;
  label: string;
  detail: string;
  /** Одно место; у «ближайшего» несколько: маршрут выберет самое близкое. */
  places: Endpoint[];
}

interface Indexed extends SearchEntry {
  words: string[];
  ref: string;
  /** Этаж места; у «ближайшего» этажей несколько. */
  level: number | null;
}

const RANKED = new WeakMap<SearchEntry, Indexed>();

/** Слова, которые ничего не уточняют. */
const IGNORED = new Set(['ауд', 'аудитория', 'аудиторию', 'аудитории', 'кабинет', 'каб', 'в', 'во', 'на', 'до', 'к', 'из', 'от', 'этаж', 'этаже']);

const text = (value: string): string => value.toLowerCase().replace(/ё/g, 'е');

/** Разбивает на слова; в номерах латинские буквы заменяются похожими русскими. */
function words(value: string): string[] {
  return text(value)
    .split(/[^a-zа-я0-9]+/)
    .filter((w) => w !== '')
    .map((w) => (/[0-9]/.test(w) ? normalizeRoomRef(w) : w));
}

/** «Ближайшие» места, которые предлагаются ещё до ввода: за ними идут на ходу. */
const COMMON = /туалет|столовая/i;
const LIBRARY = 'Библиотека';

/**
 * Что предложить до ввода: входы, свой деканат и библиотеку, затем то, за чем идут на ходу. Короткий список режется с конца, поэтому
 * деканат и библиотека стоят раньше туалетов.
 */
function quickList(all: Indexed[], limit: number, deanery: string | undefined): SearchEntry[] {
  const named = (label: string): Indexed | undefined => all.find((e) => e.label === label && e.key.startsWith('nearest')) ?? all.find((e) => e.label === label);
  const own = deanery === undefined ? undefined : named(deanery);
  const library = named(LIBRARY);
  const ways = all.filter((e) => e.key.startsWith('entrance'));
  const useful = [own && { ...own, detail: `ваш деканат · ${own.detail}` }, library].filter((e): e is Indexed => e !== undefined);
  const common = all.filter((e) => e.key.startsWith('nearest') && COMMON.test(e.label));
  // свой деканат и библиотека добавляются сверх обычной длины списка
  return [...ways, ...useful, ...common].slice(0, limit + useful.length);
}

/** Порядок этажей в выдаче: 1, 2, …, подвальные последними. */
const rank = (level: number): number => (level > 0 ? level : 100 - level);

/**
 * Совпадения номера в порядке показа: сначала этаж из первой цифры трёхзначного номера («201» это 2 этаж), затем этажи по порядку.
 */
export function orderHits(hits: RoomHit[], ref: string): RoomHit[] {
  const wanted = normalizeRoomRef(ref);
  const own = /^[1-9]\d{2}/.test(wanted) ? Number(wanted[0]) : null;
  const order = (level: number): number => (level === own ? 0 : rank(level));
  return [...hits].sort((a, b) => order(a.floor.level) - order(b.floor.level));
}

function entry(data: Omit<Indexed, 'words'>, searchable: string): Indexed {
  const indexed: Indexed = { ...data, words: [...words(searchable), ...(data.ref ? [data.ref, data.ref.replace(/^0+(?=\d)/, '')] : [])] };
  RANKED.set(indexed, indexed);
  return indexed;
}

export function buildIndex(building: PlanBuilding): SearchEntry[] {
  const floors: PlanFloor[] = [...building.floors].sort((a, b) => rank(a.level) - rank(b.level));
  const rooms: Indexed[] = [];
  const entrances: Indexed[] = [];
  const named = new Map<string, Endpoint[]>();
  const numbered = new Map<string, RoomPlace[]>();
  for (const floor of floors) {
    for (const room of floor.rooms) {
      const ref = normalizeRoomRef(room.ref);
      if (ref !== '') numbered.set(ref, [...(numbered.get(ref) ?? []), { floor, room }]);
    }
  }
  // номера, которые есть в разных местах: у них в выдаче названа часть корпуса
  const scattered = new Set([...numbered].filter(([, places]) => spotsOf(places).length > 1).map(([ref]) => ref));
  for (const floor of floors) {
    floor.entrances?.forEach((at, i) => {
      // у входа может быть имя, которым его называют студенты: тогда этаж уходит в подробность
      const name = building.entranceNames?.[floor.level];
      const detail = name ? `${floor.title} · вход и выход` : 'вход и выход';
      entrances.push(entry({ key: `entrance:${floor.level}:${i}`, label: `Вход, ${name ?? floor.title}`, detail, places: [{ floor, entrance: at }], ref: '', level: floor.level }, `вход выход ${floor.title} ${name ?? ''}`));
    });
    floor.rooms.forEach((room, i) => {
      if (room.ref === '' && room.title === undefined) return;
      const place: RoomPlace = { floor, room };
      if (room.title !== undefined) named.set(room.title, [...(named.get(room.title) ?? []), place]);
      // соседние помещения с одним номером и названием это одна строка поиска: различить их в списке нечем
      const twin = rooms.find((e) => e.level === floor.level && e.key.startsWith('room:') && e.label === (room.title ?? `Аудитория ${room.ref}`) && room.ref !== '' && e.ref === normalizeRoomRef(room.ref) && spotsOf([...(e.places as RoomPlace[]), place]).length === 1);
      if (twin) {
        twin.places.push(place);
        return;
      }
      const label = room.title ?? `Аудитория ${room.ref}`;
      const part = areaOf(building, place);
      const area = scattered.has(normalizeRoomRef(room.ref)) ? part?.name : undefined;
      // как номер этой аудитории пишет расписание: «9и»
      const alias = room.ref !== '' && part?.suffix !== undefined ? `${normalizeRoomRef(room.ref)}${part.suffix}` : '';
      // деканат ищут этим словом, даже если помещение названо иначе («Технологический факультет»)
      const deanery = room.title !== undefined && Object.values(building.deaneries ?? {}).includes(room.title);
      const unnamed = deanery && !text(label).includes('деканат');
      const detail = [unnamed ? 'деканат' : null, room.ref && room.title ? room.ref : null, floor.title, area].filter(Boolean).join(' · ');
      rooms.push(entry({ key: `room:${floor.level}:${i}`, label, detail, places: [place], ref: normalizeRoomRef(room.ref), level: floor.level }, `${label} ${alias} ${deanery ? 'деканат' : ''}`));
    });
  }
  const nearest: Indexed[] = [...named]
    .filter(([, places]) => places.length > 1)
    .map(([title, places]) => {
      const on = [...new Set(places.map((p) => p.floor.level))].map(levelLabel).join(', ');
      return entry({ key: `nearest:${title}`, label: title, detail: `ближайший вариант · этажи ${on}`, places, ref: '', level: null }, `${title} ближайший ближайшая`);
    });
  // варианта «любой вход» нет: входы не равны (один бывает на ремонте или не для студентов), студент выбирает сам
  return [...entrances, ...nearest, ...rooms];
}

/** Номер кабинета деканата этого факультета; null, если он на плане не назван. */
export function deaneryRef(plan: PlanData, unitId: string | undefined): string | null {
  for (const building of plan.buildings) {
    const title = unitId === undefined ? undefined : building.deaneries?.[unitId];
    if (title === undefined) continue;
    const room = building.floors.flatMap((f) => f.rooms).find((r) => r.title === title && r.ref !== '');
    if (room) return room.ref;
  }
  return null;
}

/** `deanery`: название деканата студента на плане, если оно известно. */
export function searchPlaces(index: SearchEntry[], query: string, limit = 8, deanery?: string): SearchEntry[] {
  let rest = text(query).replace(/−/g, '-');
  let level: number | null = null;
  rest = rest.replace(/(-?\d)\s*этаж[а-я]*|этаж[а-я]*\s*(-?\d)/, (_, before: string | undefined, after: string | undefined) => {
    level = Number(before ?? after);
    return ' ';
  });
  // «108 а» это номер 108а
  const wanted = words(rest.replace(/(\d)\s+([a-zа-я])(?![a-zа-я])/g, '$1$2')).filter((w) => !IGNORED.has(w));
  const all = index.map((e) => RANKED.get(e)!);
  if (wanted.length === 0 && level === null) return quickList(all, limit, deanery);
  const number = wanted.length === 1 && /\d/.test(wanted[0]) ? wanted[0] : null;
  const score = (e: Indexed): number => {
    if (number !== null) return e.ref === number ? 0 : e.ref.startsWith(number) ? 1 : 2;
    if (e.key.startsWith('entrance')) return -1;
    if (e.key.startsWith('nearest')) return 0;
    return words(e.label).join(' ').startsWith(wanted.join(' ')) ? 1 : 2;
  };
  return all
    .filter((e) => (level === null || e.level === level) && wanted.every((w) => e.words.some((have) => have.startsWith(w))))
    .map((e, order) => ({ e, order, score: score(e) }))
    .sort((a, b) => a.score - b.score || (number !== null ? a.e.ref.localeCompare(b.e.ref, 'ru', { numeric: true }) : 0) || a.order - b.order)
    .slice(0, limit)
    .map(({ e }) => e);
}

/** Запись поиска для места, выбранного на плане (у соседних двойников она общая). */
export function entryForPlace(index: SearchEntry[], place: Endpoint): SearchEntry {
  return index.find((e) => (e.key.startsWith('room:') || e.key.startsWith('entrance:')) && e.places.some((p) => samePlace(p, place)))!;
}

/** Аудитория из расписания: все помещения плана с этим номером; null, если такого номера на плане нет. */
export function entryForRef(index: SearchEntry[], plan: PlanData, ref: string): SearchEntry | null {
  const hits = orderHits(findRooms(plan, ref), ref);
  if (hits.length === 0) return null;
  const places: Endpoint[] = hits.map((h) => ({ floor: h.floor, room: h.room }));
  if (places.length === 1) return entryForPlace(index, places[0]);
  const on = [...new Set(hits.map((h) => h.floor.level))].sort((a, b) => a - b).map(levelLabel).join(', ');
  return { key: `ref:${ref}`, label: `Аудитория ${hits[0].room.ref}`, detail: `помещений с этим номером: ${places.length}, этажи ${on}`, places };
}
