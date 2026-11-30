import { pointInPolygon } from './rooms';
import type { PlanFloor, PlanRoom, Point, Spot } from './types';

/**
 * Проходимая сетка этажа, построенная из той же геометрии, что нарисована на экране: пол внутри контуров здания без помещений и без
 * полосы у внутренних стен. Поэтому маршрут не может пройти по тому, что на плане выглядит комнатой.
 */
const CELL = 4;
/** Клетка проходима, если ближайшая занятая клетка не ближе этого: линия маршрута не липнет к стенам. */
const MIN_GAP = 6;
/** Полуширина внутренней стены: клетки ближе к ней заняты. */
const WALL_HALF = 3;
/** Перед дверью проход должен начинаться не дальше этого. */
const REACH = 16;
/** Линия от двери выходит на середину прохода, но не дальше этого (в широком холле середина далеко). */
const STUB = 32;

export interface Grid {
  cell: number;
  /** Центры проходимых клеток. */
  points: Point[];
  /** Соседи каждой клетки по четырём сторонам (вправо, вниз, влево, вверх); −1, если соседа нет. */
  next: Int32Array;
  /** Расстояние от клетки до ближайшей стены или помещения (приближённое). */
  gap: Float32Array;
  /** Номер проходимой клетки по её столбцу и строке; −1, если клетка занята. */
  at(column: number, row: number): number;
  origin: Point;
}

/** Расстояние от точки до отрезка и ближайшая точка на нём. */
function closestOnSegment(p: Point, a: Point, b: Point): { point: Point; distance: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  const point: Point = [a[0] + t * dx, a[1] + t * dy];
  return { point, distance: Math.hypot(p[0] - point[0], p[1] - point[1]) };
}

const side = (a: Point, b: Point, c: Point): number => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
const crosses = (a: Point, b: Point, c: Point, d: Point): boolean => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

const hasStair = (floor: PlanFloor, room: PlanRoom): boolean => floor.stairs.some((s) => pointInPolygon(s, room.polygon));

/** Помещения, по которым ходить нельзя: всё, кроме безымянных блоков со значком лестницы (это лестничные клетки). */
const obstacles = (floor: PlanFloor): PlanRoom[] => floor.rooms.filter((r) => r.ref !== '' || r.title !== undefined || !hasStair(floor, r));

