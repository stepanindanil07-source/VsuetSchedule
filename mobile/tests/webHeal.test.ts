import { healBrowser, type HealDeps } from '../src/web/selfHeal';

/**
 * Если страница не смогла запуститься из-за испорченной памяти браузера (старый воркер, не тот файл под адресом), она
 * один раз стирает воркер и память и открывается заново. Иначе человек остался бы с белым экраном до очистки данных вручную.
 */

function deps(initial: Record<string, string> = {}) {
  const flags = new Map(Object.entries(initial));
  const log: string[] = [];
  const result: HealDeps = {
    unregisterWorkers: async () => void log.push('воркеры стёрты'),
    clearCaches: async () => void log.push('память стёрта'),
    flag: { get: (key) => flags.get(key) ?? null, set: (key, value) => void flags.set(key, value) },
    reload: () => void log.push('перезагрузка'),
  };
  return { result, log, flags };
}

describe('самоисправление страницы', () => {
  it('первый сбой: воркер и память стираются, страница открывается заново', async () => {
    const { result, log } = deps();
    expect(await healBrowser(result)).toBe(true);
    expect(log).toEqual(['воркеры стёрты', 'память стёрта', 'перезагрузка']);
  });

  it('второй сбой подряд: больше не пробуем, чтобы не крутиться по кругу', async () => {
    const { result, log } = deps({ 'vsuet-healed': '1' });
    expect(await healBrowser(result)).toBe(false);
    expect(log).toEqual([]);
  });

  it('метка попытки ставится до перезагрузки', async () => {
    const { result, flags } = deps();
    await healBrowser(result);
    expect(flags.get('vsuet-healed')).toBe('1');
  });

  it('сбой самой очистки не мешает показать исходную ошибку', async () => {
    const { result } = deps();
    result.unregisterWorkers = async () => {
      throw new Error('нет доступа');
    };
    await expect(healBrowser(result)).resolves.toBe(false);
  });
});
