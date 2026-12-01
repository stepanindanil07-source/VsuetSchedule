import { IDBFactory } from 'fake-indexeddb';
import { IdbDbStorage, IdbFileCache, IdbStore } from '../src/web/idb';

/** Хранилище браузера (IndexedDB): базы и скачанные файлы переживают закрытие страницы. */

const fresh = () => new IdbStore('тест', new IDBFactory());

describe('IdbStore', () => {
  it('записанное читается, перезапись заменяет, удалённого нет', async () => {
    const store = fresh();
    expect(await store.get('dbs', 'a')).toBeUndefined();
    await store.put('dbs', 'a', new Uint8Array([1, 2, 3]));
    expect(await store.get('dbs', 'a')).toEqual(new Uint8Array([1, 2, 3]));
    await store.put('dbs', 'a', new Uint8Array([9]));
    expect(await store.get('dbs', 'a')).toEqual(new Uint8Array([9]));
    await store.delete('dbs', 'a');
    expect(await store.get('dbs', 'a')).toBeUndefined();
    await expect(store.delete('dbs', 'нет такого')).resolves.toBeUndefined();
  });

  it('разделы не мешают друг другу', async () => {
    const store = fresh();
    await store.put('dbs', 'x', new Uint8Array([1]));
    await store.put('sources', 'x', new Uint8Array([2]));
    expect(await store.get('dbs', 'x')).toEqual(new Uint8Array([1]));
    expect(await store.get('sources', 'x')).toEqual(new Uint8Array([2]));
  });

  it('данные остаются, когда хранилище открывают заново', async () => {
    const factory = new IDBFactory();
    await new IdbStore('тест', factory).put('photos', 'p', new Uint8Array([7, 7]));
    expect(await new IdbStore('тест', factory).get('photos', 'p')).toEqual(new Uint8Array([7, 7]));
  });

  it('если IndexedDB недоступна, ошибка понятная, а не молчание', async () => {
    const broken = new IdbStore('тест', { open: () => { throw new Error('private mode'); } } as unknown as IDBFactory);
    await expect(broken.get('dbs', 'a')).rejects.toThrow(/private mode/);
  });
});

describe('IdbDbStorage', () => {
  it('база сохраняется, загружается и удаляется', async () => {
    const storage = new IdbDbStorage(fresh());
    expect(await storage.load('app.db')).toBeNull();
    await storage.save('app.db', new Uint8Array([5, 6]));
    expect(await storage.load('app.db')).toEqual(new Uint8Array([5, 6]));
    await storage.remove('app.db');
    expect(await storage.load('app.db')).toBeNull();
  });
});

describe('IdbFileCache', () => {
  it('копия файла читается, пустая считается отсутствующей', async () => {
    const cache = new IdbFileCache(fresh());
    expect(await cache.read('uits')).toBeNull();
    await cache.write('uits', new Uint8Array([1, 2]));
    expect(await cache.read('uits')).toEqual(new Uint8Array([1, 2]));
    await cache.write('uits', new Uint8Array(0));
    expect(await cache.read('uits')).toBeNull();
  });

  it('файлы разных источников не путаются', async () => {
    const cache = new IdbFileCache(fresh());
    await cache.write('a', new Uint8Array([1]));
    await cache.write('b', new Uint8Array([2]));
    expect(await cache.read('a')).toEqual(new Uint8Array([1]));
    expect(await cache.read('b')).toEqual(new Uint8Array([2]));
  });
});
