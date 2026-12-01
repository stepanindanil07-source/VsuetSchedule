import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, StyleSheet, View, type GestureResponderEvent, type HostInstance, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Polyline } from 'react-native-svg';
import { planColours } from '../../plan/appearance';
import { fitCamera, focusCamera, moveCamera, zoomCamera, type Bounds, type Camera } from '../../plan/camera';
import type { Endpoint } from '../../plan/navigate';
import { pointInPolygon } from '../../plan/rooms';
import type { PlanBuilding, PlanFloor, PlanRoom, Point } from '../../plan/types';
import { Text } from '../common/text';
import { useTheme } from '../common/theme';
import { FloorColumn } from './FloorColumn';
import { FloorDrawing } from './FloorDrawing';

/** В браузере жесты на плане наши: без этого Safari сам прокручивает страницу и увеличивает её двумя пальцами. */
const WEB_OWN_TOUCHES = Platform.OS === 'web' ? ({ touchAction: 'none' } as object) : null;

interface Props {
  building: PlanBuilding;
  floor: PlanFloor;
  /** Подсвеченная цель на этом этаже. */
  targets: readonly PlanRoom[];
  start: PlanRoom | null;
  startEntrance: Point | null;
  route: readonly Point[] | null;
  /** Участок, который показать крупно; камера переезжает к нему, когда меняется key. */
  focus: { points: readonly Point[]; key: string } | null;
  /** Нажатие на названное помещение или вход. */
  onPick(place: Endpoint): void;
  onFloor(floorId: string): void;
}

/** Ширина полосы слева под столбиком этажей вместе с отступами. */
const COLUMN_STRIP = 60;
/** Полоса снизу под кнопками масштаба вместе с отступами. */
const CONTROLS_STRIP = 52;

/** План этажа с жестами: один палец двигает, два двигают и масштабируют; поверх этажи столбиком слева и кнопки масштаба. */
export function PlanCanvas({ building, floor, targets, start, startEntrance, route, focus, onPick, onFloor }: Props) {
  const t = useTheme();
  const colours = planColours(t);
  const [measured, setSize] = useState({ width: 0, height: 0 });
  const column = building.floors.length > 1 ? COLUMN_STRIP : 0;
  const size = useMemo(() => ({ ...measured, left: column, bottom: CONTROLS_STRIP }), [measured, column]);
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
  // жесты приходят из обработчиков, созданных один раз: актуальные значения читаются отсюда
  const latest = useRef({ size, bounds, fit, current, floor, onPick });
  latest.current = { size, bounds, fit, current, floor, onPick };

  const focused = useRef<string | null>(null);
  useEffect(() => {
    if (focus === null || size.width === 0 || size.height === 0) return;
    const key = `${focus.key}:${size.width}x${size.height}`;
    if (focused.current === key) return;
    focused.current = key;
    setView(focusCamera(focus.points, size, bounds));
  }, [focus, size, bounds]);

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
      const room = shown.rooms.find((r) => (r.ref !== '' || r.title !== undefined) && pointInPolygon(p, r.polygon));
      if (room) {
        latest.current.onPick({ floor: shown, room });
        return;
      }
      // вход это маленькая отметка на стене: попадание засчитывается рядом с ней, при мелком масштабе зона шире
      const reach = Math.max(24, 24 / camera.scale);
      const entrance = shown.entrances?.find(([x, y]) => Math.hypot(p[0] - x, p[1] - y) <= reach);
      if (entrance) latest.current.onPick({ floor: shown, entrance });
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
  const onLayout = (e: LayoutChangeEvent): void => {
    setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height });
    measure();
  };

  // в светлых цветных темах и темах с фото заливка кнопки почти сливается с планом: контур нужен и там
  const pale = !t.dark && (t.photo !== null || t.plan === 'green' || t.plan === 'violet' || t.plan === 'orange');
  const edge = t.softEdge ?? (pale ? `${t.primary}80` : null);

  const control = (label: string, onPress: () => void, wide = false) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      // контур там же, где у прочих мягких кнопок; рамка задана всегда: Android не сбрасывает пропавшие свойства
      style={[styles.control, wide && styles.wide, { borderRadius: t.radius.button, backgroundColor: t.accent, borderWidth: edge === null ? 0 : 1.2, borderColor: edge ?? t.accent }]}
    >
      <Text style={{ color: t.primary, fontSize: wide ? 13 : 20, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );

  return (
    <View testID="plan-frame" style={[styles.frame, { borderRadius: t.radius.button, borderColor: t.border, backgroundColor: colours.background }]}>
      <View testID="plan-canvas" ref={container} onLayout={onLayout} style={[styles.canvas, WEB_OWN_TOUCHES]} {...responder.panHandlers}>
        {size.width > 0 && (
          <Svg width={size.width} height={size.height}>
            <G transform={`translate(${current.tx} ${current.ty}) scale(${current.scale})`}>
              <FloorDrawing floor={floor} context={building.context} targets={targets} start={start} startEntrance={startEntrance} colours={colours} />
              {route !== null && route.length > 0 && (
                <>
                  <Polyline points={route.map((p) => p.join(',')).join(' ')} stroke={colours.route} strokeWidth={6} strokeLinejoin="round" strokeLinecap="round" fill="none" />
                  {/* концы этапа: у двери или у лестницы */}
                  {[route[0], route[route.length - 1]].map(([x, y], i) => (
                    <Circle key={i} cx={x} cy={y} r={7} fill="#FFFFFF" stroke={colours.route} strokeWidth={4} />
                  ))}
                </>
              )}
            </G>
          </Svg>
        )}
      </View>
      {building.floors.length > 1 && (
        <View style={styles.floors} pointerEvents="box-none">
          <FloorColumn floors={building.floors} current={floor.id} onChange={onFloor} room={measured.height} />
        </View>
      )}
      <View style={styles.controls} pointerEvents="box-none">
        {control('+', () => zoom(1.5))}
        {control('−', () => zoom(1 / 1.5))}
        {control('Весь этаж', () => setView(null), true)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  canvas: { flex: 1 },
  floors: { position: 'absolute', left: 8, top: 0, bottom: 0, justifyContent: 'center' },
  controls: { position: 'absolute', right: 8, bottom: 8, flexDirection: 'row', gap: 6 },
  control: { minWidth: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  wide: { paddingHorizontal: 12 },
});
