import { isBundled, type PackDocument } from '../domain/documents';
import { fetchPdf, type DocumentFiles } from '../storage/documentFiles';
import type { Fetcher } from '../sync/http';
import { CancelledDownloadError } from '../storage/documentFiles';
import type { IdbStore } from './idb';

/** Сколько ждать файл с сайта: самые большие приказы весят несколько мегабайт. */
const DOWNLOAD_MS = 120_000;

/** То, что делает браузер с PDF. Вынесено, чтобы проверять логику без браузера. */
export interface PdfPorts {
  /** Показывает PDF по адресу; false, если браузер не дал открыть окно. */
  openUrl(url: string): boolean;
  openBytes(bytes: Uint8Array, title: string): boolean;
  /** Системное окно «Поделиться» или, если его нет, сохранение файла. */
  share(bytes: Uint8Array, title: string): Promise<void>;
}

/**
 * PDF в браузере. Документы из сборки открываются по адресу файла (его отдаёт сама страница), скачанные с сайта вуза лежат
 * в IndexedDB. «Открыть» для документа из сборки не ждёт ничего перед открытием окна: Safari разрешает окно только сразу
 * после нажатия, после ожидания сочтёт его всплывающей рекламой.
 */
export async function webDocuments(options: {
  store: IdbStore;
  /** Адрес файла по пути в пакете. */
  assets: Record<string, string>;
  fetcher: Fetcher;
  ports: PdfPorts;
  loadAsset?: (url: string) => Promise<Uint8Array>;
}): Promise<DocumentFiles> {
  const { store, assets, fetcher, ports } = options;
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
    async open(doc) {
      if (isBundled(doc)) return ports.openUrl(assetUrl(doc)) ? 'OPENED' : 'NO_VIEWER';
      return ports.openBytes(await savedBytes(doc), doc.title) ? 'OPENED' : 'NO_VIEWER';
    },
    async share(doc) {
      await ports.share(isBundled(doc) ? await loadAsset(assetUrl(doc)) : await savedBytes(doc), doc.title);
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
