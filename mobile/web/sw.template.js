// Сервис-воркер: приложение открывается и работает без интернета. Файл собирает web/postbuild.js, подставляя список файлов страницы.
const VERSION = '__VERSION__';
const CACHE = `vsuet-${VERSION}`;
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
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
    // страница открывается сразу из памяти, свежая версия подтягивается для следующего запуска
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const saved = await cache.match('/index.html');
        const update = fetch(request).then((response) => {
          if (response.ok) cache.put('/index.html', response.clone());
          return response;
        });
        if (saved === undefined) return update;
        // без сети обновление не удаётся, и это не ошибка: страница уже открыта из памяти
        event.waitUntil(update.catch(() => undefined));
        return saved;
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
