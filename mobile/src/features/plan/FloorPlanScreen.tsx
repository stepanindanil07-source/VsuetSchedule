import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View, type GestureResponderEvent, type HostInstance, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Polyline } from 'react-native-svg';
import { ACTIVE_PLAN } from '../../plan/activePlan';
import { PLAN_COLORS } from '../../plan/appearance';
import { clampCamera, fitCamera, moveCamera, zoomCamera, type Bounds, type Camera } from '../../plan/camera';
import { centroid, findRooms, pointInPolygon } from '../../plan/rooms';
import { buildGraph, routeBetween, type Route } from '../../plan/routing';
import { describeTrip, floorsOf, levelLabel, orderHits, type Place } from '../../plan/trip';
import type { PlanData, Point } from '../../plan/types';
import { Banner, Body, Button, Segmented } from '../common/components';
import { useTheme } from '../common/theme';
import { FloorDrawing } from './FloorDrawing';

/**
 * План корпуса: этажи, подсветка аудитории из расписания, указание «я здесь» нажатием на комнату или вход и маршрут от двери до двери
 * по проходам этажа.
 * Масштаб и сдвиг: двумя пальцами и одним, а также кнопками. Данные плана берутся из src/plan/activePlan.ts.
 */
export function FloorPlanScreen({ roomRef, plan = ACTIVE_PLAN }: { roomRef: string; plan?: PlanData }) {
  const t = useTheme();
  const found = useMemo(() => orderHits(findRooms(plan, roomRef), roomRef), [plan, roomRef]);
  const hit = found[0] ?? null;
  const building = hit?.building ?? plan.buildings[0];
  const hits = useMemo(() => found.filter((h) => h.building === building), [found, building]);
  const floors = useMemo(() => [...building.floors].sort((a, b) => a.level - b.level), [building]);

  const [floorId, setFloorId] = useState(() => hit?.floor.id ?? (floors.find((f) => f.level === 1) ?? floors[0]).id);
  const floor = floors.find((f) => f.id === floorId) ?? floors[0];
  const targets = useMemo(() => hits.filter((h) => h.floor === floor).map((h) => h.room), [hits, floor]);

  const [size, setSize] = useState({ width: 0, height: 0 });
  // общий охват всех этажей: пустые края не тратят место на экране, а при смене этажа здание остаётся на месте
  const bounds: Bounds = useMemo(() => {
    const shapes = [...(building.context ?? []), ...building.floors.flatMap((f) => [...f.rooms.map((r) => r.polygon), ...(f.outline ?? [])])];
    const xs = shapes.flatMap((poly) => poly.map((p) => p[0]));
    const ys = shapes.flatMap((poly) => poly.map((p) => p[1]));
    const pad = 40;
    return { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad, x1: Math.max(...xs) + pad, y1: Math.max(...ys) + pad };
  }, [building]);
  const fit = fitCamera(size, bounds);
  const [view, setView] = useState<Camera | null>(null);
  const current = view ?? fit;
  // жесты приходят из обработчиков, созданных один раз: актуальные размеры и вид читаются отсюда
  const latest = useRef({ size, bounds, fit, current, floor });
  latest.current = { size, bounds, fit, current, floor };

  const [start, setStart] = useState<Place | null>(null);
  const graph = useMemo(() => (start === null ? null : buildGraph(start.floor)), [start?.floor]);
  const route: Route | null = useMemo(() => {
    if (start === null || graph === null) return null;
    let best: Route | null = null;
    const from = 'room' in start ? start.room : { at: start.entrance };
    for (const target of hits.filter((h) => h.floor === start.floor)) {
      const r = routeBetween(start.floor, from, target.room, graph);
      if (r !== null && (best === null || r.length < best.length)) best = r;
    }
    return best;
  }, [start, graph, hits]);

  const container = useRef<HostInstance>(null);
  const origin = useRef<Point>([0, 0]);
  const gesture = useRef<{ touches: Point[]; moved: number; fingers: number }>({ touches: [], moved: 0, fingers: 0 });
  const measure = (then?: () => void): void => {
    container.current?.measureInWindow((x, y) => {
      origin.current = [x, y];
      then?.();
    });
  };

  const onTap = (pageX: number, pageY: number): void => {
    measure(() => {
      const { current: camera, floor: shown } = latest.current;
      const p: Point = [(pageX - origin.current[0] - camera.tx) / camera.scale, (pageY - origin.current[1] - camera.ty) / camera.scale];
      const room = shown.rooms.find((r) => r.ref !== '' && pointInPolygon(p, r.polygon));
      if (room) {
        setStart((previous) => (previous !== null && 'room' in previous && previous.room === room ? null : { floor: shown, room }));
        return;
      }
      // вход это маленькая отметка на стене: попадание засчитывается рядом с ней, при мелком масштабе зона шире
      const reach = Math.max(24, 24 / camera.scale);
      const entrance = shown.entrances?.find(([x, y]) => Math.hypot(p[0] - x, p[1] - y) <= reach);
      if (entrance) setStart((previous) => (previous !== null && 'entrance' in previous && previous.entrance === entrance ? null : { floor: shown, entrance }));
    });
  };

  const responder = useMemo(() => {
    const read = (e: GestureResponderEvent): Point[] => e.nativeEvent.touches.slice(0, 2).map((touch) => [touch.pageX, touch.pageY]);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e: GestureResponderEvent) => {
        measure();
        const touches = read(e);
        gesture.current = { touches, moved: 0, fingers: touches.length };
      },
      onPanResponderMove: (e: GestureResponderEvent) => {
        const g = gesture.current;
        const before = g.touches;
        const after = read(e);
        g.touches = after;
        g.fingers = Math.max(g.fingers, after.length);
        if (before.length > 0 && after.length > 0) g.moved += Math.abs(after[0][0] - before[0][0]) + Math.abs(after[0][1] - before[0][1]);
        const local = (touches: Point[]): Point[] => touches.map(([x, y]) => [x - origin.current[0], y - origin.current[1]]);
        const [from, to] = [local(before), local(after)];
        setView((v) => moveCamera(v ?? latest.current.fit, from, to, latest.current.size, latest.current.bounds));
      },
      onPanResponderRelease: (e: GestureResponderEvent) => {
        const g = gesture.current;
        if (g.moved < 10 && g.fingers === 1) onTap(e.nativeEvent.pageX, e.nativeEvent.pageY);
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoom = (factor: number): void => setView((v) => zoomCamera(v ?? fit, factor, size.width / 2, size.height / 2, size, bounds));

  /** Показывает аудиторию крупно, при необходимости переключая этаж. */
  const centerOnTarget = (): void => {
    const goal = hits.find((h) => h.floor === floor) ?? hits[0];
    if (goal === undefined) return;
    setFloorId(goal.floor.id);
    const [cx, cy] = centroid(goal.room.polygon);
    const scale = fit.scale * 2.2;
    setView(clampCamera({ scale, tx: size.width / 2 - cx * scale, ty: size.height / 2 - cy * scale }, size, bounds));
  };

  // при открытии из расписания план сразу приближен к нужной аудитории (один раз); «Весь этаж» возвращает общий вид
  const focused = useRef(false);
  useEffect(() => {
    if (focused.current || size.width === 0 || hits.length === 0) return;
    focused.current = true;
    centerOnTarget();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width, size.height, hits.length]);

  const onLayout = (e: LayoutChangeEvent): void => {
    setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height });
    measure();
  };

  const targetFloors = floorsOf(hits);
  const sameFloor = hits.filter((h) => h.floor === floor);

  return (
    <View style={[styles.screen, { backgroundColor: t.background }]}>
      <View style={styles.head}>
        <Text style={{ color: t.text, fontSize: 18, fontWeight: '700' }}>
          {hit ? `Аудитория ${hit.room.ref}` : `Аудитория ${roomRef}`}
        </Text>
        <Body muted>
          {hit ? `${building.name}, ${floor.title}` : 'На плане не найдена'}
          {sameFloor.length > 1 ? `. На плане ${sameFloor.length} помещения с таким номером, подсвечены все` : ''}
        </Body>
      </View>

      {floors.length > 1 && <Segmented options={floors.map((f) => ({ label: levelLabel(f.level), value: f.id }))} value={floor.id} onChange={setFloorId} />}

      {hit?.approximate === true && <Banner tone="info">В расписании аудитория «{roomRef}», на плане найдена «{hit.room.ref}». Это вероятное совпадение: проверьте номер на двери.</Banner>}
      {targetFloors.length > 1 && <Banner tone="info">Этот номер есть на этажах: {targetFloors.map((f) => levelLabel(f.level)).join(', ')}. Проверьте этаж.</Banner>}
      {targetFloors.length === 1 && targets.length === 0 && <Banner tone="info">Аудитория на другом этаже: {targetFloors[0].title}.</Banner>}
      {targets.some((r) => r.access === 'UPPER_FLOOR') && <Banner>В эту часть 1 этажа можно попасть только со 2 этажа.</Banner>}
      {hit === null && <Banner>Эта аудитория пока не размечена на плане.</Banner>}

      <View testID="plan-canvas" ref={container} onLayout={onLayout} style={[styles.canvas, { borderColor: t.border, backgroundColor: PLAN_COLORS.background }]} {...responder.panHandlers}>
        {size.width > 0 && (
          <Svg width={size.width} height={size.height}>
            <G transform={`translate(${current.tx} ${current.ty}) scale(${current.scale})`}>
              <FloorDrawing
                floor={floor}
                context={building.context}
                targets={targets}
                start={start?.floor === floor && 'room' in start ? start.room : null}
                startEntrance={start?.floor === floor && 'entrance' in start ? start.entrance : null}
              />
              {route && start?.floor === floor && (
                <>
                  <Polyline points={route.points.map((p) => p.join(',')).join(' ')} stroke={PLAN_COLORS.route} strokeWidth={6} strokeLinejoin="round" strokeLinecap="round" fill="none" />
                  {/* концы маршрута у дверей */}
                  {[route.points[0], route.points[route.points.length - 1]].map(([x, y], i) => (
                    <Circle key={i} cx={x} cy={y} r={7} fill="#FFFFFF" stroke={PLAN_COLORS.route} strokeWidth={4} />
                  ))}
                </>
              )}
            </G>
          </Svg>
        )}
      </View>

      <View style={styles.controls}>
        <Button kind="secondary" label="+" onPress={() => zoom(1.5)} />
        <Button kind="secondary" label="−" onPress={() => zoom(1 / 1.5)} />
        <Button kind="secondary" label="К аудитории" onPress={centerOnTarget} disabled={hits.length === 0} />
        <Button kind="secondary" label="Весь этаж" onPress={() => setView(null)} />
      </View>

      <Body muted>{describeTrip(start, hits, route)}</Body>
      <Text style={{ color: t.muted, fontSize: 11 }}>{plan.provenance}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 12, gap: 8 },
  head: { gap: 2 },
  canvas: { flex: 1, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, overflow: 'hidden' },
  controls: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
});
