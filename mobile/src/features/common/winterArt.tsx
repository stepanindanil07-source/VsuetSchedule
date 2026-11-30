import { Circle, Defs, Ellipse, G, LinearGradient, Path, Pattern, Rect, Stop } from 'react-native-svg';

/** Детали зимних фонов, всё кодом: небо и вязаный узор, снежинки, ёлки, гирлянда, кружка и месяц. */

type Winter = 'snow' | 'cocoa' | 'garland';

const SKIES: Record<'snow' | 'garland', Array<[number, string]>> = {
  snow: [[0, '#B9DCF2'], [0.55, '#D3E9F8'], [1, '#EAF6FF']],
  garland: [[0, '#151D3B'], [0.6, '#222D57'], [1, '#2C3A68']],
};
const KNIT = { base: '#F6E9DD', thread: '#C99B7A', opacity: 0.16 };

/** Цвета участков, на которых может лежать надпись (узор «Какао»: основа и нить поверх неё). */
export const WINTER_TONES: Record<Winter, string[]> = {
  snow: [...SKIES.snow.map(([, colour]) => colour), '#FFFFFF'],
  cocoa: [KNIT.base, '#EFDCCD'],
  garland: SKIES.garland.map(([, colour]) => colour),
};

export function WinterGround({ kind, id }: { kind: Winter; id: string }) {
  if (kind === 'cocoa') {
    return (
      <>
        <Defs>
          <Pattern id={id} width={18} height={16} patternUnits="userSpaceOnUse">
            <Path d="M2 2L9 10L16 2" stroke={KNIT.thread} strokeWidth={3.4} fill="none" strokeLinecap="round" opacity={KNIT.opacity} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={KNIT.base} />
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </>
    );
  }
  return (
    <>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          {SKIES[kind].map(([offset, colour]) => (
            <Stop key={offset} offset={offset} stopColor={colour} />
          ))}
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </>
  );
}

/** Снежные точки: доли экрана и радиус. */
export const FLAKES: Array<[number, number, number]> = [
  [0.06, 0.12, 1.6], [0.31, 0.09, 2.4], [0.72, 0.15, 1.8], [0.93, 0.2, 2.8], [0.16, 0.27, 2.2], [0.55, 0.24, 1.4], [0.83, 0.34, 2],
  [0.04, 0.43, 2.8], [0.42, 0.38, 1.6], [0.96, 0.48, 1.6], [0.27, 0.55, 2], [0.65, 0.57, 2.6], [0.12, 0.61, 1.4], [0.48, 0.66, 2.2],
  [0.78, 0.69, 1.6], [0.34, 0.73, 2.8], [0.62, 0.79, 1.8], [0.92, 0.74, 2.2], [0.46, 0.84, 1.4],
];

export const SnowDots = ({ dots, colour, opacity = 0.9 }: { dots: Array<[number, number, number]>; colour: string; opacity?: number }) => (
  <G fill={colour} opacity={opacity}>
    {dots.map(([x, y, r]) => (
      <Circle key={`${x}:${y}`} cx={x} cy={y} r={r} />
    ))}
  </G>
);

export const Flake = ({ x, y, r, colour, opacity = 1, angle = 0 }: { x: number; y: number; r: number; colour: string; opacity?: number; angle?: number }) => (
  <G transform={`translate(${x} ${y}) rotate(${angle})`} stroke={colour} strokeWidth={r > 12 ? 2 : 1.5} strokeLinecap="round" fill="none" opacity={opacity}>
    {[0, 60, 120, 180, 240, 300].map((turn) => (
      <Path key={turn} transform={`rotate(${turn})`} d={`M0 0V${-r}M0 ${-r * 0.62}L${-r * 0.26} ${-r * 0.86}M0 ${-r * 0.62}L${r * 0.26} ${-r * 0.86}`} />
    ))}
  </G>
);

const TIERS: Array<[number, number, number]> = [[0, 30, 52], [-24, 25, 44], [-46, 19, 36]];

