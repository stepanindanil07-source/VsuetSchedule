import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { SearchEntry } from '../../plan/search';
import { SmallButton } from '../common/components';
import { Text, TextInput } from '../common/text';
import { useTheme } from '../common/theme';
import { useTextWidth } from '../common/useTextWidth';

/** Поле «Откуда» или «Куда»: показывает выбранное место, а при нажатии превращается в строку поиска. */
export function PlaceField({ testID, label, value, editing, query, onOpen, onQuery, onClose }: {
  testID: string;
  label: string;
  value: SearchEntry | null;
  editing: boolean;
  query: string;
  onOpen(): void;
  onQuery(text: string): void;
  onClose(): void;
}) {
  const t = useTheme();
  const labelWidth = useTextWidth(58);
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onOpen} style={[styles.field, { borderRadius: t.radius.button, backgroundColor: t.card, borderColor: editing ? t.primary : t.border }]}>
      <Text style={[styles.label, { color: t.muted, minWidth: labelWidth }]}>{label}</Text>
      {editing ? (
        <>
          <TextInput
            testID="search-input"
            autoFocus
            autoCorrect={false}
            value={query}
            onChangeText={onQuery}
            placeholder="номер или название"
            placeholderTextColor={t.muted}
            style={[styles.input, { color: t.text }]}
          />
          <SmallButton label="✕" accessibilityLabel="Закрыть поиск" onPress={onClose} />
        </>
      ) : (
        <View style={styles.value}>
          <Text numberOfLines={1} style={{ color: value ? t.text : t.muted, fontSize: 15, fontWeight: value ? '700' : '400' }}>
            {value ? value.label : 'выбрать'}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

/** Подсказки под полями. */
export function Suggestions({ entries, query, onChoose }: { entries: SearchEntry[]; query: string; onChoose(entry: SearchEntry): void }) {
  const t = useTheme();
  return (
    <ScrollView keyboardShouldPersistTaps="always" style={[styles.list, { borderRadius: t.radius.button, backgroundColor: t.card, borderColor: t.border }]}>
      {entries.length === 0 && (
        <Text style={[styles.empty, { color: t.muted }]}>
          {/\d/.test(query) ? 'Такой аудитории на карте нет: её расположение пока неизвестно.' : 'Ничего не нашлось. Попробуйте номер аудитории или часть названия.'}
        </Text>
      )}
      {entries.map((entry) => (
        <Pressable key={entry.key} accessibilityRole="button" onPress={() => onChoose(entry)} style={styles.item}>
          <Text style={{ color: t.text, fontSize: 15, fontWeight: '700' }}>{entry.label}</Text>
          <Text style={{ color: t.muted, fontSize: 12.5 }}>{entry.detail}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  field: { minHeight: 48, borderWidth: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10 },
  label: { fontSize: 13 },
  value: { flex: 1 },
  input: { flex: 1, fontSize: 15, paddingVertical: 8 },
  list: { flexGrow: 0, flexShrink: 1, borderWidth: StyleSheet.hairlineWidth },
  item: { paddingHorizontal: 14, paddingVertical: 9, minHeight: 48, justifyContent: 'center' },
  empty: { padding: 14, fontSize: 14 },
});
