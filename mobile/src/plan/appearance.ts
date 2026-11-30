import type { PlanRoom, Point } from './types';

/**
 * Вид помещений на плане: цвета и подписи. Исходные цвета те же, что у картинок, по которым план согласовывался
 * (tools/plan-extract/render_floor.py). У части тем свои наборы: меняются только цвета, правила остаются.
 */
export interface PlanColours {
  background: string;
  contextFill: string;
  contextLine: string;
  floor: string;
  wall: string;
  stair: string;
  label: string;
  /** Подпись на подсвеченной аудитории и в начале пути. */
  markedLabel: string;
  target: string;
  start: string;
  route: string;
  entrance: string;
  entranceLabel: string;
  /** Аудитории и служебные помещения, их контур и контур серых блоков. */
  classroom: string;
  service: string;
  roomLine: string;
  grayLine: string;
}

/** Исходные цвета: согласованы вместе с этажами и остаются в светлом оформлении. */
export const PLAN_COLORS: PlanColours = {
  background: '#E6EBF4',
  contextFill: '#D6D8DE',
  contextLine: '#BCC0CB',
  floor: '#F7F9FD',
  wall: '#6F7FA8',
  stair: '#3B6FE6',
  label: '#26304A',
  markedLabel: '#26304A',
  target: '#FFB020',
  start: '#5BD38F',
  route: '#E5391F',
  entrance: '#1D9A4A',
  entranceLabel: '#12703A',
  classroom: '#D3DEF8',
  service: '#E3DDF1',
  roomLine: '#7F90C0',
  grayLine: '#9BA1B3',
};

export const DARK_PLAN: PlanColours = {
  ...PLAN_COLORS,
  background: '#12151C',
  contextFill: '#262A33',
  contextLine: '#3E4453',
  floor: '#1B202B',
  wall: '#8C9BC9',
  stair: '#8FB0FF',
  label: '#E8ECF8',
  markedLabel: '#1B1403',
  route: '#FF6B52',
  entrance: '#35C46A',
  entranceLabel: '#7BE3A0',
  classroom: '#2C3A63',
  service: '#43365C',
  roomLine: '#6677AE',
  grayLine: '#565D70',
};

export const ZEFIR_PLAN: PlanColours = {
  ...PLAN_COLORS,
  background: '#FDEAF0',
  contextFill: '#E8D8DD',
  contextLine: '#D5B8C2',
  floor: '#FFFAFB',
  wall: '#B95C80',
  stair: '#B93867',
  label: '#4A2233',
  markedLabel: '#3A1A24',
  entranceLabel: '#12703A',
  classroom: '#FFD6E4',
  service: '#E9DCF5',
  roomLine: '#CF819E',
  grayLine: '#B8949F',
};

export const CLOUD_PLAN: PlanColours = {
  ...PLAN_COLORS,
  background: '#ECE8FB',
  contextFill: '#D8D5E6',
  contextLine: '#BFBBDA',
  floor: '#FBFAFF',
  wall: '#7466BC',
  stair: '#6148C2',
  label: '#2E2A55',
  markedLabel: '#241F47',
  classroom: '#DCD5FF',
  service: '#F9DAEA',
  roomLine: '#968AD6',
  grayLine: '#A39FC0',
};

/** Набор из восьми цветов: всё остальное (маршрут, подсветка, вход) берётся из основы. */
type Shades = Pick<PlanColours, 'background' | 'floor' | 'wall' | 'stair' | 'label' | 'classroom' | 'service' | 'roomLine'> & Partial<PlanColours>;
const light = (shades: Shades): PlanColours => ({ ...PLAN_COLORS, markedLabel: shades.label, ...shades });
const dim = (shades: Shades): PlanColours => ({ ...DARK_PLAN, ...shades });

const GREEN_PLAN = light({ background: '#E6F0EA', floor: '#F7FBF9', wall: '#4A8367', stair: '#0F7550', label: '#17322A', classroom: '#D1EADC', service: '#EDE6D0', roomLine: '#78A992', contextFill: '#D5DDD8', contextLine: '#BAC6BF', grayLine: '#99A89F' });
const VIOLET_PLAN = light({ background: '#EDE9F6', floor: '#FAF9FD', wall: '#7660B4', stair: '#6234CC', label: '#2A2245', classroom: '#DFD4FA', service: '#F4DAE8', roomLine: '#9A87CE', contextFill: '#DAD7E2', contextLine: '#C2BDCF', grayLine: '#A39DB5' });
// аудитории песочные, а не оранжевые: нужная аудитория должна выделяться среди них
const ORANGE_PLAN = light({ background: '#F3ECE5', floor: '#FCF9F6', wall: '#9E6236', stair: '#A34A06', label: '#3A2514', classroom: '#F1E3D1', service: '#E2DEEC', roomLine: '#BE9570', contextFill: '#E0D9D2', contextLine: '#CBBFB4', grayLine: '#AD9F92' });

