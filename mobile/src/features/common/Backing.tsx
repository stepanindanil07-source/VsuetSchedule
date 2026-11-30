import { createContext, type ReactNode } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from './theme';

/** true внутри Backing: текст лежит прямо на фоне. */
export const OnPhoto = createContext(false);

/** Снимок темы за всем приложением с затемнением сверху вниз. В темах без фото ничего не рисует. */
export function PhotoBackdrop() {
  const t = useTheme();
  if (t.photo === null) return null;
  return (
    <View testID="backdrop-photo" pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={t.photo} resizeMode="cover" style={styles.photo} />
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
            {t.shade.map((s) => (
              <Stop key={s.offset} offset={s.offset} stopColor="#0A0E18" stopOpacity={s.opacity} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#shade)" />
      </Svg>
    </View>
  );
}

/**
 * Обёртка для текста, который лежит не на карточке, а прямо на фоне. В темах с фото он белый, а на своём фото ещё и на тёмной
 * подложке; в зимних темах он цвета темы на подложке цвета карточки; в остальных темах это обычный блок.
 */
export function Backing({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  if (t.onBackdrop === null) return <View style={style}>{children}</View>;
  const { backing, keepInk } = t.onBackdrop;
  return (
    <View style={[backing !== null && [styles.backing, { backgroundColor: backing }], style]}>
      <OnPhoto.Provider value={!keepInk}>{children}</OnPhoto.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  backing: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
});
