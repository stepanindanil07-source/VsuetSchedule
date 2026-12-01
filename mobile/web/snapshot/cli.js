// Ежедневный снимок файлов вуза для веб-версии: node web/snapshot/cli.js [--corner каталог] [--page собранная страница] [--force]
// Работает в отдельном каталоге (по умолчанию ~/VsuetSnapshot): там скачанные файлы, состояние и журнал, больше нигде ничего не лежит.
import { spawn } from 'node:child_process';
import { appendFile, readFile, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run } from './snapshot.js';

const here = dirname(fileURLToPath(import.meta.url));
const mobile = resolve(here, '../..');
const PROJECT = 'vsuet-pocket';
const LOG_LIMIT = 200 * 1024;

function option(name) {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? null : (process.argv[at + 1] ?? null);
}
const corner = resolve(option('corner') ?? join(homedir(), 'VsuetSnapshot'));
const page = option('page') === null ? null : resolve(option('page'));
const force = process.argv.includes('--force');

async function log(line) {
  const text = `${new Date().toISOString()} ${line}\n`;
  process.stdout.write(text);
  const path = join(corner, 'log.txt');
  await appendFile(path, text).catch(() => undefined);
  // журнал не должен расти бесконечно: оставляем конец
  const size = await stat(path).then((s) => s.size, () => 0);
  if (size > LOG_LIMIT) await writeFile(path, (await readFile(path, 'utf8')).slice(-LOG_LIMIT / 2));
}

async function loadPack() {
  try {
    const text = await readFile(join(mobile, 'src/documents/generated/pack.ts'), 'utf8');
    const start = text.indexOf('PACK_DATA: unknown = ') + 'PACK_DATA: unknown = '.length;
    // данные кончаются перед следующим объявлением; точка с запятой и пустые строки между ними не важны
    return JSON.parse(text.slice(start, text.indexOf('export const PACK_FILES')).trim().replace(/;$/, ''));
  } catch (error) {
    await log(`пакет документов не прочитан (${error.message}): документы в снимок не попадут`);
    return null;
  }
}

/** Выкладка на Cloudflare Pages через wrangler; запуск из каталога снимка, чтобы подхватить только его файлы. */
function deploy(site) {
  const wrangler = join(mobile, 'web/deploy/node_modules/.bin/wrangler');
  const args = ['pages', 'deploy', site, '--project-name', PROJECT, '--branch', 'main', '--commit-dirty=true', '--commit-message', `Снимок ${new Date().toISOString().slice(0, 10)}`];
  return new Promise((resolveDeploy, reject) => {
    const child = spawn(wrangler, args, { cwd: corner, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0 && output.includes('Deployment complete')) resolveDeploy();
      else reject(new Error(`wrangler завершился с кодом ${code}: ${output.trim().split('\n').slice(-3).join(' | ')}`));
    });
  });
}

const { SOURCES } = await import(pathToFileURL(resolve(mobile, '../core-ts/src/sources/registry.ts')).href);
const outcome = await run({
  corner,
  sources: SOURCES,
  pack: await loadPack(),
  fetchFn: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(120_000) }),
  deploy,
  force,
  page,
  log,
});
await log(`итог: ${JSON.stringify(outcome)}`);
process.exitCode = outcome.status === 'failed' ? 1 : 0;
