import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SOURCES } from '@core';
import { due, listFiles, refresh, run, syncPage, treeHash, validate } from '../web/snapshot/snapshot.js';

/**
 * Снимок файлов вуза: Мак (из России, куда сайт пускает) скачивает расписание и документы и выкладывает их копией на страницу.
 * Проверяется, что выкладывается только настоящее, что оборванное не приводит к половинчатому состоянию, а лишнее не делается.
 */

const XLSX = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
const XLS = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 9]);
const PDF = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2]);
const SCHEDULE = 'https://vsuet.ru/images/student/schedule/uits.xlsx';
const DOCUMENT = 'https://vsuet.ru/documents/sveden/docs/a.pdf';

type Reply = { status?: number; bytes?: Uint8Array; etag?: string } | Error;

/** Сайт вуза: ответы по адресам; условные запросы работают как у настоящего сайта. */
function site(replies: Record<string, Reply>) {
  const seen: Array<{ url: string; headers: Record<string, string> }> = [];
  const fetchFn = async (url: string, init: { headers: Record<string, string> }) => {
    seen.push({ url, headers: init.headers });
    const reply = replies[url];
    if (reply === undefined) return new Response('нет', { status: 404 });
    if (reply instanceof Error) throw reply;
    if (reply.etag !== undefined && init.headers['If-None-Match'] === reply.etag) return new Response(null, { status: 304 });
    return new Response(reply.bytes as BodyInit, { status: reply.status ?? 200, headers: reply.etag ? { etag: reply.etag } : {} });
  };
  return { seen, fetchFn: fetchFn as unknown as typeof fetch };
}
const dir = () => mkdtempSync(join(tmpdir(), 'vsuet-snap-'));
const items = [
  { url: SCHEDULE, path: 'images/student/schedule/uits.xlsx' },
  { url: DOCUMENT, path: 'documents/sveden/docs/a.pdf' },
];
const read = (root: string, path: string) => new Uint8Array(readFileSync(join(root, 'vsuet', path)));

describe('какие файлы брать', () => {
  it('файлы расписания из реестра приложения и документы из пакета, без повторов и чужих адресов', () => {
    const files = listFiles({ sources: [{ url: SCHEDULE }, { url: SCHEDULE }, { url: 'https://other.example/x.xlsx' }], pack: { documents: [{ url: DOCUMENT }, {}, { url: DOCUMENT }] } });
    expect(files).toEqual(items);
  });

  it('все подключённые файлы настоящего реестра попадают в список', () => {
    const files = listFiles({ sources: SOURCES, pack: null });
    expect(files).toHaveLength(SOURCES.length);
    for (const file of files) expect(file.url).toBe(`https://vsuet.ru/${file.path}`);
  });
});

describe('проверка файла', () => {
  it('настоящие таблицы и PDF проходят, страница ошибки и пустое нет', () => {
    expect(validate('a.xlsx', XLSX)).toBeNull();
    expect(validate('a.xls', XLS)).toBeNull();
    expect(validate('a.pdf', PDF)).toBeNull();
    expect(validate('a.xlsx', new TextEncoder().encode('<html>Ошибка</html>'))).toMatch(/Excel/);
    expect(validate('a.xls', XLSX)).toMatch(/Excel/);
    expect(validate('a.pdf', new TextEncoder().encode('<html>'))).toMatch(/PDF/);
    expect(validate('a.pdf', new Uint8Array())).toMatch(/пуст/);
    expect(validate('a.bin', PDF)).toMatch(/тип/);
  });

  it('слишком большой файл не берётся: Cloudflare Pages не принимает файлы больше 25 МБ', () => {
    expect(validate('a.pdf', new Uint8Array(26 * 1024 * 1024).fill(0x25))).toMatch(/больш/);
  });
});

