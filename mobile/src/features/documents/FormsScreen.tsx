import { DocumentGroups } from './DocumentGroups';

/** Все файлы, лежащие в приложении. */
export function FormsScreen() {
  return (
    <DocumentGroups
      groups={[
        ['form', 'Бланки'],
        ['sample', 'Образцы'],
        ['reference', 'Перечни'],
      ]}
    />
  );
}