export function buildGrid(floor: PlanFloor): Grid {
  const outline = floor.outline ?? [];
  const all = outline.flat();
  const x0 = Math.floor(Math.min(...all.map((p) => p[0])) / CELL) * CELL;
  const y0 = Math.floor(Math.min(...all.map((p) => p[1])) / CELL) * CELL;
  const columns = Math.ceil((Math.max(...all.map((p) => p[0])) - x0) / CELL) + 1;
  const rows = Math.ceil((Math.max(...all.map((p) => p[1])) - y0) / CELL) + 1;
  const free = new Uint8Array(columns * rows);
  const centerX = (column: number): number => x0 + column * CELL + CELL / 2;
  const centerY = (row: number): number => y0 + row * CELL + CELL / 2;

  /** Заливка по строкам: клетки, центры которых лежат внутри фигур (чётно-нечётное правило, как при рисовании). */
  const fill = (loops: ReadonlyArray<readonly Point[]>, value: number): void => {
    for (let row = 0; row < rows; row++) {
      const y = centerY(row);
      const xs: number[] = [];
      for (const loop of loops) {
        for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
          const [xi, yi] = loop[i];
          const [xj, yj] = loop[j];
          if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
        }
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const from = Math.max(0, Math.ceil((xs[i] - x0) / CELL - 0.5));
        for (let column = from; column < columns && centerX(column) < xs[i + 1]; column++) free[row * columns + column] = value;
      }
    }
  };

  fill(outline, 1);
  for (const room of obstacles(floor)) fill([room.polygon], 0);
  for (const [a, b] of floor.walls ?? []) {
    const first = (v: number, base: number): number => Math.max(0, Math.floor((v - WALL_HALF - base) / CELL));
    for (let row = first(Math.min(a[1], b[1]), y0); row < rows && centerY(row) <= Math.max(a[1], b[1]) + WALL_HALF; row++) {
      for (let column = first(Math.min(a[0], b[0]), x0); column < columns && centerX(column) <= Math.max(a[0], b[0]) + WALL_HALF; column++) {
        if (closestOnSegment([centerX(column), centerY(row)], a, b).distance <= WALL_HALF) free[row * columns + column] = 0;
      }
    }
  }

  // расстояние до ближайшей занятой клетки: два прохода по сетке
  const distance = new Float32Array(columns * rows);
  for (let i = 0; i < distance.length; i++) distance[i] = free[i] ? 1e9 : 0;
  const diagonal = CELL * Math.SQRT2;
  const relax = (column: number, row: number, step: 1 | -1): void => {
    const i = row * columns + column;
    if (distance[i] === 0) return;
    const look = (dx: number, dy: number, length: number): void => {
      const c = column + dx;
      const r = row + dy;
      const value = c < 0 || r < 0 || c >= columns || r >= rows ? length : distance[r * columns + c] + length;
      if (value < distance[i]) distance[i] = value;
    };
    look(-step, 0, CELL);
    look(0, -step, CELL);
    look(-step, -step, diagonal);
    look(step, -step, diagonal);
  };
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) relax(column, row, 1);
  for (let row = rows - 1; row >= 0; row--) for (let column = columns - 1; column >= 0; column--) relax(column, row, -1);

  const ids = new Int32Array(columns * rows).fill(-1);
  const points: Point[] = [];
  const cells: number[] = [];
  for (let i = 0; i < ids.length; i++) {
    if (distance[i] < MIN_GAP) continue;
    ids[i] = points.length;
    cells.push(i);
    points.push([centerX(i % columns), centerY(Math.floor(i / columns))]);
  }
  const at = (column: number, row: number): number => (column < 0 || row < 0 || column >= columns || row >= rows ? -1 : ids[row * columns + column]);
  const next = new Int32Array(points.length * 4);
  const gap = new Float32Array(points.length);
  cells.forEach((i, id) => {
    const column = i % columns;
    const row = Math.floor(i / columns);
    next.set([at(column + 1, row), at(column, row + 1), at(column - 1, row), at(column, row - 1)], id * 4);
    gap[id] = distance[i];
  });
  return { cell: CELL, points, next, gap, at, origin: [x0, y0] };
}

