import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { RoomOption } from '../../plan/areas';
import { cardShape, SmallButton } from '../common/components';
import { Text } from '../common/text';
import { useTheme } from '../common/theme';

/** Варианты под планом, когда номер есть в разных местах: нажатие показывает вариант, «Вести сюда» есть только у выбранного. */
export function RoomChooser({ title, options, selected, onSelect, onLead }: {
  title: string;
  options: readonly RoomOption[];
  selected: number | null;
  onSelect(index: number): void;
  onLead(index: number): void;
}) {
  const t = useTheme();
  return (
    <View style={[styles.card, cardShape(t)]}>
      <Text style={[styles.title, { color: t.text }]}>{`${title}: выберите из списка`}</Text>
      <Text style={[styles.note, { color: t.muted }]}>Номер есть в нескольких местах</Text>
      <ScrollView style={styles.list}>
        {options.map((option, i) => {
          const on = i === selected;
          return (
            <View key={i} style={styles.line}>
              <Pressable testID={`room-option-${i}`} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onSelect(i)} style={styles.option}>
                {/* кружок: выбрать можно один вариант, квадрат читался бы как галочка */}
                <View testID="room-mark" style={[styles.mark, { borderColor: on ? t.primary : t.muted }]}>
                  {/* точка появляется заново: перекрашенная из прозрачной теряла на Android скругление и становилась квадратом */}
                  {on && <View testID="room-dot" style={[styles.dot, { backgroundColor: t.primary }]} />}
                </View>
                <View style={styles.words}>
                  <Text style={{ color: t.text, fontSize: 15, fontWeight: on ? '700' : '500' }}>{option.label}</Text>
                  {option.title !== null && <Text style={[styles.note, { color: t.muted }]}>{option.title}</Text>}
                  {option.reason !== null && <Text style={[styles.note, { color: t.muted }]}>{option.reason}</Text>}
                </View>
              </Pressable>
              {on && <SmallButton tone="primary" label="Вести сюда" onPress={() => onLead(i)} />}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, gap: 4 },
  title: { fontSize: 16, fontWeight: '700' },
  // при многих вариантах и крупном шрифте список прокручивается, а план остаётся виден
  list: { flexGrow: 0, maxHeight: 220 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  option: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  mark: { width: 18, height: 18, borderWidth: 2, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  words: { flex: 1 },
  note: { fontSize: 12.5 },
});
