import { clampCamera, fitCamera, moveCamera, zoomCamera, type Camera } from '../src/plan/camera';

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

  it('уменьшенный план нельзя утащить за край экрана', () => {
    const far = clampCamera({ ...fit, tx: -5000, ty: 9000 }, size, bounds);
    expect(edges(far).left).toBeGreaterThanOrEqual(-0.001);
    expect(edges(far).bottom).toBeLessThanOrEqual(600.001);
  });

  it('приближенный план нельзя увести так, чтобы за его краем появилась пустота', () => {
    const near: Camera = { scale: 1, tx: 0, ty: 0 };
    for (const [dx, dy] of [[9000, 9000], [-9000, -9000], [9000, -9000]]) {
      const moved = moveCamera(near, [[200, 300]], [[200 + dx, 300 + dy]], size, bounds);
      expect(edges(moved).left).toBeLessThanOrEqual(0.001);
      expect(edges(moved).right).toBeGreaterThanOrEqual(399.999);
      expect(edges(moved).top).toBeLessThanOrEqual(0.001);
      expect(edges(moved).bottom).toBeGreaterThanOrEqual(599.999);
    }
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

  it('кнопки масштаба держатся в пределах', () => {
    expect(zoomCamera(fit, 100, 200, 300, size, bounds).scale).toBeCloseTo(fit.scale * 6);
    expect(zoomCamera(fit, 0.001, 200, 300, size, bounds).scale).toBeCloseTo(fit.scale);
  });
});
