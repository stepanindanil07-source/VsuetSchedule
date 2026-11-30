import { Body, Card } from '../common/components';
import { Screen } from '../common/Screen';

/** Пустой экран раздела: пакета нет в сборке или искомого в нём нет. */
export function EmptyScreen({ text }: { text: string }) {
  return (
    <Screen margin style={{ padding: 16 }}>
      <Card>
        <Body>{text}</Body>
      </Card>
    </Screen>
  );
}

export const NOT_BUILT = 'Документы не добавлены в эту сборку.';
export const NOT_FOUND = 'Ничего не нашлось';
