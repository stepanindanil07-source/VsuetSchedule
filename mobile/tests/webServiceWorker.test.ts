import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { buildServiceWorker } from '../web/postbuild.js';

/**
 * Сервис-воркер запускается в поддельном окружении (память вместо Cache API, свои «сеть» и события): так видно, что он
 * кладёт в память, что отдаёт без интернета и что не трогает. Настоящий браузер проверяется на устройстве.
 */

const template = readFileSync(join(__dirname, '../web/sw.template.js'), 'utf8');
const FILES = [
  { path: '/', hash: 'h0' },
  { path: '/_expo/static/js/web/app-1.js', hash: 'h1' },
  { path: '/assets/assets/documents/files/forms/a.pdf', hash: 'h2', optional: true },
];

type Listener = (event: unknown) => void;

function boot(options: { online?: boolean; known?: Record<string, string>; staleCaches?: string[]; redirected?: string[] } = {}) {
  const network = new Map<string, string>(Object.entries(options.known ?? { '/': 'ШАБЛОН', '/_expo/static/js/web/app-1.js': 'код', '/assets/assets/documents/files/forms/a.pdf': 'бланк', '/assets/new.png': 'картинка' }));
  let online = options.online ?? true;
  const stores = new Map<string, Map<string, string>>((options.staleCaches ?? []).map((name) => [name, new Map<string, string>()]));
  const fetched: string[] = [];
  const listeners: Record<string, Listener> = {};
  let claimed = false;
  let skipped = false;

  const keyOf = (input: string | { url: string }): string => new URL(typeof input === 'string' ? input : input.url, 'https://app.example').pathname;
  const redirecting = new Set(options.redirected ?? []);
  /** Ответ как у браузера; `redirected`: пришёл после переадресации (Safari не принимает такой ответ воркера для страницы). */
  class FakeResponse {
    ok: boolean;
    redirected = false;
    statusText = '';
    headers = {};
    constructor(readonly body: string, init: { status?: number } = {}, readonly status = init.status ?? 200) {
      this.ok = this.status >= 200 && this.status < 300;
    }
    clone() { return this; }
    async blob() { return this.body; }
  }
  const response = (body: string, ok = true, path = '') => {
    const result = new FakeResponse(body, { status: ok ? 200 : 404 });
    result.redirected = redirecting.has(path);
    return result;
  };
  const cacheApi = {
    async open(name: string) {
      const store = stores.get(name) ?? new Map<string, string>();
      stores.set(name, store);
      return {
        async addAll(paths: string[]) {
          for (const path of paths) {
            const got = network.get(keyOf(path));
            if (got === undefined) throw new Error(`нет файла ${path}`);
            store.set(keyOf(path), got);
          }
        },
        async add(path: string) {
          const got = network.get(keyOf(path));
          if (got === undefined) throw new Error(`нет файла ${path}`);
          store.set(keyOf(path), got);
        },
        async match(input: string | { url: string }) {
          const got = store.get(keyOf(input));
          return got === undefined ? undefined : response(got, true, keyOf(input));
        },
        async put(input: string | { url: string }, res: { body: string }) {
          store.set(keyOf(input), res.body);
        },
      };
    },
    async match(input: string | { url: string }) {
      for (const store of stores.values()) {
        const got = store.get(keyOf(input));
        if (got !== undefined) return response(got, true, keyOf(input));
      }
      return undefined;
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name: string) {
      return stores.delete(name);
    },
  };
  const self = {
    location: { origin: 'https://app.example' },
    addEventListener: (type: string, listener: Listener) => void (listeners[type] = listener),
    skipWaiting: () => void (skipped = true),
    clients: { claim: async () => void (claimed = true) },
  };
  const fetchFn = async (input: string | { url: string }) => {
    const path = keyOf(input);
    fetched.push(path);
    if (!online) throw new TypeError('offline');
    const got = network.get(path);
    return response(got ?? 'нет', got !== undefined, path);
  };
  runInNewContext(buildServiceWorker(template, FILES), { self, caches: cacheApi, fetch: fetchFn, Response: FakeResponse, URL, Promise, JSON, console });

  const dispatch = async (type: string, extra: Record<string, unknown> = {}) => {
    let reply: Promise<unknown> | undefined;
    let waited: Promise<unknown> | undefined;
    await listeners[type]({ ...extra, respondWith: (p: Promise<unknown>) => void (reply = p), waitUntil: (p: Promise<unknown>) => void (waited = p) });
    await waited;
    return reply === undefined ? undefined : ((await reply) as { body: string; redirected: boolean } | undefined);
  };
  const request = (path: string, mode = 'cors', method = 'GET', origin = 'https://app.example') => ({ request: { url: `${origin}${path}`, method, mode } });
  return { stores, fetched, dispatch, request, setOnline: (value: boolean) => void (online = value), state: () => ({ claimed, skipped }), network };
}

