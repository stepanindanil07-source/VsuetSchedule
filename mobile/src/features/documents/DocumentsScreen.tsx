import { NavigationContext } from '@react-navigation/native';
import { useContext, useEffect, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import { todayIso } from '../../domain/dates';
import { nearPack, searchPack, studyYear, yearEnd, type Situation } from '../../domain/documents';
import { Backing } from '../common/Backing';
import { Banner, Card, Body, Heading, SmallButton } from '../common/components';
import { Screen } from '../common/Screen';
import { useServices } from '../common/StoreContext';
import { TextInput } from '../common/text';
import { useTheme } from '../common/theme';
import { DocumentCard } from './DocumentRow';
import { ListRow } from './ListRow';
import { EmptyScreen, NOT_BUILT, NOT_FOUND } from './EmptyScreen';
import type { DocRoute } from './routes';

/** Вкладка «Документы»: поиск по задаче, «Частое», разделы и все бланки. */
export function DocumentsScreen({ onOpen }: { onOpen(route: DocRoute): void }) {
  const t = useTheme();
  const pack = useServices().documents?.pack;
  const [query, setQuery] = useState('');
  // системная «назад» сначала очищает поиск и только потом уходит с вкладки
  const navigation = useContext(NavigationContext);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (query === '' || (navigation !== undefined && !navigation.isFocused())) return false;
      setQuery('');
      return true;
    });
    return () => subscription.remove();
  }, [query, navigation]);
  if (pack === undefined) return <EmptyScreen text={NOT_BUILT} />;

  const searching = query.trim() !== '';
  const found = searchPack(pack, query);
  const near = searching ? nearPack(pack, query) : [];
  const open = (s: Situation) => <ListRow key={s.id} title={s.title} onPress={() => onOpen({ name: 'Situation', id: s.id })} />;
  const featured = pack.featured.flatMap((id) => pack.situations.filter((s) => s.id === id));

  return (
    <Screen margin>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <TextInput
        testID="doc-search"
        accessibilityLabel="Поиск по документам"
        placeholder="Что нужно сделать?"
        placeholderTextColor={t.muted}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        style={[styles.input, { borderRadius: t.radius.button, color: t.text, backgroundColor: t.card, borderColor: t.border }]}
      />
      {todayIso() > yearEnd(pack) && <Banner>{`Данные ${studyYear(pack)} учебного года. Суммы и сроки могли измениться.`}</Banner>}
      {searching ? (
        <>
          {found.situations.map(open)}
          {found.documents.map((doc) => (
            <DocumentCard key={doc.id} doc={doc} />
          ))}
          {near.length > 0 && (
            <Backing>
              <Body muted>Точного совпадения нет, вот похожее</Body>
            </Backing>
          )}
          {near.map(open)}
          {found.situations.length === 0 && found.documents.length === 0 && near.length === 0 && (
            <Card>
              <Body muted>{NOT_FOUND}</Body>
              <Body muted>Попробуйте одно слово, например «стипендия», «академ» или «общежитие».</Body>
            </Card>
          )}
        </>
      ) : (
        <>
          {featured.length > 0 && (
            <Backing>
              <Heading>Частое</Heading>
            </Backing>
          )}
          {featured.map(open)}
          <Backing>
            <Heading>Разделы</Heading>
          </Backing>
          {pack.categories.map((c) => (
            <ListRow key={c.id} title={c.title} count={pack.situations.filter((s) => s.categoryId === c.id).length} onPress={() => onOpen({ name: 'Category', id: c.id })} />
          ))}
          <View style={styles.all}>
            <SmallButton label="Все бланки" onPress={() => onOpen({ name: 'Forms' })} />
            <SmallButton label="Положения и приказы" onPress={() => onOpen({ name: 'Library' })} />
          </View>
        </>
      )}
    </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 8, paddingBottom: 32 },
  input: { borderWidth: StyleSheet.hairlineWidth, minHeight: 48, paddingHorizontal: 14, fontSize: 16 },
  all: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, marginTop: 4 },
});
