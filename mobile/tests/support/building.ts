import type { PlanData, PlanFloor, PlanRoom, Point } from '../../src/plan/types';

/**
 * Выдуманный корпус для проверок навигатора. На каждом этаже сверху ряд помещений, под ним коридор (y 150..250), снизу глухой блок.
 * Лестница Л1 (x 150) ходит по этажам 1–3, лестница Л2 (x 450) по этажам 1–2. На 2 этаже стена x = 300 делит коридор пополам.
 * На −1 этаж лестниц нет.
 */
const box = (ref: string, x0: number, x1: number, title?: string): PlanRoom => ({ ref, ...(title ? { title } : {}), polygon: [[x0, 0], [x1, 0], [x1, 150], [x0, 150]] });

const floor = (level: number, rooms: PlanRoom[], stairs: Point[], extra: Partial<PlanFloor> = {}): PlanFloor => ({
  id: `f${level}`, level, title: `${level < 0 ? '−' : ''}${Math.abs(level)} этаж`, width: 600, height: 400, corridors: [], stairs,
  rooms: [...rooms, { ref: '', polygon: [[0, 250], [600, 250], [600, 400], [0, 400]] }],
  outline: [[[0, 0], [600, 0], [600, 400], [0, 400]]], ...extra,
});

const s1: Point = [150, 200];
const s2: Point = [450, 200];

export const campus: PlanData = {
  provenance: 'тестовый план',
  buildings: [{
    id: 'main',
    name: 'Главный корпус',
    context: [[[0, 0], [600, 0], [600, 400], [0, 400]]],
    floors: [
      floor(-1, [box('7', 0, 100), box('', 500, 600, 'Столовая')], []),
      floor(1, [box('101', 0, 100), box('', 110, 190, 'Женский туалет'), box('', 200, 300, 'Библиотека'), box('102', 500, 600)], [s1, s2], { entrances: [[350, 0]] }),
      floor(2, [box('201', 0, 100), box('', 110, 190, 'Женский туалет'), box('217а', 200, 290, 'Деканат факультета УИТС'), box('202', 500, 600)], [s1, s2], { walls: [[[300, 0], [300, 250]]] }),
      floor(3, [box('301', 0, 100), box('7', 500, 600)], [s1]),
    ],
    stairs: [
      { id: 'Л1', stops: [{ level: 1, at: s1 }, { level: 2, at: s1 }, { level: 3, at: s1 }] },
      { id: 'Л2', stops: [{ level: 1, at: s2 }, { level: 2, at: s2 }] },
    ],
  }],
};
