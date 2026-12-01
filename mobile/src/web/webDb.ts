import type { BindParams, Database, SqlJsStatic } from 'sql.js';
import { Mutex, type Db, type DbOpener, type SqlValue } from '../storage/db';
import type { DbStorage } from './dbStorage';

const DEFAULT_FLUSH_DELAY_MS = 300;

/**
 * Реализация Db для браузера: SQLite в WebAssembly (sql.js). База живёт в памяти, а её копия по мере изменений уходит в
 * хранилище. Сохранение откладывается на короткий срок, чтобы пачка записей давала одну копию, и никогда не идёт посреди
 * транзакции: экспорт в sql.js закрывает и заново открывает базу, незавершённая транзакция при этом пропала бы.
 */
export class WebDb implements Db {
  private readonly mutex = new Mutex();
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private removed = false;
  private closed = false;

  constructor(
    private readonly db: Database,
    private readonly name: string,
    private readonly storage: DbStorage,
    private readonly flushDelayMs: number,
    private readonly forget: (db: WebDb) => void,
  ) {}

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
    this.changed();
  }

  async run(sql: string, params: readonly SqlValue[] = []): Promise<void> {
    this.db.run(sql, [...params] as BindParams);
    this.changed();
  }

  async all<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
    const statement = this.db.prepare(sql, [...params] as BindParams);
    try {
      const rows: T[] = [];
      while (statement.step()) rows.push(statement.getAsObject() as T);
      return rows;
    } finally {
      statement.free();
    }
  }

  async first<T>(sql: string, params: readonly SqlValue[] = []): Promise<T | null> {
    const statement = this.db.prepare(sql, [...params] as BindParams);
    try {
      return statement.step() ? (statement.getAsObject() as T) : null;
    } finally {
      statement.free();
    }
  }

  async runMany(sql: string, rows: ReadonlyArray<readonly SqlValue[]>): Promise<void> {
    const statement = this.db.prepare(sql);
    try {
      for (const row of rows) statement.run([...row] as BindParams);
    } finally {
      statement.free();
      this.changed();
    }
  }

  transaction<T>(action: () => Promise<T>): Promise<T> {
    return this.mutex.run(async () => {
      this.db.exec('BEGIN');
      try {
        const result = await action();
        this.db.exec('COMMIT');
        this.changed();
        return result;
      } catch (error) {
        try {
          this.db.exec('ROLLBACK');
        } catch {
          // откат не удался (транзакции уже нет): первичная ошибка важнее
        }
        throw error;
      }
    });
  }

  /** Сохраняет копию базы, если после прошлого сохранения что-то менялось. Ждёт конца идущей транзакции. */
  flush(): Promise<void> {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    return this.mutex.run(async () => {
      if (!this.dirty || this.removed || this.closed) return;
      this.dirty = false;
      const bytes = this.db.export();
      await this.storage.save(this.name, bytes);
    });
  }

  async close(): Promise<void> {
    await this.flush();
    this.closed = true;
    this.forget(this);
    this.db.close();
  }

  /** Базу удалили из хранилища: открытая копия больше не пишется, иначе она бы воскресла. */
  discard(): void {
    this.removed = true;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private changed(): void {
    this.dirty = true;
    if (this.timer !== null || this.removed) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush().catch((error) => console.warn('Не удалось сохранить базу', this.name, error));
    }, this.flushDelayMs);
    // в Node (проверки) таймер не должен удерживать процесс; в браузере setTimeout возвращает число
    (this.timer as { unref?: () => void }).unref?.();
  }
}

export class WebDbOpener implements DbOpener {
  private readonly open_ = new Map<string, Set<WebDb>>();

  constructor(
    private readonly sql: SqlJsStatic,
    private readonly storage: DbStorage,
    private readonly options: { flushDelayMs?: number } = {},
  ) {}

  async open(name: string): Promise<WebDb> {
    const saved = await this.storage.load(name);
    const raw = saved === null ? new this.sql.Database() : new this.sql.Database(saved);
    raw.exec('PRAGMA foreign_keys = ON');
    const db = new WebDb(raw, name, this.storage, this.options.flushDelayMs ?? DEFAULT_FLUSH_DELAY_MS, (closed) => this.open_.get(name)?.delete(closed));
    const set = this.open_.get(name) ?? new Set<WebDb>();
    set.add(db);
    this.open_.set(name, set);
    return db;
  }

  async remove(name: string): Promise<void> {
    for (const db of this.open_.get(name) ?? []) db.discard();
    await this.storage.remove(name);
  }

  /** Сохраняет все открытые базы: страницу закрывают, браузер может не дать времени на отложенную запись. */
  async flushAll(): Promise<void> {
    await Promise.all([...this.open_.values()].flatMap((set) => [...set].map((db) => db.flush())));
  }
}
