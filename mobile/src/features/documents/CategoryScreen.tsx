import { ScrollView, StyleSheet } from 'react-native';
import { Screen } from '../common/Screen';
import { useServices } from '../common/StoreContext';
import { ListRow } from './ListRow';
import { EmptyScreen, NOT_FOUND } from './EmptyScreen';
import type { DocRoute } from './routes';

/** Ситуации одного раздела. */
export function CategoryScreen({ categoryId, onOpen }: { categoryId: string; onOpen(route: DocRoute): void }) {
  const situations = useServices().documents?.pack.situations.filter((s) => s.categoryId === categoryId) ?? [];
  if (situations.length === 0) return <EmptyScreen text={NOT_FOUND} />;
  return (
    <Screen margin>
    <ScrollView contentContainerStyle={styles.content}>
      {situations.map((s) => (
        <ListRow key={s.id} title={s.title} onPress={() => onOpen({ name: 'Situation', id: s.id })} />
      ))}
    </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({ content: { padding: 16, gap: 8 } });
