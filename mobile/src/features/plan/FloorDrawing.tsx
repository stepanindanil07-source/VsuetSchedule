import { memo } from 'react';
import { Circle, G, Path, Polygon, Polyline, Text as SvgText } from 'react-native-svg';
import { PLAN_COLORS, roomLabel, roomStyle } from '../../plan/appearance';
import { HEADINGS, inwardHeading } from '../../plan/grid';
import type { PlanFloor, PlanRoom, Point } from '../../plan/types';

const points = (polygon: readonly Point[]): string => polygon.map((p) => p.join(',')).join(' ');
const path = (loops: ReadonlyArray<readonly Point[]>): string => loops.map((loop) => `M${loop.map((p) => p.join(' ')).join('L')}Z`).join('');

interface Props {
  floor: PlanFloor;
  context?: ReadonlyArray<readonly Point[]>;
  /** Помещения этого этажа с номером нужной аудитории. */
  targets: readonly PlanRoom[];
  start: PlanRoom | null;
  /** Вход, отмеченный как «я здесь». */
  startEntrance?: Point | null;
}



/**
 * Неподвижная часть плана этажа. Запоминается целиком: при движении карты меняется только общий сдвиг и масштаб снаружи, а сотни
 * фигур и подписей не пересобираются.
 */
export const FloorDrawing = memo(function FloorDrawing({ floor, context, targets, start, startEntrance }: Props) {
  const outline = floor.outline ? path(floor.outline) : null;
  return (
    <G>
      {context?.map((shape, i) => (
        <Path key={`c${i}`} d={path([shape])} fill={PLAN_COLORS.contextFill} stroke={PLAN_COLORS.contextLine} strokeWidth={3} strokeLinejoin="round" />
      ))}
      {outline !== null ? (
        <>
          {/* сначала широкая обводка, поверх заливка: видна только внешняя половина, контур везде одной толщины */}
          <Path d={outline} fill="none" stroke={PLAN_COLORS.wall} strokeWidth={7} strokeLinejoin="round" />
          <Path d={outline} fill={PLAN_COLORS.floor} fillRule="evenodd" />
        </>
      ) : (
        // стен в данных нет (демо-план): приблизительный контур, комнаты и коридоры, расширенные сначала цветом стен, затем цветом пола
        <>
          {floor.rooms.map((r, i) => (
            <Polygon key={`w${i}`} points={points(r.polygon)} fill={PLAN_COLORS.wall} stroke={PLAN_COLORS.wall} strokeWidth={46} strokeLinejoin="round" />
          ))}
          {floor.corridors.map((c, i) => (
            <Polyline key={`wc${i}`} points={points(c)} stroke={PLAN_COLORS.wall} strokeWidth={96} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          ))}
          {floor.rooms.map((r, i) => (
            <Polygon key={`f${i}`} points={points(r.polygon)} fill={PLAN_COLORS.floor} stroke={PLAN_COLORS.floor} strokeWidth={36} strokeLinejoin="round" />
          ))}
          {floor.corridors.map((c, i) => (
            <Polyline key={`fc${i}`} points={points(c)} stroke={PLAN_COLORS.floor} strokeWidth={86} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          ))}
        </>
      )}
      {floor.rooms.map((r, i) => {
        const style = roomStyle(r);
        const fill = targets.includes(r) ? PLAN_COLORS.target : r === start ? PLAN_COLORS.start : style.fill;
        return <Polygon key={`r${i}`} points={points(r.polygon)} fill={fill} stroke={style.stroke} strokeWidth={1.5} />;
      })}
      {floor.walls?.map(([a, b], i) => (
        <Polyline key={`iw${i}`} points={points([a, b])} stroke={PLAN_COLORS.wall} strokeWidth={3.5} strokeLinecap="square" fill="none" />
      ))}
      {floor.stairs.map(([x, y], i) => (
        // значок лестницы: ступеньки в квадрате 18×18, чтобы помещался в узкие ниши
        <Path key={`s${i}`} d={`M${x - 9} ${y + 9}H${x - 3}V${y + 3}H${x + 3}V${y - 3}H${x + 9}V${y - 9}`} stroke={PLAN_COLORS.stair} strokeWidth={3.5} fill="none" strokeLinejoin="round" />
      ))}
      {floor.entrances?.map((entrance, i) => {
        const [x, y] = entrance;
        // подпись снаружи здания: не закрывает ни помещения, ни линию маршрута
        const [dx, dy] = HEADINGS[inwardHeading(floor, entrance)];
        const chosen = startEntrance === entrance;
        return (
          <G key={`e${i}`} testID="entrance">
            <Circle cx={x} cy={y} r={chosen ? 13 : 10} fill={chosen ? PLAN_COLORS.start : PLAN_COLORS.entrance} stroke="#FFFFFF" strokeWidth={3} />
            <SvgText x={x - dx * 24} y={y - dy * 20 + 5} fontSize={15} fill={PLAN_COLORS.entranceLabel} textAnchor="middle" fontWeight="700">
              Вход
            </SvgText>
          </G>
        );
      })}
      {floor.rooms.map((r, i) => {
        const label = roomLabel(r);
        if (label === null) return null;
        const lines = label.lines.map((line, n) => (
          <SvgText key={n} x={line.x} y={line.y} fontSize={line.size} fill={PLAN_COLORS.label} textAnchor="middle" fontWeight={line.bold ? '700' : '400'}>
            {line.text}
          </SvgText>
        ));
        return (
          <G key={`t${i}`} transform={label.turn ? `rotate(-90 ${label.turn[0]} ${label.turn[1]})` : undefined}>
            {lines}
          </G>
        );
      })}
    </G>
  );
});
