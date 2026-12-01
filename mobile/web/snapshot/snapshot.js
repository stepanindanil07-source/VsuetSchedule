// Снимок файлов вуза для веб-версии. Сайт vsuet.ru отвечает только российским адресам, поэтому их скачивает Мак владельца
// (он в России) и выкладывает копией на страницу, а телефоны берут копию оттуда. Логика отделена от запуска (cli.js), чтобы её проверять.
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

const HOST = 'https://vsuet.ru/';
/** Cloudflare Pages не принимает файлы больше этого размера. */
const MAX_BYTES = 25 * 1024 * 1024;
/** Не чаще: Мак включают и выключают, а проверка нужна раз в сутки. */
const MIN_HOURS = 20;
/** Блокировка старше этого срока считается забытой (запуск оборвался). */
const LOCK_STALE_MS = 2 * 60 * 60 * 1000;

const emptyState = () => ({ files: {}, deployedHash: null, lastCheck: null, lastDeploy: null, lastError: null });
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const exists = (path) => stat(path).then(() => true, () => false);

/** Какие файлы брать: расписание из реестра приложения и документы из пакета, только с сайта вуза и без повторов. */
export function listFiles({ sources, pack }) {
  const urls = [...(sources ?? []).map((s) => s.url), ...(pack?.documents ?? []).map((d) => d.url)];
  const own = urls.filter((url) => typeof url === 'string' && url.startsWith(HOST));
  return [...new Set(own)].map((url) => ({ url, path: url.slice(HOST.length) }));
}

/** null, если файл настоящий; иначе причина отказа. Страница ошибки с кодом 200 не должна попасть на сайт под видом расписания. */
export function validate(path, bytes) {
  if (bytes.length === 0) return 'пустой ответ';
  if (bytes.length > MAX_BYTES) return 'файл больше 25 МБ';
  const starts = (...head) => head.every((byte, i) => bytes[i] === byte);
  if (path.endsWith('.xlsx')) return starts(0x50, 0x4b, 0x03, 0x04) ? null : 'не Excel (xlsx)';
  if (path.endsWith('.xls')) return starts(0xd0, 0xcf, 0x11, 0xe0) ? null : 'не Excel (xls)';
  if (path.endsWith('.pdf')) return starts(0x25, 0x50, 0x44, 0x46, 0x2d) ? null : 'не PDF';
  return 'неизвестный тип файла';
}

/**
 * Скачивает файлы с условными запросами. Неудача одного файла (нет связи, 404, не тот формат) не мешает остальным и не
 * трогает прежнюю копию. Файл с новой меткой версии, но тем же содержимым изменением не считается.
 */
