import { pointInPolygon } from '../src/plan/rooms';
import { buildGraph, routeBetween, type Route } from '../src/plan/routing';
import type { PlanFloor, PlanRoom, Point } from '../src/plan/types';

const box = (ref: string, x0: number, y0: number, x1: number, y1: number): PlanRoom => ({ ref, polygon: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });

const floorOf = (rooms: PlanRoom[], extra: Partial<PlanFloor> = {}): PlanFloor => ({
  id: 't', level: 1, title: 'тест', width: 600, height: 400, rooms, corridors: [], stairs: [],
  outline: [[[0, 0], [600, 0], [600, 400], [0, 400]]], ...extra,
});

/** Точки ломаной через каждую единицу длины. */
function samples(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (let i = 1; i < points.length; i++) {
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let k = 0; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}

/** Помещения, внутрь которых (глубже единицы от края) заходит маршрут: ни чужие, ни начальное, ни конечное. */
function intruded(floor: PlanFloor, route: Route): string[] {
  const deep = (p: Point, r: PlanRoom): boolean => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => pointInPolygon([p[0] + dx, p[1] + dy], r.polygon));
  const found = new Set<string>();
  for (const p of samples(route.points)) {
    for (const r of floor.rooms) if (deep(p, r)) found.add(r.ref || r.title || 'блок');
  }
  return [...found];
}

/** Точка у нужной двери: конец линии может сдвигаться вдоль стены на шаг сетки. */
const near = (actual: Point, expected: Point): void => {
  expect(Math.hypot(actual[0] - expected[0], actual[1] - expected[1])).toBeLessThanOrEqual(3);
};

const route = (floor: PlanFloor, a: string, b: string): Route | null => {
  const room = (ref: string): PlanRoom => floor.rooms.find((r) => r.ref === ref)!;
  return routeBetween(floor, room(a), room(b), buildGraph(floor));
};

