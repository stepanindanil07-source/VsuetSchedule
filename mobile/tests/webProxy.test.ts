import { proxyRequest } from '../web/proxy.js';

/** Посредник для сайта вуза: пропускает только файлы расписания и документов и добавляет заголовки CORS. */

const SCHEDULE = 'https://vsuet.ru/images/student/schedule/uits.xlsx';

function upstream(response: Response | (() => never)) {
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  const fetchFn = async (url: string, init: { headers: Record<string, string> }) => {
    calls.push({ url, headers: init.headers });
    if (typeof response === 'function') response();
    return response as Response;
  };
  return { calls, fetchFn: fetchFn as unknown as typeof fetch };
}
const get = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
  new Request(`https://app.example${path}`, { method, headers });

describe('пропускает нужное', () => {
  it('файл расписания берётся с сайта вуза, ответ получает заголовки для браузера', async () => {
    const { calls, fetchFn } = upstream(new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { etag: '"e1"', 'last-modified': 'Tue, 01 Dec 2026 10:00:00 GMT', 'content-type': 'application/vnd.ms-excel', 'set-cookie': 'a=b', server: 'nginx' } }));
    const response = await proxyRequest(get('/vsuet/images/student/schedule/uits.xlsx', { 'if-none-match': '"old"', 'if-modified-since': 'x', cookie: 'secret=1', authorization: 'Bearer z' }), fetchFn);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(SCHEDULE);
    expect(calls[0].headers['if-none-match']).toBe('"old"');
    expect(calls[0].headers['if-modified-since']).toBe('x');
    expect(Object.keys(calls[0].headers).join()).not.toMatch(/cookie|authorization/i);
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(response.headers.get('etag')).toBe('"e1"');
    expect(response.headers.get('last-modified')).toBe('Tue, 01 Dec 2026 10:00:00 GMT');
    expect(response.headers.get('content-type')).toBe('application/vnd.ms-excel');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('access-control-expose-headers')).toMatch(/ETag/i);
    expect(response.headers.get('cache-control')).toBe('no-cache');
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(response.headers.get('server')).toBeNull();
  });

  it('документы пропускаются, строка запроса сохраняется', async () => {
    const { calls, fetchFn } = upstream(new Response('%PDF-1', { status: 200 }));
    await proxyRequest(get('/vsuet/documents/sveden/a%20b.pdf?v=2'), fetchFn);
    expect(calls[0].url).toBe('https://vsuet.ru/documents/sveden/a%20b.pdf?v=2');
  });

  it('«не менялся» доходит как есть, без тела', async () => {
    const { fetchFn } = upstream(new Response(null, { status: 304, headers: { etag: '"e1"' } }));
    const response = await proxyRequest(get('/vsuet/images/student/schedule/uits.xlsx', { 'if-none-match': '"e1"' }), fetchFn);
    expect(response.status).toBe(304);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('ответ сайта с ошибкой (404) доходит с тем же кодом', async () => {
    const { fetchFn } = upstream(new Response('нет', { status: 404 }));
    expect((await proxyRequest(get('/vsuet/images/student/schedule/none.xlsx'), fetchFn)).status).toBe(404);
  });

  it('предварительный запрос браузера (OPTIONS) получает разрешения без обращения к сайту', async () => {
    const { calls, fetchFn } = upstream(new Response('x'));
    const response = await proxyRequest(get('/vsuet/images/student/schedule/uits.xlsx', {}, 'OPTIONS'), fetchFn);
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-methods')).toMatch(/GET/);
    expect(response.headers.get('access-control-allow-headers')).toMatch(/If-None-Match/i);
    expect(calls).toHaveLength(0);
  });
});

describe('не пропускает лишнего', () => {
  const refused = async (request: Request, expected: number) => {
    const { calls, fetchFn } = upstream(new Response('секрет'));
    const response = await proxyRequest(request, fetchFn);
    expect(response.status).toBe(expected);
    expect(calls).toHaveLength(0);
  };

  it('чужие разделы сайта и подкопы по пути', async () => {
    for (const path of [
      '/vsuet/',
      '/vsuet/admin/login',
      '/vsuet/student/schedule',
      '/vsuet/images/other/x.png',
      '/vsuet/images/student/schedule/../../private/x',
      '/vsuet/images/student/schedule/%2e%2e/%2e%2e/private/x',
      '/vsuet//evil.example/images/student/schedule/x.xlsx',
      '/vsuet/@evil.example/documents/x',
    ]) await refused(get(path), 404);
  });

  it('любые способы, кроме чтения', async () => {
    await refused(get('/vsuet/documents/a.pdf', {}, 'POST'), 405);
    await refused(get('/vsuet/documents/a.pdf', {}, 'DELETE'), 405);
  });

  it('адрес вне посредника', async () => {
    await refused(get('/index.html'), 404);
  });
});

describe('сбои сайта вуза', () => {
  it('сайт не ответил: 502, чтобы приложение повторило попытку', async () => {
    const { fetchFn } = upstream(() => { throw new TypeError('network'); });
    const response = await proxyRequest(get('/vsuet/documents/a.pdf'), fetchFn);
    expect(response.status).toBe(502);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('переадресация на чужой сайт не пропускается', async () => {
    const redirected = Object.defineProperty(new Response('x', { status: 200 }), 'url', { value: 'https://evil.example/x' });
    const { fetchFn } = upstream(redirected);
    expect((await proxyRequest(get('/vsuet/documents/a.pdf'), fetchFn)).status).toBe(502);
  });

  it('слишком большой файл не пропускается', async () => {
    const { fetchFn } = upstream(new Response('x', { status: 200, headers: { 'content-length': String(30 * 1024 * 1024) } }));
    expect((await proxyRequest(get('/vsuet/documents/a.pdf'), fetchFn)).status).toBe(502);
  });
});
