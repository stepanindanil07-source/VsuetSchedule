import { clampCamera, fitCamera, focusCamera, moveCamera, zoomCamera, type Camera } from '../src/plan/camera';

const size = { width: 400, height: 600 };
const bounds = { x0: 0, y0: 0, x1: 2000, y1: 1200 };
const fit = fitCamera(size, bounds);

/** Где на экране лежат края плана. */
const edges = (c: Camera) => ({ left: bounds.x0 * c.scale + c.tx, right: bounds.x1 * c.scale + c.tx, top: bounds.y0 * c.scale + c.ty, bottom: bounds.y1 * c.scale + c.ty });

describe('камера плана', () => {
  it('общий вид: весь этаж помещается и стоит по центру', () => {
    expect(fit.scale).toBeCloseTo(0.2);
    expect(edges(fit)).toEqual({ left: 0, right: 400, top: 180, bottom: 420 });
  });

  it('уменьшенный план можно завести за край экрана не дальше четверти экрана', () => {
    const far = clampCamera({ ...fit, tx: -5000, ty: 9000 }, size, bounds);
    expect(edges(far).left).toBeCloseTo(-100); // четверть ширины
    expect(edges(far).bottom).toBeCloseTo(750); // 600 и четверть высоты
    const other = clampCamera({ ...fit, tx: 5000, ty: -9000 }, size, bounds);
    expect(edges(other).right).toBeCloseTo(500);
    expect(edges(other).top).toBeCloseTo(-150);
  });

  it('приближенный план можно отодвинуть так, что пустота займёт не больше четверти экрана с любой стороны', () => {
    const near: Camera = { scale: 1, tx: 0, ty: 0 };
    const push = (dx: number, dy: number) => edges(moveCamera(near, [[200, 300]], [[200 + dx, 300 + dy]], size, bounds));
    expect(push(9000, 9000).left).toBeCloseTo(100);
    expect(push(9000, 9000).top).toBeCloseTo(150);
    expect(push(-9000, -9000).right).toBeCloseTo(300);
    expect(push(-9000, -9000).bottom).toBeCloseTo(450);
  });

  it('один палец двигает план на то же расстояние', () => {
    const moved = moveCamera({ scale: 1, tx: -500, ty: -300 }, [[200, 300]], [[230, 280]], size, bounds);
    expect(moved).toEqual({ scale: 1, tx: -470, ty: -320 });
  });

  it('два пальца: масштаб вокруг середины и сдвиг вместе с ней', () => {
    const before: Camera = { scale: 1, tx: -500, ty: -300 };
    const moved = moveCamera(before, [[100, 300], [200, 300]], [[60, 320], [260, 320]], size, bounds);
    expect(moved.scale).toBeCloseTo(1.2); // предел увеличения: шестикратный от общего вида
    const wide = moveCamera(before, [[150, 300], [250, 300]], [[145, 320], [255, 320]], size, bounds);
    expect(wide.scale).toBeCloseTo(1.1);
    // точка плана под серединой пальцев остаётся под ней
    expect((200 - wide.tx) / wide.scale).toBeCloseTo((200 - before.tx) / before.scale);
    expect((320 - wide.ty) / wide.scale).toBeCloseTo((300 - before.ty) / before.scale);
  });

  it('смена числа пальцев не дёргает план', () => {
    const before: Camera = { scale: 1, tx: -500, ty: -300 };
    expect(moveCamera(before, [[100, 300], [200, 300]], [[100, 300]], size, bounds)).toEqual(before);
    expect(moveCamera(before, [[100, 300]], [[100, 300], [200, 300]], size, bounds)).toEqual(before);
  });

  it('показ участка: все его точки на экране, крупнее общего вида, но не вплотную', () => {
    const points = [[200, 200], [500, 800]] as const;
    const camera = focusCamera(points, size, bounds);
    for (const [x, y] of points) {
      const [sx, sy] = [x * camera.scale + camera.tx, y * camera.scale + camera.ty];
      expect(sx >= 0 && sx <= size.width && sy >= 0 && sy <= size.height).toBe(true);
    }
    expect(camera.scale).toBeGreaterThan(fit.scale);
    expect(focusCamera([[300, 300]], size, bounds).scale).toBeCloseTo(fit.scale * 3);
  });

  it('сама камера, показывая участок у края, пустоты за краем не открывает', () => {
    const corner = edges(focusCamera([[0, 0]], size, bounds));
    expect(corner.left).toBeCloseTo(0);
  });

  it('полоса слева, занятая столбиком этажей: общий вид и показ участка помещаются правее неё', () => {
    const beside = { ...size, left: 60 };
    const whole = edges(fitCamera(beside, bounds));
    expect(whole.left).toBeCloseTo(60);
    expect(whole.right).toBeCloseTo(400);
    const corner = focusCamera([[0, 600]], beside, bounds);
    expect(edges(corner).left).toBeCloseTo(60);
    // пальцами план можно отодвинуть и под столбик, и ещё на четверть экрана
    expect(edges(clampCamera({ ...fitCamera(beside, bounds), tx: -5000 }, beside, bounds)).left).toBeCloseTo(-40);
  });

  it('кнопки масштаба держатся в пределах', () => {
    expect(zoomCamera(fit, 100, 200, 300, size, bounds).scale).toBeCloseTo(fit.scale * 6);
    expect(zoomCamera(fit, 0.001, 200, 300, size, bounds).scale).toBeCloseTo(fit.scale);
  });
});

describe('полоса под кнопками масштаба', () => {
  const low = { width: 340, height: 200, bottom: 56 };
  const lowest = (camera: Camera, points: readonly (readonly [number, number])[]) => Math.max(...points.map(([, y]) => y * camera.scale + camera.ty));

  it('участок маршрута и весь этаж помещаются выше кнопок', () => {
    const route = [[1500, 50], [1500, 1150]] as const;
    expect(lowest(focusCamera(route, low, bounds), route)).toBeLessThanOrEqual(low.height - low.bottom);
    const fit = fitCamera({ ...low, width: 2000 }, bounds);
    expect(bounds.y1 * fit.scale + fit.ty).toBeLessThanOrEqual(low.height - low.bottom + 1e-6);
    expect(bounds.y0 * fit.scale + fit.ty).toBeGreaterThanOrEqual(-1e-6);
  });

  it('пальцами план можно увести и под кнопки: полоса держит только показ приложения', () => {
    const fit = fitCamera(low, bounds);
    const down = moveCamera(fit, [[100, 100]], [[100, 140]], low, bounds);
    expect(down.ty).toBeGreaterThan(fit.ty);
  });
});
