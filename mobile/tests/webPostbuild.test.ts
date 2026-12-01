import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildServiceWorker, moveVendorAssets, prepareHtml } from '../web/postbuild.js';

const PAGE = '<!doctype html><html lang="ru"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" /><title>Расписание ВГУИТ</title></head><body><div id="root"></div></body></html>';

describe('страница для экрана «Домой»', () => {
  const html = prepareHtml(PAGE);

  it('подключает манифест, значок и режим без адресной строки', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest">');
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png">');
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes">');
    expect(html).toContain("navigator.serviceWorker.register('/sw.js')");
  });

  // браузер сам проверяет новый воркер не чаще раза в сутки: страница просит проверку при каждом открытии
  it('при каждом открытии страница просит браузер проверить новую версию воркера', () => {
    expect(html).toMatch(/register\('\/sw\.js'\)\.then\(function \(registration\) \{ registration\.update\(\); \}\)/);
  });

  it('страница знает про вырез и жест «домой», остальное поле viewport сохраняется', () => {
    expect(html).toContain('content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"');
  });

  it('повторная обработка ничего не дублирует в viewport', () => {
    expect(prepareHtml(html).match(/viewport-fit=cover/g)).toHaveLength(1);
  });

  it('поля ввода не увеличивают страницу на iPhone', () => {
    expect(html).toMatch(/input, textarea \{ font-size: 16px !important; \}/);
  });

  it('незнакомая страница это ошибка, а не молчаливо недоделанная установка', () => {
    expect(() => prepareHtml('<html><head></head></html>')).toThrow(/viewport/);
    expect(() => prepareHtml('<html></html>')).toThrow(/head/);
  });
});

describe('сервис-воркер', () => {
  const template = "const VERSION = '__VERSION__';\nconst PRECACHE = __PRECACHE__;\nconst OPTIONAL = __OPTIONAL__;";
  const files = [{ path: '/b.js', hash: '2' }, { path: '/a.js', hash: '1' }];

  it('список файлов подставлен по порядку, как JSON', () => {
    expect(buildServiceWorker(template, files)).toMatch(/const PRECACHE = \["\/a\.js","\/b\.js"\];/);
  });

  it('необязательные файлы (бланки, фото) идут отдельным списком', () => {
    const text = buildServiceWorker("const PRECACHE = __PRECACHE__; const OPTIONAL = __OPTIONAL__; const VERSION = '__VERSION__';", [...files, { path: '/doc.pdf', hash: '9', optional: true }]);
    expect(text).toContain('const PRECACHE = ["/a.js","/b.js"];');
    expect(text).toContain('const OPTIONAL = ["/doc.pdf"];');
  });

  it('версия не зависит от порядка файлов и меняется, когда меняется любой из них', () => {
    const version = (list: typeof files) => buildServiceWorker(template, list).match(/VERSION = '(\w+)'/)![1];
    expect(version(files)).toBe(version([...files].reverse()));
    expect(version(files)).not.toBe(version([{ path: '/b.js', hash: '2' }, { path: '/a.js', hash: 'другой' }]));
    expect(version(files)).not.toBe(version([...files, { path: '/c.js', hash: '3' }]));
  });
});

describe('файлы библиотек', () => {
  /** Cloudflare Pages при загрузке пропускает любые папки node_modules, а для неизвестных адресов отдаёт главную страницу: вместо файла WebAssembly приходил HTML. */
  const build = () => {
    const root = mkdtempSync(join(tmpdir(), 'vsuet-web-'));
    mkdirSync(join(root, 'assets/node_modules/sql.js/dist'), { recursive: true });
    mkdirSync(join(root, 'assets/assets/documents'), { recursive: true });
    mkdirSync(join(root, '_expo/static/js/web'), { recursive: true });
    writeFileSync(join(root, 'assets/node_modules/sql.js/dist/sql.wasm'), 'wasm');
    writeFileSync(join(root, 'assets/assets/documents/a.pdf'), 'pdf');
    writeFileSync(join(root, '_expo/static/js/web/app.js'), 'a={httpServerLocation:"/assets/node_modules/sql.js/dist"};b={httpServerLocation:"/assets/assets/documents"};c="/assets/node_modules/x"');
    return root;
  };

  it('файлы переезжают в vendor, ссылки в сборке меняются вместе с ними', async () => {
    const root = build();
    expect(await moveVendorAssets(root)).toBe(2);
    expect(readFileSync(join(root, 'assets/vendor/sql.js/dist/sql.wasm'), 'utf8')).toBe('wasm');
    expect(existsSync(join(root, 'assets/node_modules'))).toBe(false);
    const code = readFileSync(join(root, '_expo/static/js/web/app.js'), 'utf8');
    expect(code).toContain('"/assets/vendor/sql.js/dist"');
    expect(code).not.toContain('node_modules');
    expect(code).toContain('"/assets/assets/documents"');
  });

  it('свои файлы приложения остаются на месте, повторный запуск ничего не ломает', async () => {
    const root = build();
    await moveVendorAssets(root);
    expect(readFileSync(join(root, 'assets/assets/documents/a.pdf'), 'utf8')).toBe('pdf');
    expect(await moveVendorAssets(root)).toBe(0);
    expect(readFileSync(join(root, 'assets/vendor/sql.js/dist/sql.wasm'), 'utf8')).toBe('wasm');
  });

  it('сборка без библиотечных файлов это не ошибка', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vsuet-web-'));
    mkdirSync(join(root, '_expo/static/js/web'), { recursive: true });
    expect(await moveVendorAssets(root)).toBe(0);
  });
});