describe('маршрут по геометрии этажа (есть контур)', () => {
  // два ряда комнат, между ними коридор шириной 20
  const rows = floorOf([
    ...[0, 1, 2, 3, 4, 5].map((i) => box(`1${i}`, i * 100, 0, i * 100 + 100, 180)),
    ...[0, 1, 2, 3, 4, 5].map((i) => box(`2${i}`, i * 100, 200, i * 100 + 100, 400)),
  ]);

  it('идёт по коридору и не заходит в чужие комнаты', () => {
    for (const [a, b] of [['10', '25'], ['11', '23'], ['20', '15'], ['13', '14'], ['12', '22']] as const) {
      const r = route(rows, a, b);
      expect(r).not.toBeNull();
      expect({ a, b, through: intruded(rows, r!) }).toEqual({ a, b, through: [] });
    }
  });

  it('без заданных дверей ведёт от середины стороны, перед которой есть пол', () => {
    const r = route(rows, '10', '25')!;
    near(r.points[0], [50, 180]);
    near(r.points[r.points.length - 1], [550, 200]);
  });

  it('идёт только по горизонтали и вертикали, к двери подходит прямо из середины прохода', () => {
    const r = route(rows, '10', '25')!;
    for (let i = 1; i < r.points.length; i++) {
      const [[ax, ay], [bx, by]] = [r.points[i - 1], r.points[i]];
      expect(Math.abs(ax - bx) < 1e-6 || Math.abs(ay - by) < 1e-6).toBe(true);
    }
    const [first, second] = r.points;
    expect(first[0]).toBe(second[0]); // от двери прямо в коридор
    expect(second[1] - first[1]).toBeGreaterThanOrEqual(6);
    const [before, last] = r.points.slice(-2);
    expect(before[0]).toBe(last[0]);
    expect(last[1] - before[1]).toBeGreaterThanOrEqual(6);
  });

  it('держится середины коридора, а не краёв комнат', () => {
    const wide = floorOf([box('1', 0, 0, 100, 150), box('2', 500, 0, 600, 150), box('3', 0, 210, 600, 400), box('4', 100, 0, 500, 150)]);
    const r = route(wide, '1', '2')!;
    const inCorridor = samples(r.points).filter((p) => p[0] > 120 && p[0] < 480);
    expect(inCorridor.length).toBeGreaterThan(100);
    for (const [, y] of inCorridor) expect(Math.abs(y - 180)).toBeLessThanOrEqual(10);
  });

  it('проходит через узкий проход шириной 17', () => {
    const narrow = floorOf([
      box('1', 0, 0, 600, 150),
      box('2', 0, 170, 300, 250),
      box('3', 317, 170, 600, 250),
      box('4', 0, 270, 600, 400),
      box('5', 0, 150, 60, 170),
      box('6', 540, 250, 600, 270),
    ]);
    const r = route(narrow, '5', '6');
    expect(r).not.toBeNull();
    expect(intruded(narrow, r!)).toEqual([]);
  });

  it('стену обходит и не входит в комнату сквозь неё', () => {
    // комната 2 стоит у стены x=300: слева от стены коридор, войти в неё можно только справа и снизу
    const walled = floorOf([box('1', 0, 0, 100, 100), box('2', 300, 0, 360, 200), box('3', 0, 300, 600, 400)], {
      walls: [[[300, 0], [300, 260]]],
    });
    const r = route(walled, '1', '2')!;
    expect(r).not.toBeNull();
    const crossing = samples(r.points).filter((p) => Math.abs(p[0] - 300) < 1 && p[1] < 259);
    expect(crossing).toEqual([]);
  });

  it('блок без названия со значком лестницы проходим, без значка нет', () => {
    const parts = (stairs: Point[]) => floorOf([box('1', 0, 0, 100, 400), box('', 280, 0, 320, 400), box('2', 500, 0, 600, 400)], { stairs });
    expect(route(parts([[300, 200]]), '1', '2')).not.toBeNull();
    expect(route(parts([]), '1', '2')).toBeNull();
  });

  describe('двери', () => {
    // комната «цель» выходит в проход и слева (x=200), и снизу (y=200); начало внизу слева
    const corner = (doors?: Point[]) =>
      floorOf([box('нач', 0, 220, 120, 400), { ...box('цель', 200, 80, 400, 200), ...(doors ? { doors } : {}) }, box('верх', 220, 0, 600, 80), box('право', 400, 80, 600, 200), box('низ', 140, 220, 600, 400)]);

    it('ведёт к заданной двери, даже если до другой стороны ближе', () => {
      const r = route(corner([[300, 200]]), 'нач', 'цель')!;
      near(r.points[r.points.length - 1], [300, 200]);
      expect(intruded(corner([[300, 200]]), r)).toEqual([]);
      const left = route(corner([[200, 120]]), 'нач', 'цель')!;
      near(left.points[left.points.length - 1], [200, 120]);
    });

    it('из двух дверей выбирает ближнюю', () => {
      const r = route(corner([[390, 200], [200, 180]]), 'нач', 'цель')!;
      near(r.points[r.points.length - 1], [200, 180]);
    });

    it('начало тоже у двери комнаты', () => {
      const f = floorOf([{ ...box('1', 0, 0, 100, 180), doors: [[20, 180]] }, { ...box('2', 500, 0, 600, 180), doors: [[580, 180]] }, box('3', 0, 220, 600, 400)]);
      const r = route(f, '1', '2')!;
      near(r.points[0], [20, 180]);
      near(r.points[r.points.length - 1], [580, 180]);
      expect(intruded(f, r)).toEqual([]);
    });

    it('маршрут можно начать от входа в здание', () => {
      const f = floorOf([box('3', 0, 0, 250, 400), { ...box('2', 350, 300, 600, 400), doors: [[450, 300]] }], { entrances: [[300, 0]] });
      const r = routeBetween(f, { at: [300, 0] }, f.rooms[1], buildGraph(f))!;
      near(r.points[0], [300, 0]);
      near(r.points[r.points.length - 1], [450, 300]);
      expect(intruded(f, r)).toEqual([]);

    });
  });

  it('от входа маршрут идёт сначала прямо внутрь здания, а не вдоль внешней стены', () => {
    for (const target of [{ ...box('2', 500, 0, 600, 60), doors: [[500, 8]] }, { ...box('2', 0, 0, 100, 60), doors: [[100, 8]] }] as PlanRoom[]) {
      const f = floorOf([box('3', 0, 150, 600, 400), target], { entrances: [[300, 0]] });
      const r = routeBetween(f, { at: [300, 0] }, f.rooms[1], buildGraph(f))!;
      expect(r.points[0][1]).toBe(0);
      expect(r.points[1][0]).toBe(r.points[0][0]);
      expect(r.points[1][1]).toBeGreaterThanOrEqual(6);
    }
  });

  it('между не связанными частями этажа пути нет', () => {
    const apart = floorOf([box('1', 0, 0, 100, 100), box('2', 400, 0, 500, 100)], {
      outline: [[[0, 0], [200, 0], [200, 200], [0, 200]], [[300, 0], [600, 0], [600, 200], [300, 200]]],
    });
    expect(route(apart, '1', '2')).toBeNull();
  });

  it('в комнату без свободного места рядом пути нет', () => {
    const sealed = floorOf([box('1', 0, 0, 100, 100), box('2', 300, 100, 340, 140), box('', 260, 60, 380, 100), box('', 260, 140, 380, 180), box('', 260, 100, 300, 140), box('', 340, 100, 380, 140)]);
    expect(route(sealed, '1', '2')).toBeNull();
  });
});
