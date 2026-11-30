import { Pressable, StyleSheet, View } from 'react-native';
import { levelLabel } from '../../plan/navigate';
import type { PlanFloor } from '../../plan/types';
import { Text } from '../common/text';
import { solid, useTheme } from '../common/theme';

/** Переключатель этажей столбиком на карте: верхний этаж сверху, как в здании. */
/** Высота кнопки этажа: обычная и самая малая, по которой ещё легко попасть. */
const FLOOR = 40;
const SMALLEST = 28;

/** `room`: высота карты; на низком экране кнопки сжимаются, чтобы все этажи помещались. */
export function FloorColumn({ floors, current, onChange, room }: { floors: readonly PlanFloor[]; current: string; onChange(floorId: string): void; room?: number }) {
  const t = useTheme();
  const downwards = [...floors].sort((a, b) => b.level - a.level);
  const height = room ? Math.min(FLOOR, Math.max(SMALLEST, Math.floor((room - 16) / floors.length))) : FLOOR;
  return (
    <View testID="floor-column" style={[styles.column, { borderRadius: t.radius.button, backgroundColor: solid(t.card), borderColor: t.border }]}>
      {downwards.map((floor) => {
        const selected = floor.id === current;
        return (
          <Pressable
            key={floor.id}
            accessibilityRole="button"
            accessibilityLabel={`Этаж ${levelLabel(floor.level)}`}
            accessibilityState={{ selected }}
            onPress={() => onChange(floor.id)}
            style={[styles.floor, { height }, selected && { backgroundColor: t.primary }]}
          >
            <Text style={[styles.label, { color: selected ? t.onPrimary : t.primary }]}>{levelLabel(floor.level)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  floor: { width: 44, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 15, fontWeight: '700' },
});
