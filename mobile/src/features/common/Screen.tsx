import type { ReactNode, Ref } from 'react';
import { StyleSheet, View, type HostInstance, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import { sharedBackdrop, useTheme, type Theme } from './theme';

/** Рисунки за содержимым экрана. Фон не прокручивается вместе с содержимым. */
function Drawing({ kind, children }: { kind: string; children: ReactNode }) {
  return (
    <View testID={`backdrop-${kind}`} pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">{children}</Svg>
    </View>
  );
}

const cells = (id: string, step: number, colour: string) => (
  <Pattern id={id} width={step} height={step} patternUnits="userSpaceOnUse">
    <Path d={`M${step} 0H0V${step}`} fill="none" stroke={colour} strokeWidth={1} />
  </Pattern>
);

/** Меловая пыль: бледное пятно с центром в долях экрана. */
const smudge = (id: string, opacity: number) => (
  <RadialGradient id={id} cx="50%" cy="50%" r="50%">
    <Stop offset="0" stopColor="#FFFFFF" stopOpacity={opacity} />
    <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
  </RadialGradient>
);

const BACKDROPS: Record<Theme['backdrop'], ReactNode> = {
  plain: null,
  // эти фоны рисуются один раз за всем приложением (Backing.PhotoBackdrop и Wallpaper)
  photo: null,
  gingham: null,
  clouds: null,
  snow: null,
  cocoa: null,
  garland: null,
  // клетка тетради и красное поле
  grid: (
    <Drawing kind="grid">
      <Defs>{cells('cells', 22, '#C9D8F0')}</Defs>
      <Rect width="100%" height="100%" fill="url(#cells)" />
      <Rect x={30} width={1.5} height="100%" fill="#E58A8A" />
    </Drawing>
  ),
  chalk: (
    <Drawing kind="chalk">
      <Defs>
        {smudge('dust-top', 0.09)}
        {smudge('dust-bottom', 0.07)}
      </Defs>
      <Rect x="-23%" y="-4%" width="90%" height="44%" fill="url(#dust-top)" />
      <Rect x="40%" y="52%" width="80%" height="40%" fill="url(#dust-bottom)" />
    </Drawing>
  ),
  // миллиметровка: частая бледная сетка и редкая яркая
  blueprint: (
    <Drawing kind="blueprint">
      <Defs>
        {cells('fine', 10, 'rgba(160, 200, 255, 0.11)')}
        {cells('bold', 50, 'rgba(160, 200, 255, 0.28)')}
      </Defs>
      <Rect width="100%" height="100%" fill="url(#fine)" />
      <Rect width="100%" height="100%" fill="url(#bold)" />
    </Drawing>
  ),
};

/**
 * Основа экрана: фон темы и содержимое поверх него. `margin` отступает текстом от поля тетради. `style` относится к блоку содержимого,
 * `ref` к нему же (им пользуются экраны с клавиатурой).
 */
export function Screen({ children, margin, style, ref }: { children: ReactNode; margin?: boolean; style?: StyleProp<ViewStyle>; ref?: Ref<HostInstance> }) {
  const t = useTheme();
  return (
    <View style={[styles.fill, { backgroundColor: sharedBackdrop(t) ? 'transparent' : t.background }]}>
      {BACKDROPS[t.backdrop]}
      {/* отступ от поля отдельным блоком: иначе он заменил бы левый отступ самого экрана */}
      <View testID="screen-content" style={[styles.fill, margin && { paddingLeft: t.gutter }]}>
        <View testID="screen-inner" ref={ref} style={[styles.fill, style]}>
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
