/**
 * Где в браузере лежат файлы баз. SQLite в WebAssembly держит базу в памяти, а сюда целиком отдаётся её копия, чтобы данные
 * пережили закрытие страницы. В приложении это IndexedDB (idbStorage.ts), в проверках память.
 */
export interface DbStorage {
  load(name: string): Promise<Uint8Array | null>;
  save(name: string, bytes: Uint8Array): Promise<void>;
  remove(name: string): Promise<void>;
}

export class MemoryDbStorage implements DbStorage {
  readonly files = new Map<string, Uint8Array>();
  async load(name: string): Promise<Uint8Array | null> {
    return this.files.get(name) ?? null;
  }
  async save(name: string, bytes: Uint8Array): Promise<void> {
    this.files.set(name, bytes);
  }
  async remove(name: string): Promise<void> {
    this.files.delete(name);
  }
}
