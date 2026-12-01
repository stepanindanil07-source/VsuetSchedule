// Посредник для сайта вуза: страница в браузере не может брать файлы vsuet.ru напрямую (сайт не отдаёт заголовков CORS).
// Пропускает только чтение файлов расписания и документов, ничего не хранит и не разбирает. Один и тот же код работает
// в Cloudflare Pages (functions/vsuet/[[path]].js) и в локальном сервере для разработки (dev-server.mjs).

const PREFIX = '/vsuet';
const UNIVERSITY = 'https://vsuet.ru';
/** Файлы расписания и документы, которые нужны приложению; всё прочее на сайте вуза недоступно. */
const ALLOWED = /^\/(images\/student\/schedule|documents)\/[^/].*$/;
/** Расписания весят сотни килобайт, самые большие приказы несколько мегабайт. */
const MAX_BYTES = 20 * 1024 * 1024;
const FORWARDED = ['if-none-match', 'if-modified-since', 'accept'];
const RETURNED = ['content-type', 'etag', 'last-modified'];

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-expose-headers': 'ETag, Last-Modified, Content-Length',
};

const reply = (status, body = null, headers = {}) => new Response(body, { status, headers: { ...CORS, ...headers } });

/** @param {Request} request @param {typeof fetch} upstreamFetch */
export async function proxyRequest(request, upstreamFetch = fetch) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(`${PREFIX}/`)) return reply(404, 'Не найдено');
  if (request.method === 'OPTIONS') {
    return reply(204, null, {
      'access-control-allow-methods': 'GET, HEAD, OPTIONS',
      'access-control-allow-headers': 'If-None-Match, If-Modified-Since, Cache-Control, Accept',
      'access-control-max-age': '86400',
    });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return reply(405, 'Только чтение');
  const path = url.pathname.slice(PREFIX.length);
  if (!ALLOWED.test(path)) return reply(404, 'Не найдено');

  const target = new URL(`${UNIVERSITY}${path}${url.search}`);
  if (target.host !== 'vsuet.ru') return reply(404, 'Не найдено');
  const headers = {};
  for (const name of FORWARDED) {
    const value = request.headers.get(name);
    if (value !== null) headers[name] = value;
  }

  let response;
  try {
    response = await upstreamFetch(target.href, { method: request.method, headers, redirect: 'follow' });
  } catch (error) {
    // причина нужна тому, кто разбирается, почему файл не пришёл; в ней нет ничего личного
    return reply(502, `Сайт вуза не ответил: ${error instanceof Error ? error.message : 'неизвестная ошибка'}`);
  }
  // переадресация могла увести на чужой сайт
  if (response.url && new URL(response.url).host !== 'vsuet.ru') return reply(502, 'Сайт вуза ответил странно');
  if (Number(response.headers.get('content-length')) > MAX_BYTES) return reply(502, 'Файл слишком большой');

  const out = { 'cache-control': 'no-cache' };
  for (const name of RETURNED) {
    const value = response.headers.get(name);
    if (value !== null) out[name] = value;
  }
  const noBody = response.status === 304 || response.status === 204 || request.method === 'HEAD';
  return reply(response.status, noBody ? null : response.body, out);
}
