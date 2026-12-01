import { buildServiceWorker, prepareHtml } from '../web/postbuild.js';

const PAGE = '<!doctype html><html lang="ru"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" /><title>Расписание ВГУИТ</title></head><body><div id="root"></div></body></html>';

describe('страница для экрана «Домой»', () => {
  const html = prepareHtml(PAGE);

  it('подключает манифест, значок и режим без адресной строки', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest">');
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png">');
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes">');
    expect(html).toContain("navigator.serviceWorker.register('/sw.js')");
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
  const template = "const VERSION = '__VERSION__';\nconst PRECACHE = __PRECACHE__;";
  const files = [{ path: '/b.js', hash: '2' }, { path: '/a.js', hash: '1' }];

  it('список файлов подставлен по порядку, как JSON', () => {
    expect(buildServiceWorker(template, files)).toMatch(/const PRECACHE = \["\/a\.js","\/b\.js"\];/);
  });

  it('версия не зависит от порядка файлов и меняется, когда меняется любой из них', () => {
    const version = (list: typeof files) => buildServiceWorker(template, list).match(/VERSION = '(\w+)'/)![1];
    expect(version(files)).toBe(version([...files].reverse()));
    expect(version(files)).not.toBe(version([{ path: '/b.js', hash: '2' }, { path: '/a.js', hash: 'другой' }]));
    expect(version(files)).not.toBe(version([...files, { path: '/c.js', hash: '3' }]));
  });
});
