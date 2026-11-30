import { buildIndex, deaneryRef, entryForPlace, entryForRef, orderHits, searchPlaces } from '../src/plan/search';
import { findRooms } from '../src/plan/rooms';
import type { PlanData, PlanRoom } from '../src/plan/types';
import { campus } from './support/building';
import { lettered } from './support/areas';

const extra = (ref: string, x: number, title?: string): PlanRoom => ({ ref, ...(title ? { title } : {}), polygon: [[x, 260], [x + 40, 260], [x + 40, 300], [x, 300]] });
const base = campus.buildings[0];
const plan: PlanData = {
  ...campus,
  buildings: [{
    ...base,
    floors: base.floors.map((f) =>
      f.level === 3 ? { ...f, rooms: [...f.rooms, extra('108а', 0), extra('', 50, 'Большой актовый зал (БАЗ)'), extra('302', 100)] }
        : f.level === 2 ? { ...f, entrances: [[350, 0] as const] } : f),
  }],
};
const index = buildIndex(plan.buildings[0]);
const labels = (query: string) => searchPlaces(index, query).map((e) => `${e.label} | ${e.detail}`);

describe('кабинет своего деканата', () => {
  const faculties: PlanData = { ...campus, buildings: [{ ...campus.buildings[0], deaneries: { uits: 'Деканат факультета УИТС', tf: 'Нет такого помещения' } }] };

  it('находится по факультету', () => {
    expect(deaneryRef(faculties, 'uits')).toBe('217а');
  });

  it('нет факультета, соответствия или помещения: null', () => {
    for (const unit of [undefined, 'itf', 'tf']) expect(deaneryRef(faculties, unit)).toBeNull();
    expect(deaneryRef(campus, 'uits')).toBeNull();
  });
});

describe('номер с припиской части', () => {
  const places = (query: string) => searchPlaces(buildIndex(lettered.buildings[0]), query).map((e) => `${e.label} | ${e.detail}`);

  it('«7и» и «7 и» находят только аудиторию этой части', () => {
    expect(places('7и')).toEqual(['Аудитория 7 | −1 этаж · У столовой']);
    expect(places('7 и')).toEqual(['Аудитория 7 | −1 этаж · У столовой']);
    expect(places('101и')).toEqual([]);
    expect(places('7')).toHaveLength(2);
  });
});

describe('деканат по слову «деканат»', () => {
  const faculties: PlanData = {
    ...campus,
    buildings: [{
      ...campus.buildings[0],
      floors: campus.buildings[0].floors.map((f) => (f.level === 3 ? { ...f, rooms: [...f.rooms, extra('314', 0, 'Технологический факультет')] } : f)),
      deaneries: { uits: 'Деканат факультета УИТС', tf: 'Технологический факультет' },
    }],
  };
  const found = (query: string) => searchPlaces(buildIndex(faculties.buildings[0]), query).map((e) => `${e.label} | ${e.detail}`);

  it('находит и помещение, в названии которого этого слова нет, и говорит, что это деканат', () => {
    expect(found('деканат')).toEqual(['Деканат факультета УИТС | 217а · 2 этаж', 'Технологический факультет | деканат · 314 · 3 этаж']);
    expect(found('деканат тех')).toEqual(['Технологический факультет | деканат · 314 · 3 этаж']);
  });
});

