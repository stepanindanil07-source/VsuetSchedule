import { buildGrid, terminals, type Grid, type Terminal } from './grid';
import { centroid } from './rooms';
import type { PlanFloor, PlanRoom, Point, Spot } from './types';

/**
 * Маршрут по этажу. Два вида данных:
 *  1. есть контур здания (floor.outline): сетка проходимого пола строится из нарисованной геометрии (src/plan/grid.ts); путь идёт
 *     от двери до двери по горизонтали и вертикали, держится середины прохода, избегает лишних поворотов и не заходит в помещения;
 *  2. контура нет (демо-план): оси коридоров (floor.corridors) режутся на узлы с шагом STEP, перекрёстки склеиваются.
 * Длины в единицах плана: масштаба в метрах у плана нет, метры не показываются.
 */
const STEP = 18;
const JOIN = 14;

/** Расстояние до стен, начиная с которого путь не «дорожает»: ближе к краю идти невыгоднее, чем серединой. */
const COMFORT = 24;
const EDGE_COST = 2;
/** Цена поворота в единицах плана. */
const TURN_COST = 24;

interface AxisGraph {
  kind: 'axes';
  nodes: Point[];
  edges: Array<Array<{ to: number; length: number }>>;
}

export type Graph = AxisGraph | { kind: 'grid'; grid: Grid };

const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function buildGraph(floor: PlanFloor): Graph {
  return floor.outline !== undefined && floor.outline.length > 0 ? { kind: 'grid', grid: buildGrid(floor) } : buildAxisGraph(floor);
}

function buildAxisGraph(floor: PlanFloor): AxisGraph {
  const nodes: Point[] = [];
  const edges: AxisGraph['edges'] = [];
  const link = (a: number, b: number): void => {
    const length = dist(nodes[a], nodes[b]);
    edges[a].push({ to: b, length });
    edges[b].push({ to: a, length });
  };
  const add = (p: Point): number => {
    nodes.push(p);
    edges.push([]);
    return nodes.length - 1;
  };

  for (const corridor of floor.corridors) {
    let previous: number | null = null;
    for (let s = 0; s < corridor.length - 1; s++) {
      const [a, b] = [corridor[s], corridor[s + 1]];
      const steps = Math.max(1, Math.ceil(dist(a, b) / STEP));
      for (let k = s === 0 ? 0 : 1; k <= steps; k++) {
        const t = k / steps;
        const id = add([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        if (previous !== null) link(previous, id);
        previous = id;
      }
    }
  }
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      if (dist(nodes[i], nodes[j]) < JOIN && !edges[i].some((e) => e.to === j)) link(i, j);
    }
  }
  return { kind: 'axes', nodes, edges };
}

/** Очередь с приоритетом (двоичная куча). */
class Queue {
  private readonly items: Array<[number, number]> = [];

  push(priority: number, value: number): void {
    const items = this.items;
    items.push([priority, value]);
    for (let i = items.length - 1; i > 0; ) {
      const parent = (i - 1) >> 1;
      if (items[parent][0] <= items[i][0]) break;
      [items[parent], items[i]] = [items[i], items[parent]];
      i = parent;
    }
  }

  pop(): [number, number] | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (last !== undefined && items.length > 0) {
      items[0] = last;
      for (let i = 0; ; ) {
        let small = i;
        for (const child of [2 * i + 1, 2 * i + 2]) if (child < items.length && items[child][0] < items[small][0]) small = child;
        if (small === i) break;
        [items[small], items[i]] = [items[i], items[small]];
        i = small;
      }
    }
    return top;
  }
}

export interface Route {
  /** Ломаная от двери начального места до двери нужной комнаты (без контура: между центрами комнат). */
  points: Point[];
  /** Длина в единицах плана. */
  length: number;
}

function finish(points: Point[]): Route {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += dist(points[i - 1], points[i]);
  return { points, length };
}

/** Убирает промежуточные точки на прямых участках. */
export function corners(path: Point[]): Point[] {
  return path.filter((p, i) => {
    if (i === 0 || i === path.length - 1) return true;
    const [a, b] = [path[i - 1], path[i + 1]];
    return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-6;
  });
}

