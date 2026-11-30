import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Pattern, Rect, Stop } from 'react-native-svg';
import { useTheme, WALLPAPERS, type Theme, type Wallpapered } from './theme';
import { Cocoa, Fir, Flake, FLAKES, GarlandWire, Moon, SnowDots, WinterGround, WINTER_TONES } from './winterArt';

/**
 * Рисунки милых тем, всё кодом: фон один на всё приложение (клетка с бантиками или небо с облаками), украшение в шапках вкладок и
 * кусочки для плиток в настройках.
 */

/** Клетка: на бледной основе полупрозрачные полосы в две стороны. */
const GINGHAM = { base: '#FFF3F6', stripe: '#F48FB1', opacity: 0.13, step: 28 };
/** Небо сверху вниз. */
const SKY = [
  { offset: 0, colour: '#CFC8FF' },
  { offset: 0.45, colour: '#F3D3F2' },
  { offset: 0.72, colour: '#FFE1E6' },
  { offset: 1, colour: '#FFEEDB' },
];
const BOW = '#E7739A';

const kindOf = (backdrop: Theme['backdrop']): Wallpapered | null => WALLPAPERS.find((kind) => kind === backdrop) ?? null;

/** Цвет полупрозрачного слоя поверх непрозрачного, «#RRGGBB». */
function over(back: string, layer: string, opacity: number): string {
  const channel = (colour: string, i: number): number => parseInt(colour.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(channel(back, i) * (1 - opacity) + channel(layer, i) * opacity).toString(16).padStart(2, '0')).join('')}`;
}

/** Цвета участков фона, на которых может лежать надпись: по ним проверяется, что она читается. */
export function wallpaperTones(backdrop: Theme['backdrop']): string[] {
  if (backdrop === 'clouds') return [...SKY.map((s) => s.colour), '#FFFFFF'];
  if (backdrop === 'snow' || backdrop === 'cocoa' || backdrop === 'garland') return WINTER_TONES[backdrop];
  if (backdrop !== 'gingham') return [];
  const single = over(GINGHAM.base, GINGHAM.stripe, GINGHAM.opacity);
  return [GINGHAM.base, single, over(single, GINGHAM.stripe, GINGHAM.opacity)];
}

const Bow = ({ x, y, s, opacity = 1, angle = 0 }: { x: number; y: number; s: number; opacity?: number; angle?: number }) => (
  <G transform={`translate(${x} ${y}) rotate(${angle}) scale(${s})`} fill={BOW} opacity={opacity}>
    <Path d="M0 0C-6 -11 -20 -14 -21 -4C-22 6 -9 8 0 0Z" />
    <Path d="M0 0C6 -11 20 -14 21 -4C22 6 9 8 0 0Z" />
    <Path d="M-2 2C-5 9 -10 14 -14 19L-8 18L-6 23C-3 16 0 9 1 3Z" />
    <Path d="M2 2C5 9 10 14 14 19L8 18L6 23C3 16 0 9 -1 3Z" />
    <Ellipse rx={4.5} ry={5} />
  </G>
);

const Cloud = ({ x, y, s, opacity = 1 }: { x: number; y: number; s: number; opacity?: number }) => (
  <G transform={`translate(${x} ${y}) scale(${s})`} fill="#FFFFFF" opacity={opacity}>
    <Ellipse cx={0} cy={8} rx={44} ry={17} />
    <Circle cx={-17} cy={0} r={18} />
    <Circle cx={9} cy={-8} r={24} />
    <Circle cx={28} cy={5} r={15} />
  </G>
);

const Spark = ({ x, y, s }: { x: number; y: number; s: number }) => (
  <Path transform={`translate(${x} ${y}) scale(${s})`} fill="#FFFFFF" d="M0 -9Q1.6 -1.6 9 0Q1.6 1.6 0 9Q-1.6 1.6 -9 0Q-1.6 -1.6 0 -9Z" />
);

/** Основа фона без украшений. `id` различает определения рисунка на одном экране. */
function Ground({ kind, id, step = GINGHAM.step }: { kind: Wallpapered; id: string; step?: number }) {
  if (kind === 'snow' || kind === 'cocoa' || kind === 'garland') return <WinterGround kind={kind} id={id} />;
  if (kind === 'clouds') {
    return (
      <>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            {SKY.map((s) => (
              <Stop key={s.offset} offset={s.offset} stopColor={s.colour} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </>
    );
  }
  return (
    <>
      <Defs>
        <Pattern id={id} width={step} height={step} patternUnits="userSpaceOnUse">
          <Rect width={step / 2} height={step} fill={GINGHAM.stripe} opacity={GINGHAM.opacity} />
          <Rect width={step} height={step / 2} fill={GINGHAM.stripe} opacity={GINGHAM.opacity} />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill={GINGHAM.base} />
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </>
  );
}

/** Места украшений в долях экрана: в нижней части, где реже лежат карточки, но выше подсказок у самых вкладок. */
const BOWS: Array<[number, number, number, number, number]> = [
  [0.09, 0.78, 0.9, 0.35, -18],
  [0.85, 0.71, 0.8, 0.35, 20],
  [0.18, 0.64, 0.55, 0.3, 8],
];
const CLOUDS: Array<[number, number, number, number]> = [
  [0.13, 0.76, 1.25, 0.9],
  [0.83, 0.85, 1, 0.85],
  [0.49, 0.67, 0.6, 0.65],
];
const SPARKS: Array<[number, number, number]> = [
  [0.08, 0.63, 0.6], [0.3, 0.88, 0.85], [0.42, 0.79, 0.45], [0.58, 0.74, 0.6], [0.69, 0.62, 0.45], [0.93, 0.66, 0.85],
  [0.74, 0.79, 0.45], [0.22, 0.71, 0.45], [0.55, 0.9, 0.6], [0.95, 0.77, 0.45],
];

/** Фон милой темы за всем приложением. В остальных темах ничего не рисует. */
export function Wallpaper() {
  const kind = kindOf(useTheme().backdrop);
  const { width, height } = useWindowDimensions();
  if (kind === null) return null;
  return (
    <View testID={`backdrop-${kind}`} pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Ground kind={kind} id={`wall-${kind}`} />
        {kind === 'gingham' && BOWS.map(([x, y, s, opacity, angle]) => <Bow key={`${x}:${y}`} x={x * width} y={y * height} s={s} opacity={opacity} angle={angle} />)}
        {kind === 'clouds' && CLOUDS.map(([x, y, s, opacity]) => <Cloud key={`${x}:${y}`} x={x * width} y={y * height} s={s} opacity={opacity} />)}
        {kind === 'clouds' && SPARKS.map(([x, y, s]) => <Spark key={`${x}:${y}`} x={x * width} y={y * height} s={s} />)}
        {kind === 'snow' && <SnowScene width={width} height={height} />}
        {kind === 'cocoa' && <CocoaScene width={width} height={height} />}
        {kind === 'garland' && <NightScene width={width} height={height} />}
      </Svg>
    </View>
  );
}

/** Украшение в шапке вкладки: между заголовком и шестерёнкой. */
export function HeaderOrnament() {
  const kind = kindOf(useTheme().backdrop);
  const { width } = useWindowDimensions();
  if (kind === null) return null;
  return (
    <View testID={`ornament-${kind}`} pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.ornament, { left: width * 0.54 }]}>
        <Svg width={ORNAMENT.width} height={ORNAMENT.height}>
          {kind === 'gingham' && <Bow x={70} y={24} s={1.1} opacity={0.95} angle={12} />}
          {kind === 'clouds' && (
            <>
              <Cloud x={86} y={28} s={0.75} opacity={0.95} />
              <Spark x={28} y={16} s={0.55} />
              <Spark x={40} y={36} s={0.45} />
              <Spark x={14} y={44} s={0.4} />
            </>
          )}
          {kind === 'snow' && (
            <>
              <Flake x={80} y={26} r={16} colour="#FFFFFF" />
              <Flake x={50} y={42} r={8} colour="#FFFFFF" angle={20} />
              <SnowDots dots={[[24, 18, 2.4], [112, 44, 2.8], [100, 12, 1.8]]} colour="#FFFFFF" />
            </>
          )}
          {kind === 'cocoa' && <GarlandWire from={4} to={126} y={10} sag={16} bulbs={5} palette="warm" />}
          {kind === 'garland' && <GarlandWire from={0} to={130} y={8} sag={18} bulbs={6} palette="night" glow />}
        </Svg>
      </View>
    </View>
  );
}

/** Кусочек фона для плитки темы в настройках. */
export function Swatch({ backdrop }: { backdrop: Theme['backdrop'] }) {
  const kind = kindOf(backdrop);
  if (kind === null) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Ground kind={kind} id={`swatch-${kind}`} step={16} />
        {kind === 'gingham' && <Bow x={76} y={15} s={0.55} angle={12} />}
        {kind === 'clouds' && (
          <>
            <Cloud x={72} y={14} s={0.35} />
            <Spark x={18} y={16} s={0.5} />
            <Spark x={26} y={48} s={0.4} />
          </>
        )}
        {kind === 'snow' && (
          <>
            <Flake x={20} y={16} r={8} colour="#FFFFFF" />
            <Fir x={80} base={58} s={0.45} colour="#6E9DA6" snow="#FFFFFF" />
          </>
        )}
        {kind === 'cocoa' && (
          <>
            <GarlandWire from={4} to={92} y={2} sag={7} bulbs={4} palette="warm" small />
            <Cocoa x={78} y={48} s={0.3} />
          </>
        )}
        {kind === 'garland' && (
          <>
            <GarlandWire from={4} to={92} y={2} sag={7} bulbs={5} palette="night" small />
            <Moon x={18} y={36} s={0.45} />
            <Fir x={80} base={58} s={0.42} colour="#1F4A55" snow="#C9D8F0" />
          </>
        )}
      </Svg>
    </View>
  );
}

/** Нижние сцены зимних тем: стоят над нижними вкладками, середина свободна. */
const BOTTOM = 96;
const sky = (width: number, height: number, list: Array<[number, number, number]>): Array<[number, number, number]> => list.map(([x, y, r]) => [x * width, y * height, r]);

function SnowScene({ width, height }: { width: number; height: number }) {
  const base = height - BOTTOM;
  return (
    <>
      <SnowDots dots={sky(width, height, FLAKES)} colour="#FFFFFF" />
      <Flake x={width * 0.11} y={height * 0.68} r={15} colour="#FFFFFF" angle={12} />
      <Flake x={width * 0.87} y={height * 0.63} r={11} colour="#FFFFFF" />
      <Fir x={width * 0.1} base={base} s={0.95} colour="#6E9DA6" snow="#FFFFFF" />
      <Fir x={width * 0.22} base={base + 6} s={0.62} colour="#89B3BA" snow="#FFFFFF" />
      <Fir x={width * 0.88} base={base - 4} s={1.1} colour="#6E9DA6" snow="#FFFFFF" />
      <Fir x={width * 0.77} base={base + 8} s={0.55} colour="#89B3BA" snow="#FFFFFF" />
    </>
  );
}

function CocoaScene({ width, height }: { width: number; height: number }) {
  return (
    <>
      <Flake x={width * 0.1} y={height * 0.67} r={13} colour="#D8B39A" opacity={0.7} />
      <Flake x={width * 0.9} y={height * 0.62} r={10} colour="#D8B39A" opacity={0.6} angle={22} />
      <Flake x={width * 0.7} y={height * 0.78} r={12} colour="#D8B39A" opacity={0.55} />
      <Cocoa x={width * 0.17} y={height - BOTTOM - 26} s={0.95} />
    </>
  );
}

function NightScene({ width, height }: { width: number; height: number }) {
  const base = height - BOTTOM;
  return (
    <>
      <SnowDots dots={sky(width, height, FLAKES)} colour="#FFFFFF" opacity={0.5} />
      <Moon x={width * 0.55} y={base - 56} s={1} />
      <Fir x={width * 0.1} base={base} s={1} colour="#1F4A55" snow="#C9D8F0" />
      <Fir x={width * 0.22} base={base + 6} s={0.62} colour="#2A5A63" snow="#C9D8F0" />
      <Fir x={width * 0.88} base={base - 4} s={1.15} colour="#1F4A55" snow="#C9D8F0" />
      <Circle cx={width * 0.1} cy={base - 84} r={4} fill="#FFC857" />
    </>
  );
}

const ORNAMENT = { width: 130, height: 56 };

const styles = StyleSheet.create({ ornament: { position: 'absolute', bottom: 0, width: ORNAMENT.width, height: ORNAMENT.height } });