const GREEN_DARK_PLAN = dim({ background: '#0E1311', floor: '#17201C', wall: '#6FB394', stair: '#63D3A5', label: '#E6F4EC', classroom: '#1F4435', service: '#46402B', roomLine: '#4F8A70', contextFill: '#222B27', contextLine: '#38453F', grayLine: '#4E5B55' });
const VIOLET_DARK_PLAN = dim({ background: '#110F17', floor: '#1C1A28', wall: '#A08FDB', stair: '#B8A2FF', label: '#EEE9FA', classroom: '#37295E', service: '#54304A', roomLine: '#7867AE', contextFill: '#27242F', contextLine: '#3F3A4D', grayLine: '#575066' });
const ORANGE_DARK_PLAN = dim({ background: '#14100D', floor: '#211B16', wall: '#C99569', stair: '#FFAD69', label: '#F6ECE3', classroom: '#4A3520', service: '#32364C', roomLine: '#8F6C4C', contextFill: '#2A2520', contextLine: '#453C33', grayLine: '#5E5348' });

/** «Тетрадь»: бумага и чернила. */
const NOTEBOOK_PLAN = light({ background: '#F4EFDF', floor: '#FFFDF6', wall: '#1F3570', stair: '#1F4FBF', label: '#1F3570', classroom: '#DFE8FA', service: '#F6E9C4', roomLine: '#7C8FC4', contextFill: '#E4DECB', contextLine: '#C9C0A6', grayLine: '#ABA188' });
/** «Доска»: меловые стены и подписи на зелёном. */
const CHALK_PLAN = dim({ background: '#1B342A', floor: '#234438', wall: '#DCE7DD', stair: '#F6E27A', label: '#F3F6EC', classroom: '#2F5C49', service: '#55522F', roomLine: '#A9C4B4', contextFill: '#2A473B', contextLine: '#4F7364', grayLine: '#6E8A7C', route: '#FF8A75', entrance: '#7BE3A0', entranceLabel: '#A9ECC4' });
/** «Чертёж»: белые линии на синем. */
const BLUEPRINT_PLAN = dim({ background: '#13467E', floor: '#0F355F', wall: '#EAF3FF', stair: '#A8CCFF', label: '#EAF3FF', classroom: '#1B5A97', service: '#43478C', roomLine: '#8FC0F5', contextFill: '#1A4F8A', contextLine: '#5B84B5', grayLine: '#5B84B5', route: '#FF9A8A', entrance: '#4FD99A', entranceLabel: '#9CF0C6' });

const SNOW_PLAN = light({ background: '#E1F0FA', floor: '#FAFDFF', wall: '#4A82AB', stair: '#1F6FA8', label: '#17395A', classroom: '#CFE6F8', service: '#D6EEE9', roomLine: '#86B2D4', contextFill: '#D2DEE8', contextLine: '#B5C5D3', grayLine: '#94A8BB' });
const COCOA_PLAN = light({ background: '#F5E7DA', floor: '#FFFBF7', wall: '#9E5B45', stair: '#A8433A', label: '#4A2C1F', classroom: '#F5DCCB', service: '#E4EBD3', roomLine: '#C69075', contextFill: '#E3D3C6', contextLine: '#CDB6A5', grayLine: '#AF9786' });
const GARLAND_PLAN = dim({ background: '#151D3B', floor: '#212B52', wall: '#B7C3EE', stair: '#FFC857', label: '#F2F4FF', classroom: '#34457D', service: '#4E3B6B', roomLine: '#7482BC', contextFill: '#2A335C', contextLine: '#46548A', grayLine: '#5A669A', route: '#FF8C69', entrance: '#4FD99A', entranceLabel: '#9CF0C6' });

/** Все наборы; какой берёт тема, записано в самой теме (`Theme.plan`). */
export const PLANS = {
  source: PLAN_COLORS,
  dark: DARK_PLAN,
  green: GREEN_PLAN,
  violet: VIOLET_PLAN,
  orange: ORANGE_PLAN,
  greenDark: GREEN_DARK_PLAN,
  violetDark: VIOLET_DARK_PLAN,
  orangeDark: ORANGE_DARK_PLAN,
  notebook: NOTEBOOK_PLAN,
  chalk: CHALK_PLAN,
  blueprint: BLUEPRINT_PLAN,
  zefir: ZEFIR_PLAN,
  cloud: CLOUD_PLAN,
  snow: SNOW_PLAN,
  cocoa: COCOA_PLAN,
  garland: GARLAND_PLAN,
};
export type PlanName = keyof typeof PLANS;

