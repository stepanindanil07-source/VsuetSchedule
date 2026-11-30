import type { PackDocument } from '../domain/documents';

/** Что телефон умеет делать с PDF из приложения. */
export interface DocumentFiles {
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
