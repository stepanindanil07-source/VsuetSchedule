import type { PackDocument } from '../domain/documents';
import { CancelledFetchError, NoConnectionError, SlowSiteError, type Fetcher } from '../sync/http';

/** Что телефон умеет делать с PDF из приложения. */
export interface DocumentFiles {
  /**
   * false: документ с сайта открывается и отправляется без предварительной загрузки (так в браузере: окно просмотра можно открыть
   * только сразу после нажатия, а не после ожидания загрузки). Не задано: сначала скачивается, как на телефоне.
   */
  readonly needsDownloadToOpen?: boolean;
  /** 'NO_VIEWER': на телефоне нет программы, которая открывает PDF. */
  open(doc: PackDocument): Promise<'OPENED' | 'NO_VIEWER'>;
  /** Системное окно «Поделиться»: отправить, сохранить или напечатать. */
  share(doc: PackDocument): Promise<void>;
  /** Есть ли на телефоне копия документа, скачиваемого с сайта вуза. */
  saved(doc: PackDocument): boolean;
  /**
   * Скачивает копию с сайта вуза. При неудаче прежняя копия остаётся; без сети бросает OfflineError, если сайт не успел ответить
   * SlowDownloadError, после отмены CancelledDownloadError.
   */
  download(doc: PackDocument): Promise<void>;
  /** Прерывает идущую загрузку; если она не идёт, ничего не делает. */
  cancel(doc: PackDocument): void;
}

export class OfflineError extends Error {}
export class SlowDownloadError extends Error {}
export class CancelledDownloadError extends Error {}

export const isPdf = (bytes: Uint8Array): boolean => String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-';

/** Скачивает PDF документа с сайта вуза. Сетевые сбои превращаются в OfflineError, SlowDownloadError и CancelledDownloadError. */
export async function fetchPdf(fetcher: Fetcher, doc: PackDocument, signal: AbortSignal, timeoutMs: number): Promise<Uint8Array> {
  let result;
  try {
    result = await fetcher({ url: doc.url!, etag: null, lastModified: null, timeoutMs, signal });
  } catch (error) {
    if (error instanceof CancelledFetchError) throw new CancelledDownloadError(error.message);
    if (error instanceof SlowSiteError) throw new SlowDownloadError(error.message);
    throw error instanceof NoConnectionError ? new OfflineError(error.message) : error;
  }
  if (result.status !== 'OK' || !isPdf(result.bytes)) throw new Error(`Сайт прислал не PDF: ${doc.url}`);
  return result.bytes;
}
