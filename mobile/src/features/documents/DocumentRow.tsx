import { NavigationContext } from '@react-navigation/native';
import { useContext, useEffect, useReducer, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatSize, isBundled, type PackDocument } from '../../domain/documents';
import { CancelledDownloadError, OfflineError, SlowDownloadError } from '../../storage/documentFiles';
import { Banner, Card, SmallButton } from '../common/components';
import { useServices } from '../common/StoreContext';
import { Text } from '../common/text';
import { useTheme } from '../common/theme';

/**
 * Документ: название, оговорка о нём и кнопки «Открыть» и «Поделиться». Документ с сайта вуза сначала скачивается (до этого виден
 * его размер) и остаётся на телефоне; сохранённый можно скачать заново.
 */
export function DocumentRow({ doc }: { doc: PackDocument }) {
  const t = useTheme();
  const files = useServices().documents?.files;
  const navigation = useContext(NavigationContext);
  const [problem, setProblem] = useState<string | null>(null);
  const [work, setWork] = useState<'download' | 'open' | null>(null);
  const [, reread] = useReducer((n: number) => n + 1, 0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // копию могли скачать из другой строки того же документа: при возвращении на экран подпись перечитывается
  useEffect(() => navigation?.addListener('focus', reread), [navigation]);
  if (files === undefined) return null;

  const remote = !isBundled(doc);
  const saved = remote && files.saved(doc);
  // в браузере файл открывается сразу по адресу, а сохранение на телефон нужно только для чтения без интернета
  const direct = remote && files.needsDownloadToOpen === false;

  /** Нажатие: скачать, если копии нет или её просят обновить, затем открыть или отправить. */
  const run = async (action: 'open' | 'share' | 'refresh'): Promise<void> => {
    setProblem(null);
    try {
      if (remote && (action === 'refresh' || (!direct && !files.saved(doc)))) {
        setWork('download');
        const had = files.saved(doc);
        try {
          await files.download(doc);
        } catch (error) {
          // отмену попросил сам пользователь: сообщать не о чем
          if (!(error instanceof CancelledDownloadError)) setProblem(downloadProblem(error, had));
          return;
        }
        // копия появилась вне состояния React: перерисовка нужна, даже если остальное состояние вернётся к прежнему
        reread();
        // пока шла загрузка, пользователь мог уйти: окно программы просмотра поверх другого экрана было бы неожиданным
        if (!mounted.current || navigation?.isFocused() === false) return;
      }
      if (action === 'refresh') return;
      setWork('open');
      if (action === 'share') await files.share(doc);
      else if ((await files.open(doc)) === 'NO_VIEWER') setProblem('На телефоне нет программы для PDF.');
    } catch (error) {
      setProblem(error instanceof OfflineError ? 'Нужен интернет, чтобы открыть этот документ: на устройстве его копии нет.' : 'Не получилось открыть файл. Попробуйте ещё раз.');
    } finally {
      setWork(null);
    }
  };

  const status = work === 'download' ? 'Скачиваю…' : !remote ? null : saved ? 'Сохранён на телефоне' : `${direct ? 'Откроется с сайта вуза' : 'Скачается с vsuet.ru'}: ${formatSize(doc.sizeBytes)}`;
  const busy = work !== null;

  return (
    <View style={styles.doc}>
      <Text style={[styles.title, { color: t.text }]}>{doc.title}</Text>
      {doc.note !== undefined && <Text style={[styles.note, { color: t.warningText, backgroundColor: t.warningBg }]}>{doc.note}</Text>}
      {status !== null && <Text style={[styles.status, { color: t.muted }]}>{status}</Text>}
      <View style={styles.buttons}>
        <SmallButton label="Открыть" accessibilityLabel={`Открыть: ${doc.title}`} disabled={busy} onPress={() => void run('open')} />
        <SmallButton label="Поделиться" accessibilityLabel={`Поделиться: ${doc.title}`} disabled={busy} onPress={() => void run('share')} />
        {work === 'download' && <SmallButton label="Отмена" accessibilityLabel={`Отменить скачивание: ${doc.title}`} onPress={() => files.cancel(doc)} />}
        {direct && !saved && <SmallButton tone="quiet" label="Сохранить на телефон" accessibilityLabel={`Сохранить на телефон: ${doc.title}`} disabled={busy} onPress={() => void run('refresh')} />}
        {saved && <SmallButton tone="quiet" label="Скачать заново" accessibilityLabel={`Скачать заново: ${doc.title}`} disabled={busy} onPress={() => void run('refresh')} />}
      </View>
      {problem !== null && <Banner>{problem}</Banner>}
    </View>
  );
}

function downloadProblem(error: unknown, hadCopy: boolean): string {
  if (error instanceof SlowDownloadError) return hadCopy ? 'Сайт отвечает слишком долго. Прежняя копия сохранена.' : 'Сайт отвечает слишком долго. Попробуйте позже.';
  if (error instanceof OfflineError) return hadCopy ? 'Нет соединения. Прежняя копия сохранена.' : 'Нужен интернет, чтобы скачать в первый раз.';
  return hadCopy ? 'Не получилось скачать документ. Прежняя копия сохранена.' : 'Не получилось скачать документ. Попробуйте позже.';
}

export const DocumentCard = ({ doc }: { doc: PackDocument }) => (
  <Card>
    <DocumentRow doc={doc} />
  </Card>
);

const styles = StyleSheet.create({
  doc: { gap: 4 },
  title: { fontSize: 15, fontWeight: '600', lineHeight: 20 },
  note: { fontSize: 13, lineHeight: 18, padding: 8, borderRadius: 8 },
  status: { fontSize: 13, lineHeight: 18 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 },
});
