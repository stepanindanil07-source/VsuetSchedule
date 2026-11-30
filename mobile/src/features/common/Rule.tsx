import { StyleSheet, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import type { Theme } from './theme';

/** Фон заголовка или нижних вкладок с чертой темы у нужного края. Пунктир рисуется линией: рамкой с одной стороны его не сделать. */
export function RuledBar({ theme, edge }: { theme: Theme; edge: 'top' | 'bottom' }) {
  const rule = theme.rule!;
  // нижние вкладки чертежа лежат на тёмной плашке, как на рисунке
  const fill = edge === 'top' && theme.backdrop === 'blueprint' ? theme.card : theme.background;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: fill }]}>
      <View style={[styles.line, edge === 'top' ? { top: 0 } : { bottom: 0 }, { height: rule.width }]}>
        {rule.dashed ? (
          <Svg width="100%" height={rule.width}>
            <Line x1="0" y1={rule.width / 2} x2="100%" y2={rule.width / 2} stroke={rule.color} strokeWidth={rule.width} strokeDasharray="8 6" />
          </Svg>
        ) : (
          <View style={{ height: rule.width, backgroundColor: rule.color }} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ line: { position: 'absolute', left: 0, right: 0 } });
