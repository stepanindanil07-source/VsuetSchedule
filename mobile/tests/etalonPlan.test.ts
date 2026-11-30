import { ACTIVE_PLAN } from '../src/plan/activePlan';
import { roomOptions } from '../src/plan/areas';
import { buildIndex, searchPlaces } from '../src/plan/search';
import { DEMO_PLAN } from '../src/plan/demoMainFloor1';
import { buildGrid, nearestCell, terminals } from '../src/plan/grid';
import { planTrip, type Endpoint } from '../src/plan/navigate';
import { findRooms, pointInPolygon } from '../src/plan/rooms';
import { buildGraph, routeBetween } from '../src/plan/routing';
import type { PlanData, PlanFloor, PlanRoom, Point } from '../src/plan/types';

/** Согласованные планы этажей (в git не хранятся): проверки выполняются, только если файл есть рядом. */
let plan: PlanData | null = null;
try {
  plan = (require('../src/plan/etalon/mainBuilding') as { BUILDING_PLAN: PlanData }).BUILDING_PLAN;
} catch {
  plan = null;
}

const named = (floor: PlanFloor): PlanRoom[] => floor.rooms.filter((r) => r.ref !== '' || r.title !== undefined);
const name = (r: PlanRoom): string => r.ref || (r.title ?? 'блок');

/** Группы помещений, между которыми на самом этаже можно пройти. */
function parts(floor: PlanFloor): string[][] {
  const grid = buildGrid(floor);
  const part = new Int32Array(grid.points.length).fill(-1);
  for (let first = 0; first < part.length; first++) {
    if (part[first] !== -1) continue;
    const queue = [first];
    part[first] = first;
    while (queue.length > 0) {
      const node = queue.pop()!;
      for (const next of grid.next.subarray(node * 4, node * 4 + 4)) {
        if (next !== -1 && part[next] === -1) {
          part[next] = first;
          queue.push(next);
        }
      }
    }
  }
  // помещение с входами из двух частей их не соединяет: оно считается в обеих
  const groups = new Map<number, string[]>();
  for (const room of named(floor)) {
    for (const id of new Set(terminals(floor, grid, room).map((t) => part[t.node]))) {
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id)!.push(name(room));
    }
  }
  return [...groups.values()].sort((a, b) => b.length - a.length);
}

const side = (a: Point, b: Point, c: Point) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
const crosses = (a: Point, b: Point, c: Point, d: Point) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

/** Конец линии у одной из дверей помещения: он может сдвинуться вдоль стены на пару шагов сетки. */
const atDoor = (point: Point, room: PlanRoom): boolean => (room.doors ?? []).some(([x, y]) => Math.hypot(point[0] - x, point[1] - y) <= 10);

/** Что не так с маршрутом: заход в помещение (глубже единицы от края, своё тоже), пересечение стены или косой отрезок. */
function faults(floor: PlanFloor, points: Point[]): string[] {
  const others = named(floor).map((r) => {
    const xs = r.polygon.map((p) => p[0]);
    const ys = r.polygon.map((p) => p[1]);
    return { room: r, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  });
  const found = new Set<string>();
  for (let i = 1; i < points.length; i++) {
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    for (const [c, d] of floor.walls ?? []) if (crosses(points[i - 1], points[i], c, d)) found.add('стена');
    if (Math.abs(ax - bx) > 1e-6 && Math.abs(ay - by) > 1e-6) found.add('косой отрезок');
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n;
      const y = ay + ((by - ay) * k) / n;
      for (const o of others) {
        if (x <= o.x0 + 1 || x >= o.x1 - 1 || y <= o.y0 + 1 || y >= o.y1 - 1) continue;
        if ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => pointInPolygon([x + dx, y + dy], o.room.polygon))) found.add(name(o.room));
      }
    }
  }
  return [...found];
}

// describe.skip всё равно выполняет тело блока, поэтому при отсутствии файла блок не объявляется вовсе
it('читальный зал назван без опечатки, и в рабочем плане, и в схематичном', () => {
  for (const shown of [ACTIVE_PLAN, DEMO_PLAN]) {
    const titles = shown.buildings.flatMap((b) => b.floors.flatMap((f) => f.rooms.map((r) => r.title ?? '')));
    expect(titles).toContain('Читальный зал');
    expect(titles.filter((t) => t.includes('Читательн'))).toEqual([]);
  }
});

