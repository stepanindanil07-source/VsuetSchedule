import { buildReport } from '../src/features/settings/report';
import type { AppRepo } from '../src/storage/appRepo';

/** Репозиторий с заданным числом сообщений парсеров: отчёту нужны только эти три запроса. */
function repo(issues: number, severity: (i: number) => string = () => 'WARNING'): AppRepo {
  return {
    recentSyncs: async () => [{ id: 1, startedAt: '2026-11-30T10:00:00Z', outcome: 'OK', message: 'готово' }],
    listSourceMeta: async () => [],
    diagnosticsOf: async () => Array.from({ length: issues }, (_, i) => ({ severity: severity(i), sourceId: 'uits', code: 'CELL', sheet: null, range: null, message: `сообщение ${i} ${'x'.repeat(60)}`, rawText: null })),
  } as unknown as AppRepo;
}

describe('отчёт разработчику', () => {
  it('короткий отчёт не обрезается', async () => {
    const text = await buildReport(repo(2), null);
    expect(text).toContain('сообщение 1 ');
    expect(text).not.toContain('ещё');
  });

  // бот спрашивает «Ошибка или идея» у каждого сообщения: разрезанный Telegram отчёт пришлось бы подтверждать по частям
  it('длинный отчёт укладывается в одно сообщение Telegram и говорит, сколько не вошло', async () => {
    const text = await buildReport(repo(300), null);
    expect(text.length).toBeLessThanOrEqual(4000);
    const shown = text.split('\n').filter((line) => line.startsWith('- [')).length;
    expect(shown).toBeGreaterThan(5);
    expect(text.endsWith(`…и ещё ${300 - shown}`)).toBe(true);
    expect(text).toContain('Сообщения парсеров (300):');
  });

  it('ошибки идут раньше предупреждений и не теряются при обрезке', async () => {
    const text = await buildReport(repo(300, (i) => (i === 299 ? 'ERROR' : 'WARNING')), null);
    expect(text).toContain('сообщение 299 ');
    expect(text.indexOf('сообщение 299 ')).toBeLessThan(text.indexOf('сообщение 0 '));
  });
});
