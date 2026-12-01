import initSqlJs from 'sql.js';
import type { Db, DbOpener } from '../../src/storage/db';
import { MemoryDbStorage } from '../../src/web/dbStorage';
import { WebDbOpener } from '../../src/web/webDb';

/** То, что проверкам нужно от базы-файла: открыть, удалить, сломать открытие и убрать за собой. */
export interface TestDbOpener extends DbOpener {
  /** Имена баз, в которые запрещено писать: имитация нехватки места при сборке нового набора. */
  failOnOpen: Set<string>;
  dispose(): void;
}

/**
 * Та же база, что в браузерной версии (sql.js), для проверок. Запуск `VSUET_TEST_DB=web npx jest` прогоняет через неё
 * все проверки приложения, и так видно, что веб-база ведёт себя как телефонная.
 */
export async function createWebTestOpener(): Promise<TestDbOpener> {
  const sql = await initSqlJs();
  // отложенное сохранение здесь не нужно: данные живут в памяти до dispose, а таймеры мешают проверкам с поддельным временем
  const inner = new WebDbOpener(sql, new MemoryDbStorage(), { flushDelayMs: 600_000 });
  const failOnOpen = new Set<string>();
  return {
    failOnOpen,
    async open(name: string): Promise<Db> {
      if (failOnOpen.has(name)) throw new Error(`disk full (${name})`);
      return inner.open(name);
    },
    remove: (name: string) => inner.remove(name),
    dispose() {},
  };
}
