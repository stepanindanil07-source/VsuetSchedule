import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { MemoryDbStorage } from '../src/web/dbStorage';
import { WebDbOpener } from '../src/web/webDb';

/** База для браузера (SQLite в WebAssembly) должна вести себя как телефонная: те же запросы, транзакции и сохранность данных. */

let sql: SqlJsStatic;
beforeAll(async () => {
  sql = await initSqlJs();
});

const setup = (flushDelayMs = 0) => {
  const storage = new MemoryDbStorage();
  return { storage, opener: new WebDbOpener(sql, storage, { flushDelayMs }) };
};

describe('запросы', () => {
  it('строки приходят объектами с именами столбцов, нет строки значит null', async () => {
    const db = await setup().opener.open('t.db');
    await db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT, note TEXT)');
    await db.run('INSERT INTO t (id, name, note) VALUES (?, ?, ?)', [1, 'А', null]);
    await db.runMany('INSERT INTO t (id, name) VALUES (?, ?)', [[2, 'Б'], [3, 'В']]);
    expect(await db.all('SELECT id, name, note FROM t ORDER BY id')).toEqual([
      { id: 1, name: 'А', note: null },
      { id: 2, name: 'Б', note: null },
      { id: 3, name: 'В', note: null },
    ]);
    expect(await db.first('SELECT name FROM t WHERE id = ?', [2])).toEqual({ name: 'Б' });
    expect(await db.first('SELECT name FROM t WHERE id = ?', [9])).toBeNull();
    expect(await db.all('SELECT * FROM t WHERE id > ?', [9])).toEqual([]);
  });

  it('несколько операторов в exec, версия схемы и проверка целостности', async () => {
    const db = await setup().opener.open('t.db');
    await db.exec('CREATE TABLE a (x); CREATE TABLE b (y); PRAGMA user_version = 7');
    expect(await db.first('PRAGMA user_version')).toEqual({ user_version: 7 });
    expect(await db.first('PRAGMA quick_check')).toEqual({ quick_check: 'ok' });
  });

  it('ошибка запроса доходит до вызывающего, база остаётся рабочей', async () => {
    const db = await setup().opener.open('t.db');
    await db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY)');
    await db.run('INSERT INTO t VALUES (1)');
    await expect(db.run('INSERT INTO t VALUES (1)')).rejects.toThrow(/UNIQUE/);
    expect(await db.all('SELECT * FROM t')).toHaveLength(1);
  });
});

describe('транзакции', () => {
  it('успех фиксирует, исключение откатывает и пробрасывается', async () => {
    const db = await setup().opener.open('t.db');
    await db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY)');
    await db.transaction(async () => db.run('INSERT INTO t VALUES (1)'));
    await expect(
      db.transaction(async () => {
        await db.run('INSERT INTO t VALUES (2)');
        throw new Error('сбой');
      }),
    ).rejects.toThrow('сбой');
    expect(await db.all('SELECT id FROM t')).toEqual([{ id: 1 }]);
  });

  it('пачка со сбойной строкой откатывается целиком', async () => {
    const db = await setup().opener.open('t.db');
    await db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY)');
    await expect(db.transaction(async () => db.runMany('INSERT INTO t VALUES (?)', [[1], [2], [1]]))).rejects.toThrow(/UNIQUE/);
    expect(await db.all('SELECT id FROM t')).toEqual([]);
  });

  it('транзакции одной базы идут строго по очереди', async () => {
    const db = await setup().opener.open('t.db');
    const order: string[] = [];
    const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 5));
    await Promise.all([
      db.transaction(async () => {
        order.push('1 начало');
        await pause();
        order.push('1 конец');
      }),
      db.transaction(async () => {
        order.push('2 начало');
        order.push('2 конец');
      }),
    ]);
    expect(order).toEqual(['1 начало', '1 конец', '2 начало', '2 конец']);
  });

  it('внешние ключи включены и остаются включёнными после сохранения', async () => {
    const db = await setup().opener.open('t.db');
    await db.exec('CREATE TABLE p (id INTEGER PRIMARY KEY); CREATE TABLE c (p_id INTEGER REFERENCES p(id))');
    await expect(db.run('INSERT INTO c VALUES (5)')).rejects.toThrow(/FOREIGN KEY/);
    await db.flush(); // экспорт в sql.js закрывает и открывает базу заново: настройка не должна пропасть
    await expect(db.run('INSERT INTO c VALUES (5)')).rejects.toThrow(/FOREIGN KEY/);
  });
});

describe('хранение', () => {
  it('записанное переживает закрытие и повторное открытие', async () => {
    const { storage, opener } = setup();
    const db = await opener.open('t.db');
    await db.exec('CREATE TABLE t (v TEXT)');
    await db.run('INSERT INTO t VALUES (?)', ['сохранить']);
    await db.close();
    const again = await new WebDbOpener(sql, storage, { flushDelayMs: 0 }).open('t.db');
    expect(await again.all('SELECT v FROM t')).toEqual([{ v: 'сохранить' }]);
  });

  it('закрытие сохраняет и то, что ещё ждало отложенной записи', async () => {
    const { storage, opener } = setup(60_000);
    const db = await opener.open('t.db');
    await db.exec('CREATE TABLE t (v TEXT)');
    expect(storage.files.has('t.db')).toBe(false);
    await db.close();
    expect(storage.files.has('t.db')).toBe(true);
  });

  it('отложенная запись срабатывает сама', async () => {
    const { storage, opener } = setup(5);
    const db = await opener.open('t.db');
    await db.exec('CREATE TABLE t (v TEXT)');
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(storage.files.has('t.db')).toBe(true);
    await db.close();
  });

  it('сохранение не врезается в открытую транзакцию и не откатывает её', async () => {
    const { storage, opener } = setup();
    const db = await opener.open('t.db');
    await db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY)');
    let flushed: Promise<void> | undefined;
    await db.transaction(async () => {
      await db.run('INSERT INTO t VALUES (1)');
      flushed = db.flush();
      await new Promise((resolve) => setTimeout(resolve, 10));
      await db.run('INSERT INTO t VALUES (2)');
    });
    await flushed;
    expect(await db.all('SELECT id FROM t ORDER BY id')).toEqual([{ id: 1 }, { id: 2 }]);
    const again = await new WebDbOpener(sql, storage, { flushDelayMs: 0 }).open('t.db');
    expect(await again.all('SELECT id FROM t ORDER BY id')).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it('remove стирает сохранённую базу, а ещё открытая не воскрешает её', async () => {
    const { storage, opener } = setup();
    const db = await opener.open('t.db');
    await db.exec('CREATE TABLE t (v TEXT)');
    await db.flush();
    await opener.remove('t.db');
    expect(storage.files.has('t.db')).toBe(false);
    await db.run('INSERT INTO t VALUES (1)');
    await db.close();
    expect(storage.files.has('t.db')).toBe(false);
    expect(await (await opener.open('t.db')).all("SELECT name FROM sqlite_master WHERE type = 'table'")).toEqual([]);
  });

  it('remove несуществующей базы не ошибка', async () => {
    await expect(setup().opener.remove('нет.db')).resolves.toBeUndefined();
  });

  it('flushAll сохраняет все открытые базы (закрытие страницы)', async () => {
    const { storage, opener } = setup(60_000);
    const a = await opener.open('a.db');
    const b = await opener.open('b.db');
    await a.exec('CREATE TABLE t (v)');
    await b.exec('CREATE TABLE t (v)');
    await opener.flushAll();
    expect([...storage.files.keys()].sort()).toEqual(['a.db', 'b.db']);
  });
});
