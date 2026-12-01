import type { FileCache } from '../sync/fileCache';
import type { DbStorage } from './dbStorage';

/** Разделы хранилища браузера. Один раздел, один вид данных. */
export type Section = 'dbs' | 'sources' | 'documents' | 'photos';
const SECTIONS: readonly Section[] = ['dbs', 'sources', 'documents', 'photos'];

/**
 * Тонкая обёртка над IndexedDB: ключ и значение (байты или файл). Запись считается законченной, когда браузер закончил
 * транзакцию, а не когда принял запрос: иначе закрытие страницы потеряло бы последние данные.
 */
export class IdbStore {
  private opened: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly name = 'vsuet-web',
    private readonly factory: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB,
  ) {}

  private database(): Promise<IDBDatabase> {
    this.opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      if (this.factory === undefined) throw new Error('IndexedDB недоступна в этом браузере');
      const request = this.factory.open(this.name, 1);
      request.onupgradeneeded = () => {
        for (const section of SECTIONS) if (!request.result.objectStoreNames.contains(section)) request.result.createObjectStore(section);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Не удалось открыть хранилище'));
    }).catch((error: unknown) => {
      this.opened = null; // следующая попытка откроет заново
      throw error;
    });
    return this.opened;
  }

  private async run<T>(section: Section, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.database();
    return new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(section, mode);
      const request = action(transaction.objectStore(section));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error ?? request.error ?? new Error('Ошибка хранилища'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Запись в хранилище отменена'));
    });
  }

  get<T = Uint8Array>(section: Section, key: string): Promise<T | undefined> {
    return this.run<T | undefined>(section, 'readonly', (store) => store.get(key));
  }

  async put(section: Section, key: string, value: unknown): Promise<void> {
    await this.run(section, 'readwrite', (store) => store.put(value, key));
  }

  /** Все ключи раздела. */
  async keys(section: Section): Promise<string[]> {
    return (await this.run<IDBValidKey[]>(section, 'readonly', (store) => store.getAllKeys())).map(String);
  }

  async delete(section: Section, key: string): Promise<void> {
    await this.run(section, 'readwrite', (store) => store.delete(key));
  }
}

/** Файлы баз (копии SQLite из sql.js). */
export class IdbDbStorage implements DbStorage {
  constructor(private readonly store: IdbStore) {}
  async load(name: string): Promise<Uint8Array | null> {
    return (await this.store.get('dbs', name)) ?? null;
  }
  save(name: string, bytes: Uint8Array): Promise<void> {
    return this.store.put('dbs', name, bytes);
  }
  remove(name: string): Promise<void> {
    return this.store.delete('dbs', name);
  }
}

/** Скачанные файлы расписания: последняя хорошая копия на случай обрыва связи. */
export class IdbFileCache implements FileCache {
  constructor(private readonly store: IdbStore) {}
  async read(sourceId: string): Promise<Uint8Array | null> {
    const bytes = await this.store.get('sources', sourceId);
    return bytes !== undefined && bytes.length > 0 ? bytes : null;
  }
  write(sourceId: string, bytes: Uint8Array): Promise<void> {
    return this.store.put('sources', sourceId, bytes);
  }
}