if (plan === null) {
  it.skip('планов этажей нет (в git не хранятся): проверки пропущены', () => undefined);
} else describe('планы этажей главного корпуса', () => {
  const building = plan!.buildings[0];
  const floor = (level: number): PlanFloor => building.floors.find((f) => f.level === level)!;

  it('есть этажи от −1 до 5, общий серый контур и контур каждого этажа', () => {
    expect(building.floors.map((f) => f.level)).toEqual([-1, 1, 2, 3, 4, 5]);
    expect(building.context!.length).toBeGreaterThan(0);
    for (const f of building.floors) expect(f.outline!.length).toBeGreaterThan(0);
  });

  it('правки владельца проекта: 1б, медпункт 101, 128, 138 и 140', () => {
    for (const ref of ['1а', '1б', '101', '128', '138', '140']) expect(findRooms(plan!, ref).length).toBeGreaterThan(0);
    expect(findRooms(plan!, '101')[0].room.title).toBe('Медпункт');
  });

  it('связность по этажам та, что согласована: раздельные части только там, где прохода нет', () => {
    const summary = Object.fromEntries(building.floors.map((f) => [f.level, parts(f)]));
    const sizes = Object.fromEntries(Object.entries(summary).map(([level, list]) => [level, list.map((p) => p.length)]));
    expect(sizes).toEqual({ '-1': [13, 11, 3], '1': [64, 26], '2': [87, 3, 1], '3': [53, 16, 2], '4': [49], '5': [6] });
    // 2 этаж: к 21, 20 и 22 ведёт одна лестница, к 19 другая
    expect([...summary['2'][1]].sort()).toEqual(['20', '21', '22']);
    expect(summary['2'][2]).toEqual(['19']);
    // площадка лестницы у музея: с неё вход в музей и во вторую аудиторию 9
    expect([...summary['3'][2]].sort()).toEqual(['9', 'Музей']);
  });

  it('у каждого названного помещения есть согласованная дверь, и к каждой двери есть проход', () => {
    const wrong = building.floors.flatMap((f) => {
      const grid = buildGrid(f);
      return named(f)
        .filter((r) => !r.doors?.length || terminals(f, grid, r).length !== r.doors.length)
        .map((r) => `${f.level}: ${name(r)} дверей ${r.doors?.length ?? 0}, с проходом ${terminals(f, grid, r).length}`);
    });
    expect(wrong).toEqual([]);
  });

  it('отметки владельца: две двери у 108 и 206, дверь 211 снизу, большой актовый зал, входы на 1 и 2 этажах', () => {
    const room = (level: number, ref: string) => floor(level).rooms.find((r) => r.ref === ref)!;
    expect(room(1, '108').doors).toHaveLength(2);
    expect(room(2, '206').doors).toHaveLength(2);
    expect(room(2, '211').doors![0][1]).toBe(622);
    expect(floor(2).rooms.some((r) => r.title === 'Большой актовый зал (БАЗ)')).toBe(true);
    expect(building.floors.filter((f) => f.entrances?.length).map((f) => f.level)).toEqual([1, 2]);
  });

  it.each([1, 2])('этаж %i: от входа в здание есть маршрут по проходам', (level) => {
    const f = floor(level);
    const graph = buildGraph(f);
    const bad: string[] = [];
    let built = 0;
    for (const room of named(f).filter((_, i) => i % 3 === 0)) {
      const route = routeBetween(f, { at: f.entrances![0] }, room, graph);
      if (route === null) continue;
      built++;
      const found = faults(f, route.points);
      if (found.length > 0 || !atDoor(route.points[route.points.length - 1], room)) bad.push(`вход → ${name(room)}: ${found.join(', ')}`);
    }
    expect(built).toBeGreaterThan(8);
    expect(bad).toEqual([]);
  });

  it.each([-1, 1, 2, 3, 4, 5])('этаж %i: маршруты идут от двери до двери по проходам, не заходя в помещения и сквозь стены', (level) => {
    const f = floor(level);
    const graph = buildGraph(f);
    const rooms = named(f);
    const bad: string[] = [];
    let built = 0;
    for (let i = 0; i < rooms.length; i += 4) {
      for (let j = 1; j < rooms.length; j += 3) {
        const [from, to] = [rooms[i], rooms[j]];
        if (from === to) continue;
        const route = routeBetween(f, from, to, graph);
        if (route === null) continue;
        built++;
        const found = faults(f, route.points);
        if (!atDoor(route.points[0], from)) found.push('начало не у двери');
        if (!atDoor(route.points[route.points.length - 1], to)) found.push('конец не у двери');
        if (found.length > 0) bad.push(`${name(from)} → ${name(to)}: ${found.join(', ')}`);
      }
    }
    expect(built).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  });

  it('сама проверка ловит прямую линию сквозь комнаты и стены', () => {
    const f = floor(1);
    const straight: Point[] = [[300, 677], [1700, 677]];
    const found = faults(f, straight);
    expect(found).toContain('стена');
    expect(found.length).toBeGreaterThan(5);
  });

  it('в правое крыло 1 этажа маршрут идёт проходом у мужского туалета', () => {
    const f = floor(1);
    const graph = buildGraph(f);
    const room = (ref: string) => f.rooms.find((r) => r.ref === ref)!;
    for (const [from, to] of [['124', '130'], ['126', '135'], ['102', '151'], ['111', '140']] as const) {
      const route = routeBetween(f, room(from), room(to), graph);
      expect(route).not.toBeNull();
      expect(faults(f, route!.points)).toEqual([]);
    }
  });

  describe('маршрут по этажам', () => {
    const near = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const place = (level: number, wanted: string): Endpoint => ({ floor: floor(level), room: floor(level).rooms.find((r) => r.ref === wanted || r.title === wanted)! });
    const entrance = (): Endpoint => ({ floor: floor(1), entrance: floor(1).entrances![0] });
    const legs = (from: Endpoint, to: Endpoint) => planTrip(building, [from], [to])!.legs.map((l) => (l.end.kind === 'stair' ? `${l.floor.level}:${l.end.stair.id}→${l.end.to.level}` : `${l.floor.level}:финиш`));

    it('номера с «и» из расписания ведут в одно помещение своей части корпуса, и туда есть путь от входа', () => {
      const whole = ACTIVE_PLAN.buildings[0];
      for (const n of [1, 2, 3, 4, 9, 10, 11, 12, 17, 19, 20]) {
        const hits = findRooms(ACTIVE_PLAN, `${n}и`);
        expect([n, hits.length, hits[0]?.wing !== undefined]).toEqual([n, 1, true]);
        const trip = planTrip(whole, [{ floor: whole.floors.find((f) => f.level === 1)!, entrance: whole.floors.find((f) => f.level === 1)!.entrances![0] }], [{ floor: hits[0].floor, room: hits[0].room }]);
        expect(trip?.legs.length).toBeGreaterThan(0);
      }
    });

    it('вторая аудитория 9 стоит на 3 этаже: по философии вероятна она, по «9и» только крыло у библиотеки', () => {
      const whole = ACTIVE_PLAN.buildings[0];
      const places = findRooms(ACTIVE_PLAN, '9').map((h) => ({ floor: h.floor, room: h.room }));
      expect(places.map((p) => p.floor.level).sort()).toEqual([-1, 3]);
      const [likely] = roomOptions(whole, places, 'Философия')!;
      expect([likely.places[0].floor.level, likely.reason]).toEqual([3, 'по предмету «Философия»']);
      expect(findRooms(ACTIVE_PLAN, '9и').map((h) => h.floor.level)).toEqual([-1]);
      const first = whole.floors.find((f) => f.level === 2)!;
      const trip = planTrip(whole, [{ floor: first, entrance: first.entrances![0] }], [likely.places[0]]);
      expect(trip?.legs.at(-1)?.floor.level).toBe(3);
    });

    it('номера через дефис из расписания не совпадают ни с одним помещением и в поиске не находятся', () => {
      const index = buildIndex(ACTIVE_PLAN.buildings[0]);
      for (const ref of ['5-22', '5-25', '5-37', '5-40', '6-04', '6-13', '6-13а', '6-31', '6-33', '6-42']) {
        expect([ref, findRooms(ACTIVE_PLAN, ref).length, searchPlaces(index, ref).length]).toEqual([ref, 0, 0]);
      }
    });

    it('каждый значок лестницы входит ровно в одну остановку, и рядом с остановкой есть пол', () => {
      const wrong = building.floors.flatMap((f) => {
        const grid = buildGrid(f);
        return f.stairs.flatMap((icon) => {
          const stops = building.stairs!.flatMap((s) => s.stops.filter((stop) => stop.level === f.level && near(stop.at, icon) <= 3));
          return stops.length === 1 && nearestCell(grid, stops[0].at) !== -1 ? [] : [`${f.level}: значок ${icon.join(',')} остановок ${stops.length}`];
        });
      });
      expect(wrong).toEqual([]);
      expect(building.stairs!.flatMap((s) => s.stops).length).toBe(building.floors.reduce((n, f) => n + f.stairs.length, 0));
    });

    it.each([-1, 1, 2, 3, 4, 5])('от входа достижимо каждое названное помещение этажа %i, этапы идут по проходам от лестницы к лестнице', (level) => {
      const bad: string[] = [];
      for (const room of named(floor(level))) {
        const trip = planTrip(building, [entrance()], [{ floor: floor(level), room }]);
        if (trip === null || trip.legs.length === 0) {
          bad.push(`${name(room)}: нет пути`);
          continue;
        }
        trip.legs.forEach((leg, i) => {
          const found = faults(leg.floor, leg.points);
          if (found.length > 0) bad.push(`${name(room)}, этап ${i + 1}: ${found.join(', ')}`);
          const end = leg.points[leg.points.length - 1];
          if (leg.end.kind === 'stair') {
            const next = trip.legs[i + 1];
            const from = leg.end.stair.stops.find((s) => s.level === leg.floor.level)!;
            const to = leg.end.stair.stops.find((s) => s.level === next.floor.level)!;
            if (near(end, from.at) > 12 || near(next.points[0], to.at) > 12) bad.push(`${name(room)}, этап ${i + 1}: не у лестницы ${leg.end.stair.id}`);
          } else if (!atDoor(end, room)) bad.push(`${name(room)}: конец не у двери`);
        });
      }
      expect(bad).toEqual([]);
    });

    it('лестницы по словам владельца: Л1 мимо 3 этажа, косой марш в столовую, СВ корпус 1 этажа через 2-й', () => {
      expect(legs(place(1, '101'), place(5, '405'))).toEqual(['1:Л1→5', '5:финиш']);
      expect(legs(place(1, 'Читальный зал'), place(-1, 'Столовая'))).toEqual(['1:Л12-подвал→-1', '-1:финиш']);
      expect(legs(entrance(), place(1, '019')).map((l) => l.split(':')[0])).toEqual(['1', '2', '1']);
    });
  });

  it('значки лестниц не заходят на названные помещения и стены', () => {
    const half = 9;
    const overlaps = building.floors.flatMap((f) => f.stairs.flatMap(([x, y]) => {
      const rooms = named(f).filter((r) => {
        const xs = r.polygon.map((p) => p[0]);
        const ys = r.polygon.map((p) => p[1]);
        return x + half > Math.min(...xs) && x - half < Math.max(...xs) && y + half > Math.min(...ys) && y - half < Math.max(...ys);
      });
      const walls = (f.walls ?? []).filter(([a, b]) => x + half > Math.min(a[0], b[0]) && x - half < Math.max(a[0], b[0]) && y + half > Math.min(a[1], b[1]) && y - half < Math.max(a[1], b[1]));
      return rooms.length + walls.length > 0 ? [{ floor: f.level, x, y, rooms: rooms.map(name), walls: walls.length }] : [];
    }));
    expect(overlaps).toEqual([]);
  });

  it('помещения не накладываются друг на друга', () => {
    const clashes = building.floors.flatMap((f) => {
      const boxes = f.rooms.map((r) => {
        const xs = r.polygon.map((p) => p[0]);
        const ys = r.polygon.map((p) => p[1]);
        return { room: r, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
      });
      return boxes.flatMap((a, i) => boxes.slice(i + 1).flatMap((b) => {
        // касание стенами (несколько единиц) допустимо, наложение площадью нет; у непрямоугольных помещений проверяются сами фигуры
        for (let x = Math.max(a.x0, b.x0) + 2.5; x < Math.min(a.x1, b.x1) - 2; x += 3) {
          for (let y = Math.max(a.y0, b.y0) + 2.5; y < Math.min(a.y1, b.y1) - 2; y += 3) {
            if (pointInPolygon([x, y], a.room.polygon) && pointInPolygon([x, y], b.room.polygon)) return [`${f.level}: ${name(a.room)} × ${name(b.room)}`];
          }
        }
        return [];
      }));
    });
    expect(clashes).toEqual([]);
  });
});
