import { isBundled, type PackDocument } from '../domain/documents';
import { fetchPdf, type DocumentFiles } from '../storage/documentFiles';
import type { Fetcher } from '../sync/http';
import { CancelledDownloadError, OfflineError } from '../storage/documentFiles';
import type { IdbStore } from './idb';

/** Сколько ждать файл с сайта: самые большие приказы весят несколько мегабайт. */
const DOWNLOAD_MS = 120_000;

/** То, что делает браузер с PDF. Вынесено, чтобы проверять логику без браузера. */
export interface PdfPorts {
  /** Показывает PDF по адресу; false, если браузер не дал открыть окно. */
  openUrl(url: string): boolean;
  openBytes(bytes: Uint8Array, title: string): boolean;
  /** Системное окно «Поделиться» с файлом или, если его нет, сохранение файла. */
  share(bytes: Uint8Array, title: string): Promise<void>;
  /** Системное окно «Поделиться» со ссылкой: файл не нужен, поэтому ждать нечего. */
  shareLink(url: string, title: string): Promise<void>;
}

/**
 * PDF в браузере. Документы из сборки и копии файлов вуза на самой странице открываются по адресу, и «Открыть» не ждёт
 * ничего перед открытием окна: Safari разрешает окно только сразу после нажатия, после ожидания (чтение из памяти, загрузка)
 * сочтёт его всплывающей рекламой. Сохранённые в IndexedDB копии нужны, чтобы читать без интернета.
 */
export async function webDocuments(options: {
  store: IdbStore;
  /** Адрес файла по пути в пакете. */
  assets: Record<string, string>;
  /** Адрес копии документа с сайта вуза на самой странице. */
  urlOf: (doc: PackDocument) => string;
  fetcher: Fetcher;
  ports: PdfPorts;
  loadAsset?: (url: string) => Promise<Uint8Array>;
  /** Есть ли интернет; без него открывается сохранённая копия. */
  online?: () => boolean;
}): Promise<DocumentFiles> {
  const { store, assets, urlOf, fetcher, ports } = options;
  const online = options.online ?? (() => navigator.onLine !== false);
  const loadAsset = options.loadAsset ?? (async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer()));
  // «скачан ли документ» спрашивается при каждой перерисовке и должен отвечать сразу, поэтому ответы держим в памяти
  const saved = new Set(await store.keys('documents'));
  const running = new Map<string, { done: Promise<void>; stop: AbortController }>();

  const assetUrl = (doc: PackDocument): string => {
    const url = assets[doc.file];
    if (url === undefined) throw new Error(`В приложении нет файла ${doc.file}`);
    return url;
  };
  const savedBytes = async (doc: PackDocument): Promise<Uint8Array> => {
    const bytes = await store.get('documents', doc.id);
    if (bytes === undefined) throw new Error(`Документ ${doc.id} ещё не скачан`);
    return bytes;
  };

  return {
    needsDownloadToOpen: false,
    async open(doc) {
      if (isBundled(doc)) return ports.openUrl(assetUrl(doc)) ? 'OPENED' : 'NO_VIEWER';
      // сначала копия на странице: окно открывается сразу; сохранённая в памяти нужна только когда сети нет
      if (online()) return ports.openUrl(urlOf(doc)) ? 'OPENED' : 'NO_VIEWER';
      if (!saved.has(doc.id)) throw new OfflineError('Нет соединения, а копии на устройстве нет');
      return ports.openBytes(await savedBytes(doc), doc.title) ? 'OPENED' : 'NO_VIEWER';
    },
    async share(doc) {
      if (isBundled(doc)) return ports.share(await loadAsset(assetUrl(doc)), doc.title);
      // ссылка уходит сразу, а файл пришлось бы сначала читать: после ожидания Safari не откроет окно «Поделиться»
      if (!saved.has(doc.id)) return ports.shareLink(doc.url!, doc.title);
      return ports.share(await savedBytes(doc), doc.title);
    },
    saved: (doc) => saved.has(doc.id),
    download(doc) {
      let download = running.get(doc.id);
      if (download === undefined) {
        const stop = new AbortController();
        const work = async (): Promise<void> => {
          const bytes = await fetchPdf(fetcher, doc, stop.signal, DOWNLOAD_MS);
          if (stop.signal.aborted) throw new CancelledDownloadError('Загрузка отменена');
          await store.put('documents', doc.id, bytes);
          saved.add(doc.id);
        };
        download = { stop, done: work().finally(() => running.delete(doc.id)) };
        running.set(doc.id, download);
      }
      return download.done;
    },
    cancel(doc) {
      running.get(doc.id)?.stop.abort();
    },
  };
}
