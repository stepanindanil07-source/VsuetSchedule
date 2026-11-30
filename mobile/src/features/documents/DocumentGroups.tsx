import { ScrollView, StyleSheet } from 'react-native';
import type { DocumentType } from '../../domain/documents';
import { Backing } from '../common/Backing';
import { Heading } from '../common/components';
import { Screen } from '../common/Screen';
import { useServices } from '../common/StoreContext';
import { DocumentCard } from './DocumentRow';
import { EmptyScreen, NOT_BUILT } from './EmptyScreen';

/** Документы пакета, разложенные по типам; пустые группы не показываются. */
export function DocumentGroups({ groups }: { groups: ReadonlyArray<readonly [DocumentType, string]> }) {
  const pack = useServices().documents?.pack;
  if (pack === undefined) return <EmptyScreen text={NOT_BUILT} />;
  return (
    <Screen margin>
    <ScrollView contentContainerStyle={styles.content}>
      {groups.flatMap(([type, title]) => {
        const docs = pack.documents.filter((d) => d.type === type);
        if (docs.length === 0) return [];
        return [
          <Backing key={type}>
            <Heading>{title}</Heading>
          </Backing>,
          ...docs.map((doc) => <DocumentCard key={doc.id} doc={doc} />),
        ];
      })}
    </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({ content: { padding: 16, gap: 8, paddingBottom: 32 } });
