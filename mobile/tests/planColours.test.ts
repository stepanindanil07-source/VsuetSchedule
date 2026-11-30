import { ACCENTS, DEFAULT_APPEARANCE, type Appearance } from '../src/domain/appearance';
import { buildTheme } from '../src/features/common/theme';
import { DARK_PLAN, PLAN_COLORS, planColours, PLANS, roomStyle, type PlanColours } from '../src/plan/appearance';
import type { PlanRoom } from '../src/plan/types';

const look = (over: Partial<Appearance> = {}, scheme: 'light' | 'dark' = 'light') => planColours(buildTheme({ ...DEFAULT_APPEARANCE, ...over }, scheme, true));

function contrast(a: string, b: string): number {
  const luminance = (c: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const room = (extra: Partial<PlanRoom>): PlanRoom => ({ ref: '', polygon: [[0, 0], [1, 0], [1, 1]], ...extra });
const kinds = (colours: PlanColours) => [roomStyle(room({ ref: '1' }), colours), roomStyle(room({ title: 'Туалет' }), colours), roomStyle(room({ tone: 'gray' }), colours)].map((s) => s.fill);

describe('какие цвета у плана', () => {
  it('обычная светлая синяя тема и светлые темы с фото: исходный план', () => {
    expect(look()).toBe(PLAN_COLORS);
    for (const special of ['fjord', 'road', 'own'] as const) expect(look({ special, photo: 'file:///a.jpg', mode: 'light' })).toBe(PLAN_COLORS);
  });

  it('тёмная синяя тема и тёмные темы с фото: тёмный план', () => {
    expect(look({}, 'dark')).toBe(DARK_PLAN);
    for (const special of ['fjord', 'road', 'own'] as const) expect(look({ special, photo: 'file:///a.jpg', mode: 'dark' })).toBe(DARK_PLAN);
  });

  it('у каждого из четырёх цветов свой план, в светлом и тёмном виде', () => {
    const all = ACCENTS.flatMap((accent) => (['light', 'dark'] as const).map((scheme) => look({ accent }, scheme)));
    expect(new Set(all).size).toBe(8);
    for (const colours of all) expect(Object.values(PLANS)).toContain(colours);
  });

  it('у каждой рисованной темы свой план, не зависящий от режима', () => {
    const drawn = (['notebook', 'chalk', 'blueprint', 'zefir', 'cloud', 'snow', 'cocoa', 'garland'] as const).map((special) => {
      expect(look({ special }, 'dark')).toBe(look({ special }, 'light'));
      return look({ special });
    });
    expect(new Set([...drawn, PLAN_COLORS, DARK_PLAN]).size).toBe(10);
  });

  it('исходные цвета плана не менялись', () => {
    expect(PLAN_COLORS).toMatchObject({ background: '#E6EBF4', floor: '#F7F9FD', wall: '#6F7FA8', stair: '#3B6FE6', label: '#26304A', target: '#FFB020', start: '#5BD38F', route: '#E5391F' });
    expect(kinds(PLAN_COLORS)).toEqual(['#D3DEF8', '#E3DDF1', '#D6D8DE']);
  });
});

describe.each(Object.entries(PLANS))('набор %s', (_name, colours) => {
  it('виды помещений различаются между собой и от пола, нужная аудитория выделяется', () => {
    const fills = kinds(colours);
    expect(new Set([...fills, colours.floor, colours.target, colours.start]).size).toBe(6);
    for (const fill of fills) expect(contrast(colours.target, fill)).toBeGreaterThanOrEqual(1.25);
  });

  it('номера читаются на любом помещении, в том числе подсвеченном', () => {
    for (const fill of kinds(colours)) expect(contrast(colours.label, fill)).toBeGreaterThanOrEqual(4.5);
    for (const fill of [colours.target, colours.start]) expect(contrast(colours.markedLabel, fill)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colours.entranceLabel, colours.background)).toBeGreaterThanOrEqual(4.5);
  });

  it('маршрут, стены, лестницы и вход видны на полу', () => {
    for (const line of [colours.route, colours.wall, colours.stair]) expect(contrast(line, colours.floor)).toBeGreaterThanOrEqual(3);
    expect(contrast(colours.entrance, colours.background)).toBeGreaterThanOrEqual(2.5);
  });

  it('нужная аудитория оранжевая, начало зелёное', () => {
    expect([colours.target, colours.start]).toEqual(['#FFB020', '#5BD38F']);
  });
});