export async function refresh({ items, dir, state, fetchFn, now = () => new Date() }) {
  const files = { ...state.files };
  const changed = [];
  const failed = [];
  for (const { url, path } of items) {
    const target = join(dir, 'vsuet', path);
    const known = files[path];
    const have = known !== undefined && (await exists(target));
    const headers = { Accept: '*/*', 'Cache-Control': 'no-cache' };
    if (have && known.etag) headers['If-None-Match'] = known.etag;
    if (have && known.lastModified) headers['If-Modified-Since'] = known.lastModified;

    let response;
    try {
      response = await fetchFn(url, { headers });
    } catch (error) {
      failed.push({ path, reason: `нет связи: ${error.message}` });
      continue;
    }
    if (response.status === 304 && have) {
      files[path] = { ...known, checkedAt: now().toISOString() };
      continue;
    }
    if (response.status !== 200) {
      failed.push({ path, reason: `сайт ответил ${response.status}` });
      continue;
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    const problem = validate(path, bytes);
    if (problem !== null) {
      failed.push({ path, reason: problem });
      continue;
    }
    const hash = sha256(bytes);
    const entry = { etag: response.headers.get('etag'), lastModified: response.headers.get('last-modified'), sha256: hash, size: bytes.length, checkedAt: now().toISOString() };
    if (have && known.sha256 === hash) {
      files[path] = entry;
      continue;
    }
    await mkdir(join(target, '..'), { recursive: true });
    // сначала во временный файл: оборванная запись не испортит прежнюю копию
    await writeFile(`${target}.tmp`, bytes);
    await rename(`${target}.tmp`, target);
    files[path] = entry;
    changed.push(path);
  }
  return { changed, failed, state: { ...state, files } };
}

/** Отпечаток содержимого каталога: путь и содержимое каждого файла, порядок записи не важен. */
export async function treeHash(dir) {
  const lines = [];
  const walk = async (current) => {
    for (const name of (await readdir(current)).sort()) {
      const path = join(current, name);
      if ((await stat(path)).isDirectory()) await walk(path);
      else lines.push(`${relative(dir, path).split(sep).join('/')}:${sha256(await readFile(path))}`);
    }
  };
  await walk(dir);
  return sha256(lines.sort().join('\n'));
}

/** Кладёт собранную страницу в каталог выкладки: старое стирается, снимок файлов вуза (vsuet/) остаётся. */
export async function syncPage(pageDir, siteDir) {
  await mkdir(siteDir, { recursive: true });
  for (const name of await readdir(siteDir)) if (name !== 'vsuet') await rm(join(siteDir, name), { recursive: true, force: true });
  for (const name of await readdir(pageDir)) if (name !== 'vsuet') await cp(join(pageDir, name), join(siteDir, name), { recursive: true });
}

/** Пора ли проверять: раз в сутки, а при запуске «вручную» (force) всегда. */
export function due(state, now, force) {
  if (force || !state.lastCheck) return true;
  return (now.getTime() - new Date(state.lastCheck).getTime()) / 3_600_000 >= MIN_HOURS;
}

async function readState(corner) {
  try {
    return { ...emptyState(), ...JSON.parse(await readFile(join(corner, 'state.json'), 'utf8')) };
  } catch {
    return emptyState();
  }
}
const saveState = (corner, state) => writeFile(join(corner, 'state.json'), `${JSON.stringify(state, null, 2)}\n`);

/**
 * Один запуск: страница (если дана), файлы вуза, выкладка при изменениях. «Выложено» запоминается только после удачной
 * выкладки: оборвалась связь, значит следующий запуск повторит её с тем, что лежит в каталоге.
 */
export async function run({ corner, sources, pack, fetchFn, deploy, now = () => new Date(), force = false, page = null, log = () => undefined }) {
  await mkdir(corner, { recursive: true });
  const lock = join(corner, 'lock');
  if (await exists(lock)) {
    const at = new Date(JSON.parse(await readFile(lock, 'utf8').catch(() => '{}')).at ?? 0).getTime();
    if (now().getTime() - at < LOCK_STALE_MS) return { status: 'busy' };
  }
  await writeFile(lock, JSON.stringify({ at: now().toISOString(), pid: process.pid }));
  try {
    let state = await readState(corner);
    if (!force && page === null && !due(state, now(), false)) return { status: 'skipped' };

    const site = join(corner, 'site');
    if (page !== null) await syncPage(page, site);
    await mkdir(site, { recursive: true });
    const items = listFiles({ sources, pack });
    const result = await refresh({ items, dir: site, state, fetchFn, now });
    state = { ...result.state, lastCheck: now().toISOString() };
    const failed = result.failed.length;
    for (const { path, reason } of result.failed) log(`не скачан ${path}: ${reason}`);
    const problem = failed > 0 ? `не скачались файлы: ${failed}` : null;

    const hash = await treeHash(site);
    if (hash === state.deployedHash) {
      await saveState(corner, { ...state, lastError: problem });
      return { status: 'unchanged', changed: result.changed.length, failed };
    }
    try {
      await deploy(site);
    } catch (error) {
      await saveState(corner, { ...state, lastError: `выкладка не удалась: ${error.message}` });
      return { status: 'failed', changed: result.changed.length, failed };
    }
    await saveState(corner, { ...state, deployedHash: hash, lastDeploy: now().toISOString(), lastError: problem });
    return { status: 'deployed', changed: result.changed.length, failed };
  } finally {
    await rm(lock, { force: true });
  }
}
