// Дорабатывает собранную страницу (dist-web) для установки на экран «Домой»: теги в index.html, манифест, значки, сервис-воркер.
// Запуск: node web/postbuild.js [каталог], после `expo export -p web`.
import { createHash } from 'node:crypto';
import { cp, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

const HEAD = `
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icon-192.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="Расписание">
<style>
  /* страница одна и не прокручивается целиком: без этого iPhone тянет её «резинкой» и увеличивает двойным касанием */
  html, body { overscroll-behavior: none; touch-action: manipulation; -webkit-text-size-adjust: 100%; -webkit-tap-highlight-color: transparent; }
  /* Safari увеличивает страницу, когда фокус попадает в поле с шрифтом меньше 16 пикселей */
  input, textarea { font-size: 16px !important; }
</style>
<script>if ('serviceWorker' in navigator) addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').then(function (registration) { registration.update(); }); });</script>
`;

/** Теги для установки на экран «Домой»; поле viewport получает viewport-fit=cover, чтобы страница знала про вырез и жест «домой». */
export function prepareHtml(html) {
  if (!html.includes('</head>')) throw new Error('postbuild: в index.html нет </head>');
  const withViewport = html.replace(/(<meta name="viewport" content=")([^"]*)(")/, (_all, open, content, close) =>
    `${open}${content.includes('viewport-fit') ? content : `${content}, viewport-fit=cover`}${close}`,
  );
  if (!withViewport.includes('viewport-fit=cover')) throw new Error('postbuild: в index.html нет поля viewport');
  return withViewport.replace('</head>', `${HEAD}</head>`);
}

/** Сервис-воркер со списком файлов; версия меняется вместе с содержимым любого из них. */
export function buildServiceWorker(template, files) {
  const list = [...files].sort((a, b) => a.path.localeCompare(b.path));
  const version = createHash('sha256').update(list.map((f) => `${f.path}:${f.hash}`).join('\n')).digest('hex').slice(0, 12);
  const paths = (optional) => JSON.stringify(list.filter((f) => (f.optional === true) === optional).map((f) => f.path));
  return template.replace('__VERSION__', version).replace('__PRECACHE__', paths(false)).replace('__OPTIONAL__', paths(true));
}

/**
 * Файлы, которые страница обязана иметь под рукой без интернета. `_headers`, `_routes.json` и карта сборки к ним не относятся.
 * Страница лежит под адресом «/»: на «/index.html» Cloudflare Pages отвечает переадресацией.
 */
const NOT_CACHED = new Set(['sw.js', 'metadata.json', '_headers', '_routes.json']);

/** Бланки и фото тем: нужны не сразу, их можно докачать позже. */
const OPTIONAL = /^assets\/assets\/(documents|photos)\//;

async function walk(dir) {
  const out = [];
  for (const name of await readdir(dir)) {
    const path = join(dir, name);
    if ((await stat(path)).isDirectory()) out.push(...(await walk(path)));
    else out.push(path);
  }
  return out;
}

/**
 * Cloudflare Pages не загружает папки node_modules, а для адреса без файла отдаёт главную страницу. Файлы библиотек
 * (WebAssembly для SQLite, шрифты) лежат в assets/node_modules, поэтому на телефон вместо них приходил HTML.
 * Папка переименовывается в assets/vendor, ссылки на неё в собранном коде заменяются. Возвращает число заменённых ссылок.
 */
export async function moveVendorAssets(root) {
  const from = join(root, 'assets', 'node_modules');
  try {
    await stat(from);
  } catch {
    return 0;
  }
  await rename(from, join(root, 'assets', 'vendor'));
  let replaced = 0;
  for (const path of await walk(join(root, '_expo'))) {
    if (!path.endsWith('.js')) continue;
    const code = await readFile(path, 'utf8');
    const parts = code.split('assets/node_modules');
    if (parts.length === 1) continue;
    replaced += parts.length - 1;
    await writeFile(path, parts.join('assets/vendor'));
  }
  return replaced;
}

export async function postbuild(root) {
  const indexPath = join(root, 'index.html');
  await writeFile(indexPath, prepareHtml(await readFile(indexPath, 'utf8')));
  await cp(join(here, 'public'), root, { recursive: true });
  await moveVendorAssets(root);

  const files = [];
  for (const path of await walk(root)) {
    const name = relative(root, path).split(sep).join('/');
    if (NOT_CACHED.has(name)) continue;
    files.push({ path: name === 'index.html' ? '/' : encodeURI(`/${name}`), hash: createHash('sha256').update(await readFile(path)).digest('hex'), optional: OPTIONAL.test(name) });
  }
  await writeFile(join(root, 'sw.js'), buildServiceWorker(await readFile(join(here, 'sw.template.js'), 'utf8'), files));
  return files.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? 'dist-web');
  postbuild(root).then((count) => console.log(`Страница подготовлена к установке: ${count} файлов в памяти браузера`));
}
