import { makeFetcher } from '../src/sync/http';
import { viaProxy } from '../src/web/proxy';
import { webPhotos, type PhotoPorts } from '../src/web/webPhotos';

describe('адреса через посредника', () => {
  it('файл сайта вуза запрашивается у посредника тем же путём', () => {
    expect(viaProxy('')('https://vsuet.ru/images/student/schedule/uits.xlsx')).toBe('/vsuet/images/student/schedule/uits.xlsx');
    expect(viaProxy('https://p.example')('https://vsuet.ru/documents/sveden/a%20b.pdf?x=1')).toBe('https://p.example/vsuet/documents/sveden/a%20b.pdf?x=1');
    expect(viaProxy('https://p.example/')('https://vsuet.ru/a')).toBe('https://p.example/vsuet/a');
  });

  it('чужие адреса не пропускаются', () => {
    expect(() => viaProxy('')('https://evil.example/images/x')).toThrow(/vsuet\.ru/);
    expect(() => viaProxy('')('http://vsuet.ru/a')).toThrow(/https/);
    expect(() => viaProxy('')('https://vsuet.ru.evil.example/a')).toThrow(/vsuet\.ru/);
  });
});

describe('загрузка файла через посредника', () => {
  const original = global.fetch;
  afterEach(() => {
    global.fetch = original;
  });

  it('запрос идёт на адрес посредника с теми же условными заголовками, ответ разбирается как обычно', async () => {
    const seen: Array<{ url: string; headers: Record<string, string> }> = [];
    global.fetch = (async (url: string, init: { headers: Record<string, string> }) => {
      seen.push({ url, headers: init.headers });
      return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { etag: '"e1"', 'last-modified': 'Tue, 01 Dec 2026 10:00:00 GMT' } });
    }) as unknown as typeof fetch;
    const result = await makeFetcher(viaProxy(''))({ url: 'https://vsuet.ru/images/student/schedule/a.xlsx', etag: '"old"', lastModified: null, timeoutMs: 5000 });
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe('/vsuet/images/student/schedule/a.xlsx');
    expect(seen[0].headers['If-None-Match']).toBe('"old"');
    expect(result).toEqual({ status: 'OK', bytes: new Uint8Array([1, 2, 3]), etag: '"e1"', lastModified: 'Tue, 01 Dec 2026 10:00:00 GMT' });
  });

  it('ответ 304 посредника значит «не менялся»', async () => {
    global.fetch = (async () => new Response(null, { status: 304 })) as unknown as typeof fetch;
    await expect(makeFetcher(viaProxy(''))({ url: 'https://vsuet.ru/a', etag: '"e"', lastModified: null, timeoutMs: 5000 })).resolves.toEqual({ status: 'NOT_MODIFIED' });
  });
});

describe('своё фото в браузере', () => {
  const ports = (file: Blob | null): PhotoPorts => ({ pickFile: async () => file, toDataUrl: async () => 'data:image/jpeg;base64,QUJD' });

  it('выбранный снимок становится адресом-данными, который переживёт перезапуск', async () => {
    const photos = webPhotos(ports(new Blob(['x'])));
    const uri = await photos.pick();
    expect(uri).toBe('data:image/jpeg;base64,QUJD');
    expect(photos.exists(uri!)).toBe(true);
  });

  it('окно закрыли без выбора это null, чужой адрес не считается снимком', async () => {
    const photos = webPhotos(ports(null));
    expect(await photos.pick()).toBeNull();
    expect(photos.exists('file:///old.jpg')).toBe(false);
    expect(photos.exists('blob:https://x/1')).toBe(false);
  });
});
