import { Asset } from 'expo-asset';
import initSqlJs from 'sql.js';
// файл WebAssembly лежит рядом с sql.js; Metro отдаёт его как ресурс страницы (metro.config.js: assetExts)
import sqlWasm from 'sql.js/dist/sql-wasm-browser.wasm';
import { PACK_DATA, PACK_FILES } from '../documents/generated/pack';
import { parsePack } from '../domain/documents';
import { makeFetcher } from '../sync/http';
import type { Services } from '../state/store';
import { browserPdfPorts, browserPhotoPorts } from '../web/browserPorts';
import { browserHealDeps, healBrowser } from '../web/selfHeal';
import { IdbDbStorage, IdbFileCache, IdbStore } from '../web/idb';
import { viaProxy } from '../web/proxy';
import { WebDbOpener } from '../web/webDb';
import { webDocuments } from '../web/webDocuments';
import { webPhotos } from '../web/webPhotos';
import { assembleServices } from './assembleServices';

/**
 * Адрес посредника для сайта вуза. Пусто: он живёт на той же странице (так и размещается). Для разработки задаётся
 * переменной EXPO_PUBLIC_PROXY_BASE.
 */
const PROXY_BASE = process.env.EXPO_PUBLIC_PROXY_BASE ?? '';

/**
 * Службы браузера: SQLite в WebAssembly, IndexedDB, файлы сайта вуза через посредника. Если страница не смогла запуститься,
 * один раз стирается воркер с памятью (старый воркер мог хранить испорченную копию) и она открывается заново.
 */
export async function createServices(): Promise<Services> {
  try {
    return await build();
  } catch (error) {
    // после перезагрузки это обещание уже не важно; если стереть не вышло, человек видит исходную ошибку
    if (await healBrowser(browserHealDeps)) return new Promise<Services>(() => undefined);
    throw error;
  }
}

async function build(): Promise<Services> {
  const store = new IdbStore();
  const sql = await initSqlJs({ locateFile: () => Asset.fromModule(sqlWasm).uri });
  const opener = new WebDbOpener(sql, new IdbDbStorage(store));
  // страницу могут закрыть в любую секунду, а iOS не даёт времени на отложенную запись
  const save = (): void => void opener.flushAll();
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && save());
  // просим браузер не стирать данные страницы, когда не хватает места
  void navigator.storage?.persist?.();

  const fetcher = makeFetcher(viaProxy(PROXY_BASE));
  const assets = Object.fromEntries(Object.entries(PACK_FILES).map(([path, id]) => [path, Asset.fromModule(id).uri]));
  const documents = { pack: parsePack(PACK_DATA), files: await webDocuments({ store, assets, urlOf: (doc) => viaProxy(PROXY_BASE)(doc.url!), fetcher, ports: browserPdfPorts }) };
  return assembleServices({ opener, files: new IdbFileCache(store), fetcher, documents, photos: webPhotos(browserPhotoPorts) });
}