describe('скачивание', () => {
  it('новые файлы ложатся на место, запоминается метка версии', async () => {
    const root = dir();
    const { fetchFn } = site({ [SCHEDULE]: { bytes: XLSX, etag: '"v1"' }, [DOCUMENT]: { bytes: PDF } });
    const result = await refresh({ items, dir: root, state: { files: {} }, fetchFn });
    expect(result.changed.sort()).toEqual(['documents/sveden/docs/a.pdf', 'images/student/schedule/uits.xlsx']);
    expect(result.failed).toEqual([]);
    expect(read(root, 'images/student/schedule/uits.xlsx')).toEqual(XLSX);
    expect(result.state.files['images/student/schedule/uits.xlsx'].etag).toBe('"v1"');
  });

  it('не менялся: файл не скачивается заново и не считается изменённым', async () => {
    const root = dir();
    const first = site({ [SCHEDULE]: { bytes: XLSX, etag: '"v1"' }, [DOCUMENT]: { bytes: PDF, etag: '"d1"' } });
    const { state } = await refresh({ items, dir: root, state: { files: {} }, fetchFn: first.fetchFn });
    const again = site({ [SCHEDULE]: { bytes: XLSX, etag: '"v1"' }, [DOCUMENT]: { bytes: PDF, etag: '"d1"' } });
    const result = await refresh({ items, dir: root, state, fetchFn: again.fetchFn });
    expect(result.changed).toEqual([]);
    expect(again.seen.map((s) => s.headers['If-None-Match']).sort()).toEqual(['"d1"', '"v1"']);
  });

  it('новая метка при том же содержимом не считается изменением, иначе каждый день была бы выкладка', async () => {
    const root = dir();
    const { state } = await refresh({ items, dir: root, state: { files: {} }, fetchFn: site({ [SCHEDULE]: { bytes: XLSX, etag: '"v1"' }, [DOCUMENT]: { bytes: PDF } }).fetchFn });
    const result = await refresh({ items, dir: root, state, fetchFn: site({ [SCHEDULE]: { bytes: XLSX, etag: '"v2"' }, [DOCUMENT]: { bytes: PDF } }).fetchFn });
    expect(result.changed).toEqual([]);
    expect(result.state.files['images/student/schedule/uits.xlsx'].etag).toBe('"v2"');
  });

  it('новое содержимое заменяет файл и попадает в список изменённых', async () => {
    const root = dir();
    const { state } = await refresh({ items, dir: root, state: { files: {} }, fetchFn: site({ [SCHEDULE]: { bytes: XLSX, etag: '"v1"' }, [DOCUMENT]: { bytes: PDF } }).fetchFn });
    const next = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 7, 7, 7]);
    const result = await refresh({ items, dir: root, state, fetchFn: site({ [SCHEDULE]: { bytes: next, etag: '"v2"' }, [DOCUMENT]: { bytes: PDF } }).fetchFn });
    expect(result.changed).toEqual(['images/student/schedule/uits.xlsx']);
    expect(read(root, 'images/student/schedule/uits.xlsx')).toEqual(next);
  });

  it('вместо файла пришла страница ошибки: прежняя копия остаётся', async () => {
    const root = dir();
    const { state } = await refresh({ items, dir: root, state: { files: {} }, fetchFn: site({ [SCHEDULE]: { bytes: XLSX, etag: '"v1"' }, [DOCUMENT]: { bytes: PDF } }).fetchFn });
    const broken = site({ [SCHEDULE]: { bytes: new TextEncoder().encode('<html>502</html>'), etag: '"v2"' }, [DOCUMENT]: { bytes: PDF } });
    const result = await refresh({ items, dir: root, state, fetchFn: broken.fetchFn });
    expect(result.changed).toEqual([]);
    expect(result.failed.map((f) => f.path)).toEqual(['images/student/schedule/uits.xlsx']);
    expect(read(root, 'images/student/schedule/uits.xlsx')).toEqual(XLSX);
    expect(result.state.files['images/student/schedule/uits.xlsx'].etag).toBe('"v1"');
  });

  it('сбой одного файла (нет связи, 404, 500) не мешает остальным', async () => {
    for (const reply of [new TypeError('network'), { status: 500, bytes: new Uint8Array([1]) }, undefined] as const) {
      const root = dir();
      const replies: Record<string, Reply> = { [DOCUMENT]: { bytes: PDF } };
      if (reply !== undefined) replies[SCHEDULE] = reply;
      const result = await refresh({ items, dir: root, state: { files: {} }, fetchFn: site(replies).fetchFn });
      expect(result.changed).toEqual(['documents/sveden/docs/a.pdf']);
      expect(result.failed.map((f) => f.path)).toEqual(['images/student/schedule/uits.xlsx']);
      expect(existsSync(join(root, 'vsuet/images/student/schedule/uits.xlsx'))).toBe(false);
    }
  });

  it('записанное не оставляет временных файлов', async () => {
    const root = dir();
    await refresh({ items, dir: root, state: { files: {} }, fetchFn: site({ [SCHEDULE]: { bytes: XLSX }, [DOCUMENT]: { bytes: PDF } }).fetchFn });
    const all = readdirSync(join(root, 'vsuet'), { recursive: true }).map(String);
    expect(all.filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });
});