/** Начало или конец поиска: клетка одной из сеток. */
export interface Port {
  layer: number;
  node: number;
  /** Направление от двери в проход (как в grid.next); null, если подходить можно с любой стороны (лестница). */
  heading: number | null;
  /** Длина прямого отрезка от клетки до самой двери. */
  stub: number;
  /** Номер, по которому вызывающий узнаёт своё начало или цель. */
  tag: number;
}

/** Переход между сетками (по лестнице). */
export interface Jump {
  from: { layer: number; node: number };
  to: { layer: number; node: number };
  cost: number;
  tag: number;
}

export interface Found {
  start: Port;
  goal: Port;
  /** Участки пути по порядку: клетки одной сетки и переход, которым участок кончается (null у последнего). */
  pieces: Array<{ layer: number; cells: number[]; jump: number | null }>;
}

/** Направление «любое»: после лестницы поворот в любую сторону ничего не стоит. */
const ANY = 4;

/**
 * Дейкстра по клеткам одной или нескольких сеток от любого из начал до ближайшей из целей. Состояние это клетка и направление, с
 * которого в неё пришли, чтобы учитывать повороты.
 */
export function search(grids: readonly Grid[], starts: readonly Port[], goals: readonly Port[], jumps: readonly Jump[] = []): Found | null {
  if (starts.length === 0 || goals.length === 0) return null;
  const offsets: number[] = [];
  let total = 0;
  for (const grid of grids) {
    offsets.push(total);
    total += grid.points.length;
  }
  const global = (layer: number, node: number): number => offsets[layer] + node;
  const group = <T>(items: readonly T[], key: (item: T) => number): Map<number, T[]> => {
    const out = new Map<number, T[]>();
    for (const item of items) out.set(key(item), [...(out.get(key(item)) ?? []), item]);
    return out;
  };
  const ends = group(goals, (g) => global(g.layer, g.node));
  const exits = group(jumps, (j) => global(j.from.layer, j.from.node));

  const best = new Float64Array(total * 5).fill(Infinity);
  const previous = new Int32Array(total * 5).fill(-1);
  const via = new Int32Array(total * 5).fill(-1);
  const queue = new Queue();
  const roots = new Map<number, Port>();
  for (const start of starts) {
    const state = global(start.layer, start.node) * 5 + (start.heading ?? ANY);
    if (start.stub < best[state]) {
      best[state] = start.stub;
      roots.set(state, start);
      queue.push(start.stub, state);
    }
  }
  const relax = (target: number, value: number, from: number, jump: number): void => {
    if (value >= best[target]) return;
    best[target] = value;
    previous[target] = from;
    via[target] = jump;
    queue.push(value, target);
  };

  let found: { total: number; state: number; goal: Port } | null = null;
  for (let item = queue.pop(); item !== undefined; item = queue.pop()) {
    const [cost, state] = item;
    if (found !== null && cost >= found.total) break;
    if (cost > best[state]) continue;
    const at = Math.floor(state / 5);
    const heading = state % 5;
    for (const goal of ends.get(at) ?? []) {
      // к двери подходят в направлении, обратном выходу из неё
      const turn = goal.heading === null || heading === ANY || heading === (goal.heading + 2) % 4 ? 0 : TURN_COST;
      const sum: number = cost + goal.stub + turn;
      if (found === null || sum < found.total) found = { total: sum, state, goal };
    }
    let layer = offsets.length - 1;
    while (offsets[layer] > at) layer--;
    const grid = grids[layer];
    const node = at - offsets[layer];
    for (let direction = 0; direction < 4; direction++) {
      const neighbour = grid.next[node * 4 + direction];
      if (neighbour === -1) continue;
      const crowding = Math.max(0, (COMFORT - grid.gap[neighbour]) / COMFORT);
      const value = cost + grid.cell * (1 + EDGE_COST * crowding) + (heading === ANY || heading === direction ? 0 : TURN_COST);
      relax(global(layer, neighbour) * 5 + direction, value, state, -1);
    }
    for (const jump of exits.get(at) ?? []) relax(global(jump.to.layer, jump.to.node) * 5 + ANY, cost + jump.cost, state, jump.tag);
  }
  if (found === null) return null;

  const chain: number[] = [];
  for (let s = found.state; s !== -1; s = previous[s]) chain.push(s);
  chain.reverse();
  const pieces: Found['pieces'] = [];
  for (const s of chain) {
    const at = Math.floor(s / 5);
    let layer = offsets.length - 1;
    while (offsets[layer] > at) layer--;
    if (pieces.length === 0 || via[s] !== -1) {
      if (pieces.length > 0) pieces[pieces.length - 1].jump = via[s];
      pieces.push({ layer, cells: [], jump: null });
    }
    pieces[pieces.length - 1].cells.push(at - offsets[layer]);
  }
  return { start: roots.get(chain[0])!, goal: found.goal, pieces };
}

