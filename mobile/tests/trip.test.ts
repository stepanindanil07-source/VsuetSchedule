import { findRooms } from '../src/plan/rooms';
import { describeTrip, orderHits } from '../src/plan/trip';
import { twoFloors } from './support/plans';

const building = twoFloors.buildings[0];
const floor = (level: number) => building.floors.find((f) => f.level === level)!;
const room = (level: number, ref: string) => floor(level).rooms.find((r) => r.ref === ref)!;
const at = (level: number, ref: string) => ({ floor: floor(level), room: room(level, ref) });
const route = { points: [], length: 0 };

describe('выбор этажа для аудитории', () => {
  it('сначала этаж из первой цифры трёхзначного номера, затем этажи по порядку 1, 2, …, подвал последним', () => {
    expect(orderHits(findRooms(twoFloors, '201'), '201')[0].floor.level).toBe(2);
    expect(orderHits(findRooms(twoFloors, '7'), '7').map((h) => h.floor.level)).toEqual([2, -1]);
  });
});

describe('подсказка под планом', () => {
  const targets = findRooms(twoFloors, '201');

  it('пока место не отмечено', () => {
    expect(describeTrip(null, targets, null)).toMatch(/Нажмите на комнату/);
  });

  it('маршрут построен', () => {
    expect(describeTrip(at(2, '202'), targets, route)).toMatch(/^Маршрут от 202/);
  });

  it('вы на другом этаже: называет оба этажа и честно говорит, что маршрута между этажами ещё нет', () => {
    const text = describeTrip(at(1, '101'), targets, null);
    expect(text).toMatch(/1 этаж/);
    expect(text).toMatch(/2 этаж/);
    expect(text).toMatch(/между этажами/);
  });

  it('на том же этаже прохода нет', () => {
    expect(describeTrip(at(2, '202'), targets, null)).toMatch(/на этом этаже прохода нет/);
  });

  it('маршрут от входа в здание называется входом', () => {
    const entrance = { floor: floor(2), entrance: [10, 0] as const };
    expect(describeTrip(entrance, targets, route)).toMatch(/^Маршрут от входа\./);
    expect(describeTrip({ floor: floor(1), entrance: [10, 0] }, targets, null)).toMatch(/Вы отметили вход \(1 этаж\)/);
  });

  it('в часть этажа без прохода объясняет, откуда туда попасть', () => {
    expect(describeTrip(at(1, '101'), findRooms(twoFloors, '019'), null)).toMatch(/только со 2 этажа/);
  });
});