describe('что выкладывать', () => {
  it('отпечаток каталога меняется от нового файла и от изменения, а от порядка записи нет', async () => {
    const a = dir();
    const b = dir();
    for (const root of [a, b]) mkdirSync(join(root, 'x'), { recursive: true });
    writeFileSync(join(a, 'x/1'), '1');
    writeFileSync(join(a, 'x/2'), '2');
    writeFileSync(join(b, 'x/2'), '2');
    writeFileSync(join(b, 'x/1'), '1');
    expect(await treeHash(a)).toBe(await treeHash(b));
    writeFileSync(join(b, 'x/1'), 'другое');
    expect(await treeHash(a)).not.toBe(await treeHash(b));
    writeFileSync(join(b, 'x/1'), '1');
    writeFileSync(join(b, 'x/3'), '3');
    expect(await treeHash(a)).not.toBe(await treeHash(b));
  });

  it('страница копируется целиком, ненужное старое стирается, снимок файлов вуза не трогается', async () => {
    const page = dir();
    const site_ = dir();
    mkdirSync(join(site_, 'vsuet/documents'), { recursive: true });
    writeFileSync(join(site_, 'vsuet/documents/a.pdf'), 'снимок');
    writeFileSync(join(site_, 'old.js'), 'старый');
    mkdirSync(join(page, '_expo'), { recursive: true });
    writeFileSync(join(page, 'index.html'), 'новая страница');
    writeFileSync(join(page, '_expo/app.js'), 'код');
    await syncPage(page, site_);
    expect(readFileSync(join(site_, 'index.html'), 'utf8')).toBe('новая страница');
    expect(readFileSync(join(site_, '_expo/app.js'), 'utf8')).toBe('код');
    expect(existsSync(join(site_, 'old.js'))).toBe(false);
    expect(readFileSync(join(site_, 'vsuet/documents/a.pdf'), 'utf8')).toBe('снимок');
  });
});

describe('когда запускаться', () => {
  const now = new Date('2026-12-02T10:00:00Z');
  it('первый запуск и запуск спустя больше 20 часов нужны, чаще нет', () => {
    expect(due({ files: {} }, now, false)).toBe(true);
    expect(due({ files: {}, lastCheck: '2026-12-02T08:00:00Z' }, now, false)).toBe(false);
    expect(due({ files: {}, lastCheck: '2026-12-01T13:00:00Z' }, now, false)).toBe(true);
    expect(due({ files: {}, lastCheck: '2026-12-02T09:59:00Z' }, now, true)).toBe(true);
  });
});