export const planColours = (theme: { plan: PlanName }): PlanColours => PLANS[theme.plan];

export function roomStyle(room: PlanRoom, colours: PlanColours = PLAN_COLORS): { fill: string; stroke: string } {
  if (room.tone === 'gray') return { fill: colours.contextFill, stroke: colours.grayLine };
  const classroom = room.tone !== 'service' && (room.ref !== '' || room.office === true);
  return { fill: classroom ? colours.classroom : colours.service, stroke: colours.roomLine };
}

export interface LabelLine {
  text: string;
  x: number;
  /** Базовая линия строки. */
  y: number;
  size: number;
  bold: boolean;
}

export interface Label {
  lines: LabelLine[];
  /** Подпись повёрнута на −90° вокруг этой точки (узкое высокое помещение). */
  turn?: Point;
}

/** Средняя ширина знака в долях кегля. */
const GLYPH = 0.6;
const LEADING = 1.12;

/** Перенос по словам: строки не длиннее chars знаков; null, если какое-то слово длиннее строки. */
function wrap(text: string, chars: number): string[] | null {
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    if (word.length > chars) return null;
    const candidate = `${lines[lines.length - 1]} ${word}`.trim();
    if (candidate.length <= chars) lines[lines.length - 1] = candidate;
    else lines.push(word);
  }
  return lines;
}

/** Наибольший кегль, при котором текст с переносами помещается в прямоугольник. */
function fitBlock(text: string, width: number, height: number, largest: number, smallest: number): { size: number; lines: string[] } | null {
  for (let size = largest; size >= smallest; size -= 0.5) {
    const lines = wrap(text, Math.floor((width * 0.94) / (size * GLYPH)));
    if (lines !== null && lines.length * size * LEADING <= height * 0.94) return { size, lines };
  }
  return null;
}

/** Центр масс фигуры: у непрямоугольных помещений подпись не уезжает к стене. */
function areaCentroid(polygon: readonly Point[]): Point {
  let area = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < polygon.length; i++) {
    const [x0, y0] = polygon[i];
    const [x1, y1] = polygon[(i + 1) % polygon.length];
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    x += (x0 + x1) * cross;
    y += (y0 + y1) * cross;
  }
  return [x / (3 * area), y / (3 * area)];
}

export function roomLabel(room: PlanRoom): Label | null {
  const { ref } = room;
  const title = room.title ?? '';
  if (ref === '' && title === '') return null;
  const [cx, cy] = areaCentroid(room.polygon);
  const xs = room.polygon.map((p) => p[0]);
  const ys = room.polygon.map((p) => p[1]);
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  const line = (text: string, y: number, size: number, bold: boolean): LabelLine => ({ text, x: cx, y, size, bold });
  const block = (centerY: number, size: number, lines: string[], bold: boolean): LabelLine[] =>
    lines.map((text, n) => line(text, centerY - (lines.length * size * LEADING) / 2 + size * (0.9 + LEADING * n), size, bold));

  if (title === '') {
    const size = Math.max(7, Math.min(20, (width * 0.92) / (ref.length * 0.58), height * 0.7));
    return { lines: [line(ref, cy + size / 3, size, true)] };
  }
  if (ref === '') {
    const largest = room.office === true ? 14 : 20; // кабинеты без номера подписываются мельче служебных помещений
    const flat = fitBlock(title, width, height, largest, 8);
    // вертикально только там, где в строку не помещается читаемо
    const upright = height > width * 1.3 && (flat === null || flat.size < 9) ? fitBlock(title, height, width, largest, 8) : null;
    if (upright !== null && (flat === null || upright.size > flat.size)) return { lines: block(cy, upright.size, upright.lines, true), turn: [cx, cy] };
    const chosen = flat ?? { size: 7, lines: [title] };
    return { lines: block(cy, chosen.size, chosen.lines, true) };
  }
  const number = Math.min(19, (width * 0.9) / (ref.length * 0.58), height * 0.34);
  const rest = fitBlock(title, width, height - number * 1.25, 13, 3.5);
  if (rest === null) return { lines: [line(ref, cy + number / 3, number, true)] };
  const top = cy - (number * 1.15 + rest.lines.length * rest.size * LEADING) / 2;
  return {
    lines: [line(ref, top + number * 0.92, number, true), ...block(top + number * 1.15 + (rest.lines.length * rest.size * LEADING) / 2, rest.size, rest.lines, false)],
  };
}