describe('поиск мест', () => {
  it('по названию, слова в любом порядке и неполные', () => {
    for (const query of ['деканат уитс', 'уитс деканат', 'ДЕКАН УИ']) {
      expect(labels(query)[0]).toBe('Деканат факультета УИТС | 217а · 2 этаж');
    }
    expect(labels('баз')[0]).toMatch(/^Большой актовый зал \(БАЗ\)/);
    expect(labels('библиотека')[0]).toBe('Библиотека | 1 этаж');
  });

  it('по номеру, с припиской и латинской буквой', () => {
    expect(labels('ауд. 108a')[0]).toBe('Аудитория 108а | 3 этаж'); // латинская a
    expect(labels('108 а')[0]).toBe('Аудитория 108а | 3 этаж');
    expect(labels('301 аудитория')[0]).toBe('Аудитория 301 | 3 этаж');
    expect(labels('30')).toEqual(['Аудитория 301 | 3 этаж', 'Аудитория 302 | 3 этаж']);
    expect(labels('217а')[0]).toBe('Деканат факультета УИТС | 217а · 2 этаж');
  });

  it('номера по начатому набору идут по порядку, а не как лежат в плане', () => {
    const shuffled = buildIndex({ ...plan.buildings[0], floors: plan.buildings[0].floors.map((f) => (f.level === 3 ? { ...f, rooms: [extra('309', 150), extra('304', 200), ...f.rooms] } : f)) });
    expect(searchPlaces(shuffled, '30').map((e) => e.label.replace('Аудитория ', ''))).toEqual(['301', '302', '304', '309']);
  });

  it('одинаковые номера на разных этажах показываются каждый со своим этажом', () => {
    expect(labels('7')).toEqual(['Аудитория 7 | 3 этаж', 'Аудитория 7 | −1 этаж']);
  });

  it('для повторяющихся названий есть «ближайший» вариант', () => {
    const [first, ...rest] = searchPlaces(index, 'туалет');
    expect(first.label).toBe('Женский туалет');
    expect(first.detail).toMatch(/ближайший/);
    expect(first.places).toHaveLength(2);
    expect(rest.map((e) => e.detail)).toEqual(['1 этаж', '2 этаж']);
  });

  it('этаж в запросе сужает выдачу', () => {
    expect(labels('туалет 2 этаж')).toEqual(['Женский туалет | 2 этаж']);
    expect(labels('вход 2 этаж')).toEqual(['Вход, 2 этаж | вход и выход']);
  });

  // «любой вход» вёл в серый корпус, пока он на ремонте: вход студент выбирает сам
  it('по слову «выход» каждый вход по отдельности, варианта «любой» нет', () => {
    expect(searchPlaces(index, 'выход').map((e) => e.label)).toEqual(['Вход, 1 этаж', 'Вход, 2 этаж']);
    expect(index.filter((e) => /Любой вход|Ближайший выход/.test(e.label) || e.places.length > 1 && e.places.some((p) => 'entrance' in p))).toEqual([]);
  });

  it('названный вход называется своим именем, этаж виден ниже; ищется и по имени, и по этажу', () => {
    const named = buildIndex({ ...plan.buildings[0], entranceNames: { 1: 'белая арка', 2: 'синяя арка' } });
    const entrances = searchPlaces(named, 'вход');
    expect(entrances.map((e) => `${e.label} | ${e.detail}`)).toEqual(['Вход, белая арка | 1 этаж · вход и выход', 'Вход, синяя арка | 2 этаж · вход и выход']);
    expect(searchPlaces(named, 'синяя').map((e) => e.label)).toEqual(['Вход, синяя арка']);
    expect(searchPlaces(named, 'вход 2 этаж').map((e) => e.label)).toEqual(['Вход, синяя арка']);
  });

  it('соседние помещения с одним номером это одна строка поиска, ведущая к любому из них', () => {
    const twins = buildIndex({ ...plan.buildings[0], floors: plan.buildings[0].floors.map((f) => (f.level === 3 ? { ...f, rooms: [...f.rooms, extra('55', 150), extra('55', 200)] } : f)) });
    const found = searchPlaces(twins, '55');
    expect(found.map((e) => `${e.label} | ${e.detail}`)).toEqual(['Аудитория 55 | 3 этаж']);
    expect(found[0].places).toHaveLength(2);
    for (const place of found[0].places) expect(entryForPlace(twins, place)).toBe(found[0]);
  });

  it('далёкие помещения с одним номером остаются отдельными строками', () => {
    const far = buildIndex({ ...plan.buildings[0], floors: plan.buildings[0].floors.map((f) => (f.level === 3 ? { ...f, rooms: [...f.rooms, extra('55', 150), extra('55', 500)] } : f)) });
    expect(searchPlaces(far, '55')).toHaveLength(2);
  });

  it('пустой запрос предлагает входы, неизвестный ничего', () => {
    expect(searchPlaces(index, '').slice(0, 2).map((e) => e.label)).toEqual(['Вход, 1 этаж', 'Вход, 2 этаж']);
    expect(searchPlaces(index, 'абракадабра')).toEqual([]);
  });

  it('в пустом поиске из «ближайших» только то, что ищут на ходу: туалеты, столовая', () => {
    const twice = (title: string) => [extra('', 150, title), extra('', 200, title)];
    const noisy = buildIndex({ ...plan.buildings[0], floors: plan.buildings[0].floors.map((f) => (f.level === 3 ? { ...f, rooms: [...f.rooms, ...twice('ИДО'), ...twice('Столовая')] } : f)) });
    const offered = searchPlaces(noisy, '').map((e) => e.label);
    expect(offered).toContain('Женский туалет');
    expect(offered).toContain('Столовая');
    expect(offered).not.toContain('ИДО');
    expect(searchPlaces(noisy, 'идо')[0].detail).toMatch(/ближайший/);
  });

  it('в пустом поиске есть свой деканат и библиотека: сразу после входов', () => {
    const quick = searchPlaces(index, '', 8, 'Деканат факультета УИТС');
    expect(quick.map((e) => e.label)).toEqual(['Вход, 1 этаж', 'Вход, 2 этаж', 'Деканат факультета УИТС', 'Библиотека', 'Женский туалет']);
    expect(quick[2].detail).toBe('ваш деканат · 217а · 2 этаж');
    // это то же место, что и в обычном поиске
    expect(quick[2].places).toEqual(searchPlaces(index, 'деканат')[0].places);
    expect(searchPlaces(index, 'деканат')[0].detail).toBe('217а · 2 этаж');
  });

  it('деканат неизвестен или его нет на плане: в пустом поиске только библиотека', () => {
    for (const deanery of [undefined, 'Деканат, которого нет']) {
      const labels = searchPlaces(index, '', 8, deanery).map((e) => e.label);
      expect(labels).toContain('Библиотека');
      expect(labels.filter((l) => l.startsWith('Деканат'))).toEqual([]);
    }
  });

  it('при многих «ближайших» свой деканат и библиотека не выпадают из короткого списка', () => {
    const twice = (title: string) => [extra('', 150, title), extra('', 200, title)];
    const crowded = buildIndex({ ...plan.buildings[0], floors: plan.buildings[0].floors.map((f) => (f.level === 3 ? { ...f, rooms: [...f.rooms, ...twice('Мужской туалет'), ...twice('Туалет'), ...twice('Столовая'), ...twice('Туалет для всех')] } : f)) });
    const labels = searchPlaces(crowded, '', 8, 'Деканат факультета УИТС').map((e) => e.label);
    expect(labels.slice(2, 4)).toEqual(['Деканат факультета УИТС', 'Библиотека']);
    expect(labels).toContain('Столовая');
  });

  it('место на плане и номер из расписания превращаются в запись поиска', () => {
    const floor = plan.buildings[0].floors[1];
    const room = floor.rooms[0];
    expect(entryForPlace(index, { floor, room }).label).toBe('Аудитория 101');
    expect(entryForRef(index, plan, '301')!.label).toBe('Аудитория 301');
    const seven = entryForRef(index, plan, '7')!;
    expect(seven.label).toBe('Аудитория 7');
    expect(seven.places).toHaveLength(2);
    expect(entryForRef(index, plan, '999')).toBeNull();
  });

  it('этаж из первой цифры номера показывается первым, подвал последним', () => {
    expect(orderHits(findRooms(plan, '7'), '7').map((h) => h.floor.level)).toEqual([3, -1]);
    expect(orderHits(findRooms(plan, '201'), '201')[0].floor.level).toBe(2);
  });
});
