import { PACK_DATA, PACK_FILES } from '../documents/generated/pack';
import { parsePack } from '../domain/documents';
import { expoDbOpener } from '../storage/expoDb';
import { expoDocuments } from '../storage/expoDocuments';
import { expoPhotos } from '../storage/expoPhotos';
import { ExpoFileCache } from '../sync/expoFileCache';
import { fetchFile } from '../sync/http';
import type { Services } from '../state/store';
import { assembleServices } from './assembleServices';

/** Службы телефона: SQLite, файлы, сеть, парсеры. В браузере вместо этого файла работает createServices.web.ts. */
export async function createServices(): Promise<Services> {
  // пакет документов переносит tools/documents/import.py: без него приложение не собирается (как и без плана корпуса)
  const documents = { pack: parsePack(PACK_DATA), files: expoDocuments(PACK_FILES) };
  return assembleServices({ opener: expoDbOpener, files: new ExpoFileCache(), fetcher: fetchFile, documents, photos: expoPhotos });
}