/** Начала или цели поиска для двери, найденной на этаже. */
export const port = (grid: Grid, terminal: Terminal, layer: number, tag: number): Port => ({
  layer,
  node: terminal.node,
  heading: terminal.heading,
  stub: dist(terminal.door, grid.points[terminal.node]),
  tag,
});

/** Путь по сетке одного этажа: прямой выход от двери в проход, путь по клеткам и прямой заход к двери. */
function gridRoute(floor: PlanFloor, grid: Grid, from: PlanRoom | Spot, to: PlanRoom): Route | null {
  const starts = terminals(floor, grid, from);
  const goals = terminals(floor, grid, to);
  const found = search([grid], starts.map((t, i) => port(grid, t, 0, i)), goals.map((t, i) => port(grid, t, 0, i)));
  if (found === null) return null;
  const cells = found.pieces[0].cells.map((node) => grid.points[node]);
  return finish(corners([starts[found.start.tag].door, ...cells, goals[found.goal.tag].door]));
}

/** Расстояние от точки до границы многоугольника. */
function distanceToPolygon(p: Point, polygon: readonly Point[]): number {
  let best = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
    best = Math.min(best, Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)));
  }
  return best;
}

/** Узел оси коридора, через который входят в комнату: ближайший к её границе; при равенстве ближайший к центру. */
function doorNode(graph: AxisGraph, room: PlanRoom): number {
  const c = centroid(room.polygon);
  let best = -1;
  let bestScore = Infinity;
  graph.nodes.forEach((n, i) => {
    const score = distanceToPolygon(n, room.polygon) * 4 + dist(n, c) * 0.1;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

function axisRoute(graph: AxisGraph, from: PlanRoom | Spot, to: PlanRoom): Route | null {
  if (graph.nodes.length === 0 || 'at' in from) return null;
  const start = doorNode(graph, from);
  const goal = doorNode(graph, to);
  const best = new Array<number>(graph.nodes.length).fill(Infinity);
  const previous = new Array<number>(graph.nodes.length).fill(-1);
  const queue = new Queue();
  best[start] = 0;
  queue.push(0, start);
  for (let item = queue.pop(); item !== undefined; item = queue.pop()) {
    const [cost, current] = item;
    if (cost > best[current]) continue;
    if (current === goal) break;
    for (const { to: next, length } of graph.edges[current]) {
      if (cost + length < best[next]) {
        best[next] = cost + length;
        previous[next] = current;
        queue.push(best[next], next);
      }
    }
  }
  if (best[goal] === Infinity) return null;
  const path: Point[] = [];
  for (let at = goal; at !== -1; at = previous[at]) path.push(graph.nodes[at]);
  path.reverse();
  return finish([centroid(from.polygon), ...path, centroid(to.polygon)]);
}

/** Путь на одном этаже от комнаты или входа до комнаты по проходимым местам; null, если пути на этом этаже нет. */
export function routeBetween(floor: PlanFloor, from: PlanRoom | Spot, to: PlanRoom, graph: Graph = buildGraph(floor)): Route | null {
  return graph.kind === 'grid' ? gridRoute(floor, graph.grid, from, to) : axisRoute(graph, from, to);
}