export const Fir = ({ x, base, s, colour, snow }: { x: number; base: number; s: number; colour: string; snow: string }) => (
  <G transform={`translate(${x} ${base}) scale(${s})`}>
    <Rect x={-5} y={-4} width={10} height={14} rx={2} fill="#7A5A44" />
    {TIERS.map(([lift, half, tall]) => (
      <G key={lift}>
        <Path d={`M0 ${lift - tall}L${half} ${lift}Q0 ${lift + 9} ${-half} ${lift}Z`} fill={colour} />
        <Path
          d={`M0 ${lift - tall}L${half * 0.42} ${lift - tall * 0.56}Q${half * 0.1} ${lift - tall * 0.66} 0 ${lift - tall * 0.54}Q${-half * 0.14} ${lift - tall * 0.68} ${-half * 0.42} ${lift - tall * 0.56}Z`}
          fill={snow}
        />
      </G>
    ))}
  </G>
);

const BULBS = { warm: ['#E8A23D', '#C2564B', '#7E9B6A'], night: ['#FFC857', '#FF8C69', '#9BE0C1', '#8FC7FF'] };
const WIRE = { warm: '#8A6A55', night: '#6B7390' };

/** Провисший провод с лампочками; `glow` рисует свечение вокруг них. */
export function GarlandWire({ from, to, y, sag, bulbs, palette, glow, small }: { from: number; to: number; y: number; sag: number; bulbs: number; palette: 'warm' | 'night'; glow?: boolean; small?: boolean }) {
  const mid = (from + to) / 2;
  const s = small ? 0.65 : 1;
  return (
    <G>
      <Path d={`M${from} ${y}Q${mid} ${y + sag * 2} ${to} ${y}`} stroke={WIRE[palette]} strokeWidth={1.4} fill="none" />
      {Array.from({ length: bulbs }, (_, i) => {
        const at = (i + 0.5) / bulbs;
        const x = (1 - at) ** 2 * from + 2 * (1 - at) * at * mid + at ** 2 * to;
        const wire = (1 - at) ** 2 * y + 2 * (1 - at) * at * (y + sag * 2) + at ** 2 * y;
        const colour = BULBS[palette][i % BULBS[palette].length];
        return (
          <G key={i}>
            {glow && <Circle cx={x} cy={wire + 8 * s} r={11 * s} fill={colour} opacity={0.22} />}
            <Rect x={x - 2.2 * s} y={wire - 1} width={4.4 * s} height={5 * s} rx={1} fill={WIRE[palette]} />
            <Ellipse cx={x} cy={wire + 9 * s} rx={4.6 * s} ry={6.4 * s} fill={colour} />
          </G>
        );
      })}
    </G>
  );
}

/** Кружка какао с зефирками и паром. */
export const Cocoa = ({ x, y, s }: { x: number; y: number; s: number }) => (
  <G transform={`translate(${x} ${y}) scale(${s})`}>
    {[-13, 3, 18].map((dx) => (
      <Path key={dx} d={`M${dx} -50c-8 -9 8 -15 0 -26`} stroke="#D9B8A0" strokeWidth={3} fill="none" strokeLinecap="round" opacity={0.8} />
    ))}
    <Path d="M30 -16c20 -2 20 28 -2 27" stroke="#C2564B" strokeWidth={8} fill="none" />
    <Path d="M-32 -27H32V8C32 24 20 32 0 32S-32 24 -32 8Z" fill="#C2564B" />
    <Ellipse cy={-27} rx={32} ry={8} fill="#7A4A32" />
    {([[-24, -36, -12], [-7, -40, 8], [9, -35, 18]] as const).map(([mx, my, turn]) => (
      <Rect key={mx} x={mx} y={my} width={15} height={11} rx={4} fill="#FFF8F0" transform={`rotate(${turn} ${mx + 7} ${my + 5})`} />
    ))}
    <Flake x={0} y={6} r={13} colour="#FFF1E6" />
  </G>
);

export const Moon = ({ x, y, s }: { x: number; y: number; s: number }) => (
  <Path transform={`translate(${x} ${y}) scale(${s})`} d="M-6 -24a24 24 0 1 0 24 36a29 29 0 0 1 -24 -36Z" fill="#FFE7A8" />
);
