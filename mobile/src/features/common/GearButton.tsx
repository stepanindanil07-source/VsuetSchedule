import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { quietFace } from './components';
import { useTheme } from './theme';

/** Кнопка настроек в заголовке каждой вкладки. Видимая часть 34 точки, зона нажатия 44. */
export function GearButton({ onPress }: { onPress: () => void }) {
  const t = useTheme();
  const { face, ink } = quietFace(t);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Настройки" onPress={onPress} style={styles.area}>
      {({ pressed }) => (
        <View style={[styles.face, face, { borderRadius: Math.min(t.radius.button, 12), opacity: pressed ? 0.6 : 1 }]}>
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <Circle cx={12} cy={12} r={3} />
            <Path d="M19.4 13.5a7.7 7.7 0 0 0 0-3l2-1.5-2-3.4-2.3 1a7.6 7.6 0 0 0-2.6-1.5L14.2 2.6h-4l-.4 2.5a7.6 7.6 0 0 0-2.6 1.5l-2.3-1-2 3.4 2 1.5a7.7 7.7 0 0 0 0 3l-2 1.5 2 3.4 2.3-1a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.6-1.5l2.3 1 2-3.4z" />
          </Svg>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  area: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  face: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
});
