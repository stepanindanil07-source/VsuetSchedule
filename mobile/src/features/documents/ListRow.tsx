import { Pressable, StyleSheet } from 'react-native';
import { cardShape } from '../common/components';
import { Text } from '../common/text';
import { useTheme } from '../common/theme';

/** Строка списка, ведущая дальше: карточка со стрелкой; `count`: сколько ситуаций внутри раздела. */
export function ListRow({ title, count, onPress }: { title: string; count?: number; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count === undefined ? title : `${title}, ситуаций: ${count}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, cardShape(t), { opacity: pressed ? 0.7 : 1 }]}
    >
      <Text style={[styles.title, { color: t.text }]}>{title}</Text>
      {count !== undefined && <Text style={[styles.count, { color: t.muted }]}>{count}</Text>}
      <Text style={[styles.arrow, { color: t.primary }]}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, paddingVertical: 10 },
  title: { flex: 1, fontSize: 15, lineHeight: 20 },
  count: { fontSize: 13 },
  arrow: { fontSize: 18, fontWeight: '700' },
});
