import { DocumentGroups } from './DocumentGroups';

/** Полные тексты с сайта вуза: скачиваются при первом открытии. */
export function LibraryScreen() {
  return (
    <DocumentGroups
      groups={[
        ['regulation', 'Положения'],
        ['order', 'Приказы и цены'],
        ['schedule', 'График учебного процесса'],
      ]}
    />
  );
}