describe('весь запуск', () => {
  const now = () => new Date('2026-12-02T10:00:00Z');
  const base = (root: string, overrides: Record<string, unknown> = {}) => ({
    corner: root,
    sources: [{ url: SCHEDULE }],
    pack: { documents: [{ url: DOCUMENT }] },
    fetchFn: site({ [SCHEDULE]: { bytes: XLSX, etag: '"v1"' }, [DOCUMENT]: { bytes: PDF } }).fetchFn,
    now,
    log: () => undefined,
    ...overrides,
  });
  const readState = (root: string) => JSON.parse(readFileSync(join(root, 'state.json'), 'utf8'));

  it('первый запуск скачивает, выкладывает один раз и только после удачи запоминает', async () => {
    const root = dir();
    const deployed: string[] = [];
    const outcome = await run(base(root, { deploy: async (site_: string) => void deployed.push(site_) }) as never);
    expect(outcome).toEqual({ status: 'deployed', changed: 2, failed: 0 });
    expect(deployed).toEqual([join(root, 'site')]);
    expect(readState(root).deployedHash).toBe(await treeHash(join(root, 'site')));
    expect(readState(root).lastError).toBeNull();
  });

  it('ничего не изменилось: повторная проверка ничего не выкладывает', async () => {
    const root = dir();
    const deploy = jest.fn(async () => undefined);
    await run(base(root, { deploy }) as never);
    const again = await run(base(root, { deploy, force: true }) as never);
    expect(again.status).toBe('unchanged');
    expect(deploy).toHaveBeenCalledTimes(1);
  });

  it('выкладка оборвалась: ничего не запомнено как выложенное, ошибка записана, следующий запуск повторит', async () => {
    const root = dir();
    const failing = await run(base(root, { deploy: async () => { throw new Error('обрыв связи'); } }) as never);
    expect(failing).toMatchObject({ status: 'failed' });
    expect(readState(root).deployedHash).toBeNull();
    expect(readState(root).lastError).toMatch(/обрыв связи/);
    const deploy = jest.fn(async () => undefined);
    const retry = await run(base(root, { deploy, force: true }) as never);
    expect(retry.status).toBe('deployed');
    expect(deploy).toHaveBeenCalledTimes(1);
    expect(readState(root).lastError).toBeNull();
  });

  it('если после включения прошло меньше суток, запуск пропускается без обращений к сайту', async () => {
    const root = dir();
    await run(base(root, { deploy: async () => undefined }) as never);
    const { fetchFn, seen } = site({});
    const skipped = await run(base(root, { deploy: jest.fn(), fetchFn }) as never);
    expect(skipped.status).toBe('skipped');
    expect(seen).toEqual([]);
  });

  it('новая версия страницы выкладывается, даже если файлы вуза не менялись', async () => {
    const root = dir();
    const page = dir();
    writeFileSync(join(page, 'index.html'), 'версия 1');
    const deploy = jest.fn(async () => undefined);
    await run(base(root, { deploy, page }) as never);
    writeFileSync(join(page, 'index.html'), 'версия 2');
    const next = await run(base(root, { deploy, page, force: true }) as never);
    expect(next.status).toBe('deployed');
    expect(deploy).toHaveBeenCalledTimes(2);
    expect(readFileSync(join(root, 'site/index.html'), 'utf8')).toBe('версия 2');
  });

  it('если сайт вуза не ответил вовсе, страница не выкладывается заново и ошибки не копятся молча', async () => {
    const root = dir();
    const deploy = jest.fn(async () => undefined);
    await run(base(root, { deploy }) as never);
    const down = site({ [SCHEDULE]: new TypeError('network'), [DOCUMENT]: new TypeError('network') });
    const outcome = await run(base(root, { deploy, force: true, fetchFn: down.fetchFn }) as never);
    expect(outcome).toEqual({ status: 'unchanged', changed: 0, failed: 2 });
    expect(deploy).toHaveBeenCalledTimes(1);
    expect(readState(root).lastError).toMatch(/не скачались/);
  });

  it('второй запуск одновременно с идущим отказывается, устаревшая блокировка не мешает', async () => {
    const root = dir();
    mkdirSync(root, { recursive: true });
    writeFileSync(join(root, 'lock'), JSON.stringify({ at: now().toISOString() }));
    expect(await run(base(root, { deploy: jest.fn() }) as never)).toMatchObject({ status: 'busy' });
    writeFileSync(join(root, 'lock'), JSON.stringify({ at: '2026-12-02T05:00:00Z' }));
    expect(await run(base(root, { deploy: jest.fn(async () => undefined) }) as never)).toMatchObject({ status: 'deployed' });
    expect(existsSync(join(root, 'lock'))).toBe(false);
  });
});
