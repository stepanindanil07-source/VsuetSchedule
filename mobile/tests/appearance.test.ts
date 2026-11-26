import { roomLabel, roomStyle } from '../src/plan/appearance';
import type { PlanRoom } from '../src/plan/types';

const box = (x1: number, y1: number, extra: Partial<PlanRoom> = {}): PlanRoom => ({ ref: '', polygon: [[0, 0], [x1, 0], [x1, y1], [0, y1]], ...extra });

describe('цвета помещений (как на согласованных картинках)', () => {
  it('аудитории голубые, служебные сиреневые, серые блоки серые', () => {
    expect(roomStyle(box(60, 60, { ref: '129' })).fill).toBe('#D3DEF8');
    expect(roomStyle(box(60, 60, { title: 'Деканат', office: true })).fill).toBe('#D3DEF8');
    expect(roomStyle(box(60, 60, { title: 'Туалет' })).fill).toBe('#E3DDF1');
    expect(roomStyle(box(60, 60)).fill).toBe('#E3DDF1');
    expect(roomStyle(box(60, 60, { ref: '101', title: 'Медпункт', tone: 'service' })).fill).toBe('#E3DDF1');
    expect(roomStyle(box(60, 60, { tone: 'gray' })).fill).toBe('#D6D8DE');
  });
});

describe('подписи помещений', () => {
  it('без номера и названия подписи нет', () => {
    expect(roomLabel(box(60, 60))).toBeNull();
  });

  it('номер: одна крупная строка по центру', () => {
    const label = roomLabel(box(70, 80, { ref: '129' }))!;
    expect(label.lines).toHaveLength(1);
    expect(label.lines[0]).toMatchObject({ text: '129', x: 35, size: 20, bold: true });
    expect(label.turn).toBeUndefined();
  });

  it('номер с названием: номер крупно, название мельче под ним, с переносами', () => {
    const label = roomLabel(box(70, 90, { ref: '233', title: 'Деканат факультета пищевых машин' }))!;
    expect(label.lines[0]).toMatchObject({ text: '233', bold: true });
    expect(label.lines.length).toBeGreaterThan(2);
    for (const line of label.lines.slice(1)) {
      expect(line.bold).toBe(false);
      expect(line.size).toBeLessThan(label.lines[0].size);
      expect(line.y).toBeGreaterThan(label.lines[0].y);
    }
    expect(label.lines.slice(1).map((l) => l.text).join(' ')).toBe('Деканат факультета пищевых машин');
  });

  it('название в узком высоком помещении идёт вертикально', () => {
    const label = roomLabel(box(30, 90, { title: 'Серверная' }))!;
    expect(label.turn).toEqual([15, 45]);
    expect(label.lines.map((l) => l.text)).toEqual(['Серверная']);
  });

  it('название, которому не хватает места под номером, не рисуется', () => {
    const label = roomLabel(box(14, 20, { ref: '9', title: 'Очень длинное название отдела' }))!;
    expect(label.lines.map((l) => l.text)).toEqual(['9']);
  });
});
