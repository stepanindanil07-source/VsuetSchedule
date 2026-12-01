import { createParserRegistry, sha256Bytes, sha256Text } from '../core/runtime';
import { syncConfig } from '../config/appConfig';
import { AppRepo } from '../storage/appRepo';
import { DatasetManager } from '../storage/datasetRepo';
import type { DbOpener } from '../storage/db';
import type { PhotoLibrary } from '../storage/photoLibrary';
import type { FileCache } from '../sync/fileCache';
import type { Fetcher } from '../sync/http';
import { SyncService } from '../sync/syncService';
import type { Services } from '../state/store';

/** Всё, чем телефонная и браузерная версии отличаются: хранилище, сеть, файлы. Остальное у них общее. */
export interface Platform {
  opener: DbOpener;
  files: FileCache;
  fetcher: Fetcher;
  documents?: Services['documents'];
  photos?: PhotoLibrary;
}

/** Собирает службы приложения из частей платформы. */
export async function assembleServices({ opener, files, fetcher, documents, photos }: Platform): Promise<Services> {
  const app = await AppRepo.open(opener);
  const datasets = new DatasetManager(opener, app);
  const sync = new SyncService({
    config: syncConfig,
    app,
    datasets,
    files,
    fetcher,
    parsers: createParserRegistry(),
    sha256Bytes,
    sha256Text,
    now: () => new Date(),
    // отдаём поток интерфейсу, чтобы индикатор прогресса успел перерисоваться
    yieldToUi: () => new Promise<void>((resolve) => setTimeout(resolve, 16)),
  });
  return { app, datasets, sync, now: () => new Date(), photos, documents };
}
