import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { getContentUriAsync } from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';
import { isBundled, type PackDocument } from '../domain/documents';
import { CancelledFetchError, fetchFile, NoConnectionError, SlowSiteError, type Fetcher } from '../sync/http';
import { CancelledDownloadError, OfflineError, SlowDownloadError, type DocumentFiles } from './documentFiles';

/** Сколько ждать отказа в запуске программы просмотра: он приходит сразу. */
const REFUSAL_MS = 700;

/** Сколько ждать файл с сайта: самые большие приказы весят несколько мегабайт. */
const DOWNLOAD_MS = 120_000;

const isPdf = (bytes: Uint8Array): boolean => String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-';

function folder(parent: Directory, name: string): Directory {
  const dir = new Directory(parent, name);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/**
 * PDF из сборки приложения и с сайта вуза; `assets`: номер файла по пути в пакете (src/documents/generated/pack.ts). Скачанное лежит в
 * каталоге документов приложения: кэш система может стереть.
 */
export function expoDocuments(assets: Record<string, number>, fetcher: Fetcher = fetchFile): DocumentFiles {
  const copyOf = (doc: PackDocument): File => new File(new Directory(Paths.document, 'docs'), `${doc.id}.pdf`);

  /** Файл, лежащий на телефоне: из сборки или скачанный раньше. */
  const source = async (doc: PackDocument): Promise<File> => {
    if (!isBundled(doc)) {
      const saved = copyOf(doc);
      if (!saved.exists) throw new Error(`Документ ${doc.id} ещё не скачан`);
      return saved;
    }
    const module = assets[doc.file];
    if (module === undefined) throw new Error(`В приложении нет файла ${doc.file}`);
    const asset = Asset.fromModule(module);
    await asset.downloadAsync();
    return new File(asset.localUri!);
  };

  /** Копия в кэше под названием документа: это имя увидят программа просмотра и получатель файла. */
  const prepare = async (doc: PackDocument): Promise<File> => {
    const from = await source(doc);
    const dir = folder(new Directory(Paths.cache), 'documents');
    const name = doc.title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
    const target = new File(dir, `${name}.pdf`);
    if (target.exists) target.delete();
    await from.copy(target);
    return target;
  };

  /** Загрузка с сайта в копию на телефоне. */
  const fetchCopy = async (doc: PackDocument, signal: AbortSignal): Promise<void> => {
    let result;
    try {
      result = await fetcher({ url: doc.url!, etag: null, lastModified: null, timeoutMs: DOWNLOAD_MS, signal });
    } catch (error) {
      if (error instanceof CancelledFetchError) throw new CancelledDownloadError(error.message);
      if (error instanceof SlowSiteError) throw new SlowDownloadError(error.message);
      throw error instanceof NoConnectionError ? new OfflineError(error.message) : error;
    }
    if (result.status !== 'OK' || !isPdf(result.bytes)) throw new Error(`Сайт прислал не PDF: ${doc.url}`);
    const dir = folder(new Directory(Paths.document), 'docs');
    // сначала во временный файл: оборванная запись не испортит прежнюю копию
    const temp = new File(dir, `${doc.id}.tmp`);
    if (temp.exists) temp.delete();
    temp.create();
    await temp.write(result.bytes);
    const target = copyOf(doc);
    if (target.exists) target.delete();
    await temp.move(target);
  };
  /** Идущие загрузки: тот же документ дважды не качается, иначе записи мешали бы друг другу. */
  const running = new Map<string, { done: Promise<void>; stop: AbortController }>();

  return {
    async open(doc) {
      const file = await prepare(doc);
      const data = await getContentUriAsync(file.uri);
      try {
        // обещание завершается только после возврата из программы просмотра: ждём лишь отказ, иначе кнопки остались бы занятыми
        await Promise.race([
          IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data, type: 'application/pdf', flags: 1 }),
          new Promise((resolve) => setTimeout(resolve, REFUSAL_MS)),
        ]);
      } catch (error) {
        if (/no activity/i.test(String(error))) return 'NO_VIEWER';
        throw error;
      }
      return 'OPENED';
    },
    async share(doc) {
      const file = await prepare(doc);
      await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', dialogTitle: doc.title });
    },
    saved: (doc) => copyOf(doc).exists,
    download(doc) {
      let download = running.get(doc.id);
      if (download === undefined) {
        const stop = new AbortController();
        download = { stop, done: fetchCopy(doc, stop.signal).finally(() => running.delete(doc.id)) };
        running.set(doc.id, download);
      }
      return download.done;
    },
    cancel(doc) {
      running.get(doc.id)?.stop.abort();
    },
  };
}