/** Направления: вправо, вниз, влево, вверх (в том же порядке, что соседи в grid.next). */
export const HEADINGS: readonly Point[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** Ближайшая к точке проходимая клетка (для лестницы); −1, если рядом пола нет. */
export function nearestCell(grid: Grid, at: Point, radius = 24): number {
  let best = -1;
  let bestDistance = radius;
  const index = (v: number, base: number): number => Math.floor((v - base) / grid.cell);
  for (let row = index(at[1] - radius, grid.origin[1]); row <= index(at[1] + radius, grid.origin[1]); row++) {
    for (let column = index(at[0] - radius, grid.origin[0]); column <= index(at[0] + radius, grid.origin[0]); column++) {
      const node = grid.at(column, row);
      if (node === -1) continue;
      const distance = Math.hypot(grid.points[node][0] - at[0], grid.points[node][1] - at[1]);
      if (distance <= bestDistance) {
        best = node;
        bestDistance = distance;
      }
    }
  }
  return best;
}

export interface Terminal {
  /** Клетка в середине прохода напротив двери. */
  node: number;
  /** Точка на стене, из которой выходит линия (сдвинута вдоль стены на линию сетки). */
  door: Point;
  /** Направление от двери в проход: номер в порядке «вправо, вниз, влево, вверх». */
  heading: number;
}

/** Прямой выход от двери в проход в заданную сторону; null, если с этой стороны свободного пола нет. */
function leave(floor: PlanFloor, grid: Grid, others: readonly PlanRoom[], door: Point, heading: number): Terminal | null {
  const [ux, uy] = HEADINGS[heading];
  // дверь у самого угла может не иметь клетки точно напротив: пробуем чуть в стороне вдоль стены
  for (const shift of [0, grid.cell, -grid.cell, 2 * grid.cell, -2 * grid.cell]) {
    let node = -1;
    for (let d = grid.cell / 2; d <= STUB; d += grid.cell / 2) {
      const x = door[0] - uy * shift + ux * d;
      const y = door[1] + ux * shift + uy * d;
      const here = grid.at(Math.floor((x - grid.origin[0]) / grid.cell), Math.floor((y - grid.origin[1]) / grid.cell));
      if (here === -1) {
        if (node !== -1 || d > REACH) break;
      } else if (node === -1 || grid.gap[here] > grid.gap[node]) {
        node = here;
      }
    }
    if (node === -1) continue;
    const cell = grid.points[node];
    const snapped: Point = ux !== 0 ? [door[0], cell[1]] : [cell[0], door[1]];
    const behind: Point = [snapped[0] - ux, snapped[1] - uy];
    if ((floor.walls ?? []).some(([a, b]) => crosses(behind, cell, a, b))) continue;
    const length = Math.hypot(cell[0] - snapped[0], cell[1] - snapped[1]);
    const blocked = others.some((r) => {
      for (let d = 1; d < length; d += 2) if (pointInPolygon([snapped[0] + ux * d, snapped[1] + uy * d], r.polygon)) return true;
      return false;
    });
    if (!blocked) return { node, door: snapped, heading };
  }
  return null;
}

/**
 * Направление от точки на внешней стене внутрь здания. Пол должен быть и прямо по этому направлению, и по обе стороны от него:
 * направления вдоль самой стены так не проходят.
 */
export function inwardHeading(floor: PlanFloor, [x, y]: Point): number {
  const onFloor = (p: Point): boolean => (floor.outline ?? []).filter((loop) => pointInPolygon(p, loop)).length % 2 === 1;
  const found = HEADINGS.findIndex(([dx, dy]) => [-4, 0, 4].every((s) => onFloor([x + dx * 8 - dy * s, y + dy * 8 + dx * s])));
  return found === -1 ? 1 : found;
}

/** Сторона помещения, на которой лежит дверь, и направление от неё наружу. */
function outward(room: PlanRoom, door: Point): number {
  let near = { distance: Infinity, edge: 0, point: door };
  room.polygon.forEach((a, i) => {
    const candidate = closestOnSegment(door, a, room.polygon[(i + 1) % room.polygon.length]);
    if (candidate.distance < near.distance) near = { ...candidate, edge: i };
  });
  const a = room.polygon[near.edge];
  const b = room.polygon[(near.edge + 1) % room.polygon.length];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let nx = -(b[1] - a[1]) / length;
  let ny = (b[0] - a[0]) / length;
  if (pointInPolygon([near.point[0] + nx, near.point[1] + ny], room.polygon)) [nx, ny] = [-nx, -ny];
  return Math.abs(nx) >= Math.abs(ny) ? (nx > 0 ? 0 : 2) : ny > 0 ? 1 : 3;
}

/**
 * Откуда можно начать или где закончить маршрут: заданные двери помещения; если их нет, середины его сторон (или четверти, если
 * середина занята); для входа в здание сама его точка. Пустой список: с этажа сюда не попасть.
 */
export function terminals(floor: PlanFloor, grid: Grid, place: PlanRoom | Spot): Terminal[] {
  const found: Terminal[] = [];
  const add = (terminal: Terminal | null): boolean => {
    if (terminal !== null) found.push(terminal);
    return terminal !== null;
  };
  if ('at' in place) {
    add(leave(floor, grid, obstacles(floor), place.at, inwardHeading(floor, place.at)));
    return found;
  }
  const others = obstacles(floor).filter((r) => r !== place);
  if (place.doors !== undefined && place.doors.length > 0) {
    for (const door of place.doors) add(leave(floor, grid, others, door, outward(place, door)));
    return found;
  }
  place.polygon.forEach((a, i) => {
    const b = place.polygon[(i + 1) % place.polygon.length];
    [0.5, 0.25, 0.75].some((t) => {
      const door: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      return add(leave(floor, grid, others, door, outward(place, door)));
    });
  });
  return found;
}
