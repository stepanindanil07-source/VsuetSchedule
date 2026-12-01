/** Что нужно знать о браузере, чтобы стереть воркер и память страницы. Вынесено, чтобы проверять без браузера. */
export interface HealDeps {
  unregisterWorkers(): Promise<void>;
  clearCaches(): Promise<void>;
  /** Метка «уже пробовали» на время открытой вкладки. */
  flag: { get(key: string): string | null; set(key: string, value: string): void };
  reload(): void;
}

const TRIED = 'vsuet-healed';

/**
 * Страница не смогла запуститься (например, под адресом файла лежит не он, потому что старый воркер хранит испорченную копию).
 * Один раз стираются воркер и память страницы, затем она открывается заново. Данные приложения (расписание, заметки)
 * лежат в другом месте и не трогаются. Возвращает true, если перезагрузка начата; false, если пробовали или стереть не удалось.
 */
export async function healBrowser(deps: HealDeps): Promise<boolean> {
  if (deps.flag.get(TRIED) !== null) return false;
  deps.flag.set(TRIED, '1');
  try {
    await deps.unregisterWorkers();
    await deps.clearCaches();
  } catch {
    return false;
  }
  deps.reload();
  return true;
}

/** Настоящий браузер. */
export const browserHealDeps: HealDeps = {
  async unregisterWorkers() {
    for (const registration of await navigator.serviceWorker.getRegistrations()) await registration.unregister();
  },
  async clearCaches() {
    for (const key of await caches.keys()) await caches.delete(key);
  },
  flag: { get: (key) => sessionStorage.getItem(key), set: (key, value) => sessionStorage.setItem(key, value) },
  reload: () => location.reload(),
};
