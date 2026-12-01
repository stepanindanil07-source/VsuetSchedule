import { IDBFactory } from 'fake-indexeddb';
import type { PackDocument } from '../src/domain/documents';
import { CancelledDownloadError, OfflineError, SlowDownloadError } from '../src/storage/documentFiles';
import { CancelledFetchError, NoConnectionError, SlowSiteError, type Fetcher } from '../src/sync/http';
import { IdbStore } from '../src/web/idb';
import { webDocuments, type PdfPorts } from '../src/web/webDocuments';

/** Документы в браузере: PDF из сборки открываются по адресу, скачанные с сайта лежат в IndexedDB. */

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2, 3]); // %PDF-
const form: PackDocument = { id: 'f', type: 'form', title: 'Заявление', file: 'files/forms/f.pdf', sizeBytes: 1 };
const order: PackDocument = { id: 'o', type: 'regulation', title: 'Приказ', file: '', sizeBytes: 1, url: 'https://vsuet.ru/documents/sveden/o.pdf' };

function setup(fetcher: Fetcher = async () => ({ status: 'OK', bytes: PDF, etag: null, lastModified: null })) {
  const calls: string[] = [];
  const ports: PdfPorts = {
    openUrl: (url) => (calls.push(`url ${url}`), true),
    openBytes: (bytes, title) => (calls.push(`bytes ${bytes.length} ${title}`), true),
    share: async (bytes, title) => void calls.push(`share ${bytes.length} ${title}`),
    shareLink: async (url, title) => void calls.push(`link ${url} ${title}`),
  };
  const store = new IdbStore('тест', new IDBFactory());
  const loadAsset = jest.fn(async () => PDF);
  const network = { online: true };
  const make = () =>
    webDocuments({
      store,
      assets: { 'files/forms/f.pdf': '/assets/f.pdf' },
      urlOf: (doc) => doc.url!.replace('https://vsuet.ru/', '/vsuet/'),
      fetcher,
      ports,
      loadAsset,
      online: () => network.online,
    });
  return { calls, ports, store, loadAsset, network, make };
}

describe('PDF из сборки', () => {
  it('«Открыть» открывает адрес сразу, не дожидаясь чтения: иначе Safari сочтёт это всплывающим окном', async () => {
    const { calls, make } = setup();
    const files = await make();
    const opened = files.open(form);
    expect(calls).toEqual(['url /assets/f.pdf']);
    await expect(opened).resolves.toBe('OPENED');
  });

  it('браузер не дал открыть окно: сообщаем, что открыть нечем', async () => {
    const { ports, make } = setup();
    ports.openUrl = () => false;
    await expect((await make()).open(form)).resolves.toBe('NO_VIEWER');
  });

  it('файла нет в сборке это ошибка с именем файла', async () => {
    const files = await setup().make();
    await expect(files.open({ ...form, file: 'files/forms/other.pdf' })).rejects.toThrow('other.pdf');
  });

  it('«Поделиться» читает файл и передаёт его с названием', async () => {
    const { calls, loadAsset, make } = setup();
    await (await make()).share(form);
    expect(loadAsset).toHaveBeenCalledWith('/assets/f.pdf');
    expect(calls).toEqual(['share 8 Заявление']);
  });
});

describe('PDF с сайта вуза', () => {
  it('«Скачивать перед открытием» не нужно: файл открывается сразу', async () => {
    expect((await setup().make()).needsDownloadToOpen).toBe(false);
  });

  it('«Открыть» открывает копию на самой странице сразу, без ожидания: Safari разрешает окно только сразу после нажатия', async () => {
    const { calls, make } = setup();
    const files = await make();
    const opened = files.open(order);
    expect(calls).toEqual(['url /vsuet/documents/sveden/o.pdf']);
    await expect(opened).resolves.toBe('OPENED');
  });

  it('без интернета открывается сохранённая копия из памяти браузера', async () => {
    const { calls, network, make } = setup();
    const files = await make();
    await files.download(order);
    network.online = false;
    await expect(files.open(order)).resolves.toBe('OPENED');
    expect(calls).toEqual(['bytes 8 Приказ']);
  });

  it('без интернета и без копии файл не открыть: об этом говорит понятная ошибка', async () => {
    const { calls, network, make } = setup();
    network.online = false;
    await expect((await make()).open(order)).rejects.toBeInstanceOf(OfflineError);
    expect(calls).toEqual([]);
  });

  it('до сохранения копии нет, после есть', async () => {
    const files = await setup().make();
    expect(files.saved(order)).toBe(false);
    await files.download(order);
    expect(files.saved(order)).toBe(true);
  });

  it('браузер не дал открыть окно: сообщаем, что открыть нечем', async () => {
    const { ports, make } = setup();
    ports.openUrl = () => false;
    await expect((await make()).open(order)).resolves.toBe('NO_VIEWER');
  });

  it('«Поделиться» без копии отправляет ссылку на документ, с копией сам файл', async () => {
    const { calls, make } = setup();
    const files = await make();
    await files.share(order);
    expect(calls).toEqual(['link https://vsuet.ru/documents/sveden/o.pdf Приказ']);
    calls.length = 0;
    await files.download(order);
    await files.share(order);
    expect(calls).toEqual(['share 8 Приказ']);
  });

  it('скачанное переживает перезапуск страницы', async () => {
    const { make } = setup();
    await (await make()).download(order);
    const again = await make();
    expect(again.saved(order)).toBe(true);
  });

  it('не PDF с сайта: ошибка, копии нет', async () => {
    const { make } = setup(async () => ({ status: 'OK', bytes: new TextEncoder().encode('<html>'), etag: null, lastModified: null }));
    const files = await make();
    await expect(files.download(order)).rejects.toThrow('не PDF');
    expect(files.saved(order)).toBe(false);
  });

  it('ошибки сети переводятся в понятные', async () => {
    for (const [thrown, expected] of [
      [new NoConnectionError('нет'), OfflineError],
      [new SlowSiteError('долго'), SlowDownloadError],
      [new CancelledFetchError('стоп'), CancelledDownloadError],
    ] as const) {
      const files = await setup(async () => {
        throw thrown;
      }).make();
      await expect(files.download(order)).rejects.toBeInstanceOf(expected);
    }
  });

  it('тот же документ дважды не качается, отмена прерывает загрузку', async () => {
    let calls = 0;
    let signal: AbortSignal | undefined;
    const fetcher: Fetcher = (request) => {
      calls += 1;
      signal = request.signal;
      return new Promise((_, reject) => request.signal?.addEventListener('abort', () => reject(new CancelledFetchError('стоп'))));
    };
    const files = await setup(fetcher).make();
    const first = files.download(order);
    const second = files.download(order);
    expect(calls).toBe(1);
    files.cancel(order);
    await expect(first).rejects.toBeInstanceOf(CancelledDownloadError);
    await expect(second).rejects.toBeInstanceOf(CancelledDownloadError);
    expect(signal?.aborted).toBe(true);
    files.cancel(order); // ничего не идёт: не ошибка
  });

});
