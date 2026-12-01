// Сервис-воркер: приложение открывается и работает без интернета. Файл собирает web/postbuild.js, подставляя список файлов страницы.
const VERSION = '__VERSION__';
const CACHE = `vsuet-${VERSION}`;
/** Без этих файлов страница не работает: установка воркера считается неудачной, если хоть один не пришёл. */
const PRECACHE = __PRECACHE__;
/** Бланки и фото: нужны не сразу. Слабая связь не должна из-за них оставлять прежний воркер. */
const OPTIONAL = __OPTIONAL__;

/** Safari не принимает от сервис-воркера ответ, пришедший после переадресации («Response served by service worker has redirections»). */
const withoutRedirect = (response) =>
  response.redirected
    ? response.blob().then((body) => new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers }))
    : response;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await cache.addAll(PRECACHE);
      self.skipWaiting();
      await Promise.all(OPTIONAL.map((path) => cache.add(path).catch(() => undefined)));
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('vsuet-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // файлы сайта вуза не кладём сюда: у приложения есть своя копия, и она знает, когда файл устарел
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/vsuet/')) return;

  if (request.mode === 'navigate') {
    // страница открывается сразу из памяти, свежая версия подтягивается для следующего запуска; любой адрес приложения это та же страница
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const saved = await cache.match('/');
        const update = fetch(request).then((response) => {
          if (response.ok) cache.put('/', response.clone());
          return response;
        });
        if (saved === undefined) return withoutRedirect(await update);
        // без сети обновление не удаётся, и это не ошибка: страница уже открыта из памяти
        event.waitUntil(update.catch(() => undefined));
        return withoutRedirect(saved);
      }),
    );
    return;
  }
  event.respondWith(
    caches.match(request).then(
      (saved) =>
        saved ??
        fetch(request).then((response) => {
          if (response.ok) caches.open(CACHE).then((cache) => cache.put(request, response.clone()));
          return response;
        }),
    ),
  );
});
