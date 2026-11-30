import { areaOf, roomOptions, spotsOf, type RoomPlace } from '../src/plan/areas';
import { findRooms } from '../src/plan/rooms';
import { orderHits } from '../src/plan/search';
import type { PlanBuilding, PlanData } from '../src/plan/types';
import { campus } from './support/building';
import { annexed, lettered, room, withRooms } from './support/areas';

const placesOf = (plan: PlanData, ref: string): RoomPlace[] => orderHits(findRooms(plan, ref), ref).map((h) => ({ floor: h.floor, room: h.room }));
const options = (plan: PlanData, ref: string, subject?: string) => roomOptions(plan.buildings[0], placesOf(plan, ref), subject);
const brief = (plan: PlanData, ref: string, subject?: string) => options(plan, ref, subject)?.map((o) => [o.label, o.reason]);

describe('номер аудитории в разных местах', () => {
  it('на разных этажах это варианты; без мест они названы этажом и ничего не угадано', () => {
    expect(brief(campus, '7', 'История России')).toEqual([['3 этаж', null], ['−1 этаж', null]]);
  });

  it('на одном этаже, но далеко друг от друга, тоже варианты', () => {
    const far = withRooms(campus, 1, [room('55', 0, 260), room('55', 500, 260)]);
    expect(options(far, '55')).toHaveLength(2);
  });

  it('соседние двойники и единственная комната вариантов не дают', () => {
    const twins = withRooms(campus, 1, [room('55', 0, 260), room('55', 50, 260)]);
    expect(options(twins, '55')).toBeNull();
    expect(options(campus, '101')).toBeNull();
    expect(roomOptions(campus.buildings[0], [])).toBeNull();
  });

  it('соседние двойники остаются одним вариантом, если тот же номер есть ещё где-то', () => {
    const three = withRooms(campus, 1, [room('7', 0, 260), room('7', 50, 260)]);
    expect(spotsOf(placesOf(three, '7')).map((s) => s.length).sort()).toEqual([1, 1, 2]);
  });
});

describe('названия мест и подсказка по предмету', () => {
  const building: PlanBuilding = annexed.buildings[0];

  it('помещение относится к месту по этажу и по положению', () => {
    expect(placesOf(annexed, '7').map((p) => areaOf(building, p)?.name)).toEqual(['Дальний корпус', 'У столовой']);
    expect(areaOf(building, placesOf(annexed, '101')[0])).toBeNull();
  });

  it('вероятный вариант первый и объясняет, почему; регистр и «ё» не важны', () => {
    expect(brief(annexed, '7', 'ИСТОРИЯ России')).toEqual([['Дальний корпус, 3 этаж', 'по предмету «ИСТОРИЯ России»'], ['У столовой, −1 этаж', null]]);
    expect(brief(annexed, '7', 'Иностранный язык')).toEqual([['У столовой, −1 этаж', 'по предмету «Иностранный язык»'], ['Дальний корпус, 3 этаж', null]]);
    expect(brief(annexed, '7', 'Счетоводство')![0]).toEqual(['Дальний корпус, 3 этаж', 'по предмету «Счетоводство»']); // в правиле «Счётоводство»
  });

  it('незнакомый предмет или без предмета: порядок обычный, ничего не угадано', () => {
    const plain = [['Дальний корпус, 3 этаж', null], ['У столовой, −1 этаж', null]];
    expect(brief(annexed, '7', 'Математика')).toEqual([plain[0], plain[1]]);
    expect(brief(annexed, '7')).toEqual([plain[0], plain[1]]);
  });

  it('правило с перечнем номеров не действует на другие номера', () => {
    const other = withRooms(withRooms(annexed, 3, [room('9', 450, 60)]), -1, [room('9', 20, 60)]);
    expect(brief(other, '9', 'История России')!.every(([, reason]) => reason === null)).toBe(true);
  });

  it('два подходящих помещения в одном месте: не угадываем', () => {
    const doubled = withRooms(annexed, 2, [room('7', 450, 60)]);
    const twoLevels: PlanData = { ...doubled, buildings: [{ ...doubled.buildings[0], areas: doubled.buildings[0].areas!.map((a) => (a.name === 'Дальний корпус' ? { ...a, levels: [2, 3] } : a)) }] };
    expect(options(twoLevels, '7', 'История России')!.map((o) => o.reason)).toEqual([null, null, null]);
    const twins = withRooms(annexed, 3, [room('7', 440, 0)]);
    expect(options(twins, '7', 'История России')!.every((o) => o.reason === null)).toBe(true);
  });

  it('название помещения видно у варианта', () => {
    const titled = withRooms(campus, 2, [{ ...room('7', 0, 260), title: 'Отдел кадров' }]);
    expect(options(titled, '7')!.map((o) => o.title)).toEqual(['Отдел кадров', null, null]);
  });
});

describe('номера с припиской части («7и»)', () => {
  const found = (plan: PlanData, ref: string) => findRooms(plan, ref).map((h) => [h.floor.level, h.room.ref, h.wing]);

  it('это помещение той же части с тем же номером; другие помещения с этим номером не берутся', () => {
    expect(found(lettered, '7и')).toEqual([[-1, '7', 'У столовой']]);
    expect(found(lettered, '7 И')).toEqual([[-1, '7', 'У столовой']]);
    expect(findRooms(lettered, '7').map((h) => [h.floor.level, h.wing])).toEqual([[-1, undefined], [3, undefined]]);
  });

  it('номера, которого в части нет, не подставляются', () => {
    expect(found(lettered, '101и')).toEqual([]);
    expect(found(lettered, '7к')).toEqual([]);
    expect(found(lettered, 'и')).toEqual([]);
    expect(found(annexed, '7и')).toEqual([]); // у части приписки нет
  });

  it('если такой номер есть на плане сам, берётся он', () => {
    const own = withRooms(lettered, 2, [room('7и', 0, 260)]);
    expect(found(own, '7и')).toEqual([[2, '7и', undefined]]);
  });
});