const cacheName = () => `vsuet-${buildServiceWorker(template, FILES).match(/VERSION = '(\w+)'/)![1]}`;

describe('установка', () => {
  it('все файлы страницы кладутся в память, воркер сразу берёт управление', async () => {
    const sw = boot();
    await sw.dispatch('install');
    expect([...sw.stores.get(cacheName())!.keys()].sort()).toEqual(['/', '/_expo/static/js/web/app-1.js', '/assets/assets/documents/files/forms/a.pdf'].sort());
    expect(sw.state().skipped).toBe(true);
    await sw.dispatch('activate');
    expect(sw.state().claimed).toBe(true);
  });

  it('если нет файла самой страницы, установка не удаётся целиком, а не остаётся половинчатой', async () => {
    const sw = boot({ known: { '/': 'x' } });
    await expect(sw.dispatch('install')).rejects.toThrow('нет файла');
  });

  // слабая связь с Cloudflare в России: из-за одного не пришедшего бланка воркер не должен оставаться прежним, сломанным
  it('если не пришёл только необязательный файл (бланк, фото), воркер всё равно устанавливается', async () => {
    const sw = boot({ known: { '/': 'ШАБЛОН', '/_expo/static/js/web/app-1.js': 'код' } });
    await sw.dispatch('install');
    expect([...sw.stores.get(cacheName())!.keys()].sort()).toEqual(['/', '/_expo/static/js/web/app-1.js']);
    expect(sw.state().skipped).toBe(true);
  });

  it('новая версия убирает память прежней, чужие хранилища не трогает', async () => {
    const sw = boot({ staleCaches: ['vsuet-старая', 'другое'] });
    await sw.dispatch('install');
    await sw.dispatch('activate');
    expect([...sw.stores.keys()].sort()).toEqual([cacheName(), 'другое'].sort());
  });
});

describe('без интернета', () => {
  it('страница открывается из памяти, даже когда сети нет', async () => {
    const sw = boot();
    await sw.dispatch('install');
    sw.setOnline(false);
    const reply = await sw.dispatch('fetch', sw.request('/', 'navigate'));
    expect(reply?.body).toBe('ШАБЛОН');
  });

  it('файл из памяти отдаётся без обращения к сети', async () => {
    const sw = boot();
    await sw.dispatch('install');
    sw.fetched.length = 0;
    expect((await sw.dispatch('fetch', sw.request('/_expo/static/js/web/app-1.js')))?.body).toBe('код');
    expect(sw.fetched).toEqual([]);
  });

  it('незнакомый файл берётся из сети и запоминается', async () => {
    const sw = boot();
    await sw.dispatch('install');
    expect((await sw.dispatch('fetch', sw.request('/assets/new.png')))?.body).toBe('картинка');
    sw.setOnline(false);
    expect((await sw.dispatch('fetch', sw.request('/assets/new.png')))?.body).toBe('картинка');
  });
});

describe('обновление', () => {
  it('открытие страницы обновляет сохранённую копию для следующего запуска', async () => {
    const sw = boot();
    await sw.dispatch('install');
    sw.network.set('/', 'НОВЫЙ ШАБЛОН');
    expect((await sw.dispatch('fetch', sw.request('/', 'navigate')))?.body).toBe('ШАБЛОН'); // сейчас открывается прежняя, без ожидания
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sw.stores.get(cacheName())!.get('/')).toBe('НОВЫЙ ШАБЛОН');
  });
});

describe('Safari', () => {
  it('страница не отдаётся ответом после переадресации: Safari отвечает «Response served by service worker has redirections»', async () => {
    const sw = boot({ redirected: ['/'] });
    await sw.dispatch('install');
    const reply = await sw.dispatch('fetch', sw.request('/', 'navigate'));
    expect(reply?.body).toBe('ШАБЛОН');
    expect(reply?.redirected).toBe(false);
  });

  it('страница по любому адресу приложения открывается из той же памяти', async () => {
    const sw = boot();
    await sw.dispatch('install');
    sw.setOnline(false);
    expect((await sw.dispatch('fetch', sw.request('/Tabs/Map', 'navigate')))?.body).toBe('ШАБЛОН');
  });

  it('адрес /index.html в память не кладётся: Cloudflare Pages переадресует его на «/»', () => {
    expect(buildServiceWorker(template, FILES)).not.toContain('/index.html"');
  });
});

describe('чужое не трогает', () => {
  it('файлы сайта вуза, другие адреса и не-GET остаются браузеру', async () => {
    const sw = boot();
    await sw.dispatch('install');
    expect(await sw.dispatch('fetch', sw.request('/vsuet/images/student/schedule/a.xlsx'))).toBeUndefined();
    expect(await sw.dispatch('fetch', sw.request('/x.js', 'cors', 'GET', 'https://other.example'))).toBeUndefined();
    expect(await sw.dispatch('fetch', sw.request('/x.json', 'cors', 'POST'))).toBeUndefined();
  });
});
