import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { findAid, type AidCategory, type AidRow } from '../../domain/documents';
import { Backing } from '../common/Backing';
import { Body, Card, cardShape, Segmented } from '../common/components';
import { Screen } from '../common/Screen';
import { useServices } from '../common/StoreContext';
import { Text, TextInput } from '../common/text';
import { useTheme } from '../common/theme';
import { EmptyScreen, NOT_BUILT, NOT_FOUND } from './EmptyScreen';

/** Таблица матпомощи: найти свою категорию и увидеть, какие документы приложить. */
export function AidScreen() {
  const t = useTheme();
  const pack = useServices().documents?.pack;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<AidCategory | null>(null);
  // сама строка, а не её текст: одна формулировка встречается в разных категориях
  const [open, setOpen] = useState<AidRow | null>(null);
  if (pack === undefined) return <EmptyScreen text={NOT_BUILT} />;
  const rows = findAid(pack.aidRows, query, category);

  return (
    <Screen margin>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <TextInput
        testID="aid-search"
        accessibilityLabel="Поиск своей категории"
        placeholder="Кто вы или что случилось?"
        placeholderTextColor={t.muted}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        style={[styles.input, { borderRadius: t.radius.button, color: t.text, backgroundColor: t.card, borderColor: t.border }]}
      />
      <Backing>
        <Body muted>Категория</Body>
      </Backing>
      <Segmented
        stretch
        options={[{ label: 'Все', value: null as AidCategory | null }, ...(['I', 'II', 'III'] as const).map((c) => ({ label: c, value: c as AidCategory | null }))]}
        value={category}
        onChange={setCategory}
      />
      {rows.map((row) => {
        const shown = open === row;
        return (
          <Pressable
            key={pack.aidRows.indexOf(row)}
            accessibilityRole="button"
            accessibilityLabel={`${row.who}, категория ${row.category}`}
            accessibilityState={{ expanded: shown }}
            onPress={() => setOpen(shown ? null : row)}
            style={[styles.row, cardShape(t)]}
          >
            <Text style={[styles.who, { color: t.text }]}>{row.who}</Text>
            <Text style={[styles.category, { color: t.muted }]}>{`Категория ${row.category}`}</Text>
            {shown &&
              row.documents.map((doc) => (
                <Text key={doc} style={[styles.document, { color: t.text }]}>{`• ${doc}`}</Text>
              ))}
          </Pressable>
        );
      })}
      {rows.length === 0 && (
        <Card>
          <Body muted>{NOT_FOUND}</Body>
        </Card>
      )}
    </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 8, paddingBottom: 32 },
  input: { borderWidth: StyleSheet.hairlineWidth, minHeight: 48, paddingHorizontal: 14, fontSize: 16 },
  row: { padding: 14, gap: 4 },
  who: { fontSize: 15, lineHeight: 21 },
  category: { fontSize: 13 },
  document: { fontSize: 14, lineHeight: 20, marginTop: 4 },
});
