import type { Point } from './types';

/** Положение плана на экране: точка плана p видна в p * scale + (tx, ty). */
export interface Camera {
  scale: number;
  tx: number;
  ty: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Наибольшее увеличение относительно общего вида. */
const MAX_ZOOM = 6;

const clamp = (value: number, a: number, b: number): number => Math.min(Math.max(value, Math.min(a, b)), Math.max(a, b));

/** Общий вид: весь этаж помещается на экране и стоит по центру. */
export function fitCamera(size: Size, bounds: Bounds): Camera {
  const width = bounds.x1 - bounds.x0;
  const height = bounds.y1 - bounds.y0;
  const scale = size.width === 0 || size.height === 0 ? 1 : Math.min(size.width / width, size.height / height);
  return { scale, tx: (size.width - width * scale) / 2 - bounds.x0 * scale, ty: (size.height - height * scale) / 2 - bounds.y0 * scale };
}

/**
 * Держит план в пределах: масштаб от общего вида до шестикратного; план меньше экрана не выходит за его края, а план больше экрана
 * не открывает за своим краем пустоту.
 */
export function clampCamera(camera: Camera, size: Size, bounds: Bounds): Camera {
  const fit = fitCamera(size, bounds).scale;
  const scale = clamp(camera.scale, fit, fit * MAX_ZOOM);
  return {
    scale,
    tx: clamp(camera.tx, -bounds.x0 * scale, size.width - bounds.x1 * scale),
    ty: clamp(camera.ty, -bounds.y0 * scale, size.height - bounds.y1 * scale),
  };
}

/** Масштаб вокруг точки экрана (x, y): точка плана под ней остаётся на месте, пока позволяют пределы. */
export function zoomCamera(camera: Camera, factor: number, x: number, y: number, size: Size, bounds: Bounds): Camera {
  const fit = fitCamera(size, bounds).scale;
  const scale = clamp(camera.scale * factor, fit, fit * MAX_ZOOM);
  const k = scale / camera.scale;
  return clampCamera({ scale, tx: x - (x - camera.tx) * k, ty: y - (y - camera.ty) * k }, size, bounds);
}

/**
 * Сдвиг по движению пальцев: before и after это их положения (в координатах экрана плана) в прошлый и текущий момент. Один палец
 * двигает, два двигают и масштабируют вокруг своей середины. Если число пальцев изменилось, план не двигается: иначе середина
 * «перепрыгнула» бы к оставшемуся пальцу.
 */
export function moveCamera(camera: Camera, before: readonly Point[], after: readonly Point[], size: Size, bounds: Bounds): Camera {
  if (before.length !== after.length || after.length === 0) return camera;
  const middle = (t: readonly Point[]): Point => (t.length === 1 ? t[0] : [(t[0][0] + t[1][0]) / 2, (t[0][1] + t[1][1]) / 2]);
  const spread = (t: readonly Point[]): number => (t.length === 1 ? 0 : Math.hypot(t[0][0] - t[1][0], t[0][1] - t[1][1]));
  const [from, to] = [middle(before), middle(after)];
  const moved = { ...camera, tx: camera.tx + to[0] - from[0], ty: camera.ty + to[1] - from[1] };
  const factor = spread(before) > 0 && spread(after) > 0 ? spread(after) / spread(before) : 1;
  return factor === 1 ? clampCamera(moved, size, bounds) : zoomCamera(moved, factor, to[0], to[1], size, bounds);
}
