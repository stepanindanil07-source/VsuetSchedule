import { instruction, planTrip, type Endpoint, type Trip } from '../src/plan/navigate';
import type { Point } from '../src/plan/types';
import { campus } from './support/building';

const building = campus.buildings[0];
const floor = (level: number) => building.floors.find((f) => f.level === level)!;
/** Место по этажу и номеру или названию. */
const at = (level: number, name: string): Endpoint => ({ floor: floor(level), room: floor(level).rooms.find((r) => r.ref === name || r.title === name)! });
const entrance: Endpoint = { floor: floor(1), entrance: floor(1).entrances![0] };
const trip = (from: Endpoint, ...to: Endpoint[]): Trip | null => planTrip(building, [from], to);
/** Кратко: этажи этапов и лестницы между ними. */
const shape = (t: Trip) => t.legs.map((l) => (l.end.kind === 'stair' ? `${l.floor.level}:${l.end.stair.id}→${l.end.to.level}` : `${l.floor.level}:финиш`));
const close = (a: Point, b: Point) => expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThanOrEqual(12);

describe('маршрут по этажам', () => {
  it('на одном этаже один этап', () => {
    expect(shape(trip(at(1, '101'), at(1, '102'))!)).toEqual(['1:финиш']);
  });

  it('через несколько этажей по одной лестнице это один переход', () => {
    expect(shape(trip(at(1, '101'), at(3, '301'))!)).toEqual(['1:Л1→3', '3:финиш']);
  });

  it('берётся лестница, с которой короче весь путь', () => {
    expect(shape(trip(at(1, '102'), at(2, '202'))!)).toEqual(['1:Л2→2', '2:финиш']);
    expect(shape(trip(at(1, '101'), at(2, '201'))!)).toEqual(['1:Л1→2', '2:финиш']);
  });

  it('лестницу без выхода на нужный этаж не предлагает', () => {
    expect(shape(trip(at(1, '102'), at(3, '301'))!)).toEqual(['1:Л1→3', '3:финиш']);
  });

  it('части этажа без прохода соединяет через другой этаж', () => {
    expect(shape(trip(at(2, '201'), at(2, '202'))!)).toEqual(['2:Л1→1', '1:Л2→2', '2:финиш']);
  });

  it('этап кончается у лестницы, а следующий начинается у неё же на другом этаже; линия идёт от места до места', () => {
    const t = trip(entrance, at(2, '217а'))!;
    const [first, second] = t.legs;
    close(first.points[0], [350, 0]);
    close(first.points[first.points.length - 1], [150, 200]);
    close(second.points[0], [150, 200]);
    close(second.points[second.points.length - 1], [245, 150]);
    for (const leg of t.legs) {
      for (let i = 1; i < leg.points.length; i++) {
        const [[ax, ay], [bx, by]] = [leg.points[i - 1], leg.points[i]];
        expect(Math.abs(ax - bx) < 1e-6 || Math.abs(ay - by) < 1e-6).toBe(true);
      }
    }
  });

  it('из нескольких целей выбирает ближайшую', () => {
    const t = trip(at(1, '101'), at(2, 'Женский туалет'), at(1, 'Женский туалет'))!;
    expect(shape(t)).toEqual(['1:финиш']);
    expect(t.target.floor.level).toBe(1);
  });

  it('из нескольких начал выбирает ближайшее', () => {
    const t = planTrip(building, [at(3, '301'), at(1, '102')], [at(1, '101')])!;
    expect(t.start.floor.level).toBe(1);
  });

  it('когда прохода нет совсем, маршрута нет', () => {
    expect(trip(at(1, '101'), at(-1, '7'))).toBeNull();
  });

  it('если начало и цель это одно место, этапов нет', () => {
    expect(trip(at(1, '101'), at(1, '101'))!.legs).toEqual([]);
    expect(trip(entrance, entrance)!.legs).toEqual([]);
  });

  it('план без контуров (демо): маршрут по осям коридоров на одном этаже', () => {
    const { DEMO_PLAN } = require('../src/plan/demoMainFloor1');
    const demo = DEMO_PLAN.buildings[0];
    const room = (ref: string) => ({ floor: demo.floors[0], room: demo.floors[0].rooms.find((r: { ref: string }) => r.ref === ref) });
    expect(planTrip(demo, [room('105')], [room('151')])!.legs).toHaveLength(1);
  });
});

describe('подсказка этапа', () => {
  const texts = (from: Endpoint, to: Endpoint) => trip(from, to)!.legs.map(instruction);

  it('подъём, спуск и прибытие', () => {
    expect(texts(at(1, '101'), at(3, '301'))).toEqual(['Дойдите до лестницы и поднимитесь на 3 этаж', 'Дойдите до аудитории 301']);
    expect(texts(at(3, '301'), at(1, '101'))[0]).toBe('Дойдите до лестницы и спуститесь на 1 этаж');
  });

  it('помещение без номера, с номером и названием, выход', () => {
    expect(texts(at(1, '101'), at(1, 'Библиотека'))).toEqual(['Идите по линии: Библиотека']);
    expect(texts(at(2, '201'), at(2, '217а'))).toEqual(['Дойдите до аудитории 217а (Деканат факультета УИТС)']);
    expect(texts(at(1, '101'), entrance)).toEqual(['Дойдите до выхода']);
  });
});
