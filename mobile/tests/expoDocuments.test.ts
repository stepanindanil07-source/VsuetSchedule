import * as IntentLauncher from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';
import type { PackDocument } from '../src/domain/documents';
import { CancelledFetchError, fetchFile, NoConnectionError, PermanentFetchError, SlowSiteError, type Fetcher } from '../src/sync/http';
import { CancelledDownloadError, OfflineError, SlowDownloadError } from '../src/storage/documentFiles';
import { expoDocuments } from '../src/storage/expoDocuments';

const mockCopied: string[] = [];
const mockDisk = new Map<string, Uint8Array>();
jest.mock('expo-asset', () => ({ Asset: { fromModule: (id: number) => ({ localUri: `file:///bundle/${id}.pdf`, downloadAsync: async () => undefined }) } }));
// память вместо диска телефона
jest.mock('expo-file-system', () => {
  class Node {
    uri: string;
    constructor(...parts: Array<string | { uri: string }>) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    get exists() {
      return mockDisk.has(this.uri);
    }
    create() {
      mockDisk.set(this.uri, new Uint8Array());
    }
    async write(bytes: Uint8Array) {
      mockDisk.set(this.uri, bytes);
    }
    delete() {
      mockDisk.delete(this.uri);
    }
    async copy(target: Node) {
      mockCopied.push(`${this.uri} -> ${target.uri}`);
      mockDisk.set(target.uri, mockDisk.get(this.uri) ?? new Uint8Array());
    }
    // как и на телефоне, перенос асинхронный
    async move(target: Node) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      mockDisk.set(target.uri, mockDisk.get(this.uri)!);
      mockDisk.delete(this.uri);
    }
  }
  return { File: Node, Directory: Node, Paths: { cache: { uri: 'file:///cache' }, document: { uri: 'file:///app' } } };
});
jest.mock('expo-file-system/legacy', () => ({ getContentUriAsync: async (uri: string) => uri.replace('file://', 'content://') }));
jest.mock('expo-intent-launcher', () => ({ startActivityAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(async () => undefined) }));

const launch = IntentLauncher.startActivityAsync as jest.Mock;
const doc: PackDocument = { id: 'f', type: 'form', title: 'Заявление: отпуск/выход', file: 'files/forms/f.pdf', sizeBytes: 1 };
const files = expoDocuments({ 'files/forms/f.pdf': 7 });

beforeEach(() => {
  mockCopied.length = 0;
  mockDisk.clear();
  launch.mockReset();
});

describe('PDF на телефоне', () => {
  it('файл копируется под названием документа и открывается с правом чтения', async () => {
    launch.mockResolvedValue({ resultCode: 0 });
    await expect(files.open(doc)).resolves.toBe('OPENED');
    expect(mockCopied).toEqual(['file:///bundle/7.pdf -> file:///cache/documents/Заявление отпуск выход.pdf']);
    expect(launch).toHaveBeenCalledWith('android.intent.action.VIEW', { data: 'content:///cache/documents/Заявление отпуск выход.pdf', type: 'application/pdf', flags: 1 });
  });

  it('программа открылась и ещё не закрыта: ответ не ждёт её закрытия', async () => {
    launch.mockReturnValue(new Promise(() => undefined));
    await expect(files.open(doc)).resolves.toBe('OPENED');
  });

  it('открыть нечем: об этом сообщается, прочие ошибки уходят наружу', async () => {
    launch.mockRejectedValue(new Error('No Activity found to handle Intent { act=android.intent.action.VIEW }'));
    await expect(files.open(doc)).resolves.toBe('NO_VIEWER');
    launch.mockRejectedValue(new Error('сломалось'));
    await expect(files.open(doc)).rejects.toThrow('сломалось');
    await expect(files.open({ ...doc, file: 'files/forms/other.pdf' })).rejects.toThrow('other.pdf');
  });

  it('«Поделиться» передаёт копию с названием', async () => {
    await files.share(doc);
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/documents/Заявление отпуск выход.pdf', { mimeType: 'application/pdf', dialogTitle: doc.title });
  });
});

describe('документы с сайта вуза', () => {
  const remote: PackDocument = { id: 'reg', type: 'regulation', title: 'Положение об отпусках', file: '', sizeBytes: 10, url: 'https://vsuet.ru/reg.pdf' };
  const SAVED = 'file:///app/docs/reg.pdf';
  const bytes = (text: string) => new TextEncoder().encode(text);
  const answers = jest.fn<ReturnType<Fetcher>, Parameters<Fetcher>>();
  const site = expoDocuments({}, answers);
  const ok = (text: string) => answers.mockResolvedValue({ status: 'OK', bytes: bytes(text), etag: null, lastModified: null });
  beforeEach(() => answers.mockReset());

  it('скачанный PDF остаётся в каталоге приложения', async () => {
    expect(site.saved(remote)).toBe(false);
    ok('%PDF-1.7 положение');
    await site.download(remote);
    expect(site.saved(remote)).toBe(true);
    expect(mockDisk.get(SAVED)).toEqual(bytes('%PDF-1.7 положение'));
    expect([...mockDisk.keys()].filter((k) => k.endsWith('.tmp'))).toEqual([]);
    expect(answers).toHaveBeenCalledWith({ url: remote.url, etag: null, lastModified: null, timeoutMs: 120_000, signal: expect.anything() });
  });

  it('страница ошибки или пустой ответ не сохраняются, прежняя копия цела', async () => {
    ok('<html>Ошибка</html>');
    await expect(site.download(remote)).rejects.toThrow();
    expect(site.saved(remote)).toBe(false);
    ok('%PDF-1 старая');
    await site.download(remote);
    ok('');
    await expect(site.download(remote)).rejects.toThrow();
    expect(mockDisk.get(SAVED)).toEqual(bytes('%PDF-1 старая'));
  });

  it('нет ответа это «нет сети», отказ сайта это обычная ошибка', async () => {
    answers.mockRejectedValue(new NoConnectionError('Нет соединения'));
    await expect(site.download(remote)).rejects.toBeInstanceOf(OfflineError);
    answers.mockRejectedValue(new PermanentFetchError('Сайт ответил 404'));
    const refused = await site.download(remote).catch((error: Error) => error);
    expect(refused).toBeInstanceOf(PermanentFetchError);
    expect(refused).not.toBeInstanceOf(OfflineError);
  });

  it('открывается и отправляется сохранённая копия под названием документа; без копии это ошибка', async () => {
    launch.mockResolvedValue({ resultCode: 0 });
    await expect(site.open(remote)).rejects.toThrow();
    ok('%PDF-1 положение');
    await site.download(remote);
    await expect(site.open(remote)).resolves.toBe('OPENED');
    expect(mockCopied).toEqual([`${SAVED} -> file:///cache/documents/Положение об отпусках.pdf`]);
    await site.share(remote);
    expect(Sharing.shareAsync).toHaveBeenLastCalledWith('file:///cache/documents/Положение об отпусках.pdf', expect.anything());
  });

  // один документ можно нажать на двух экранах, пока он качается: вторая запись испортила бы временный файл первой
  it('пока документ качается, повторное нажатие ждёт ту же загрузку', async () => {
    ok('%PDF-1 раз');
    await Promise.all([site.download(remote), site.download(remote)]);
    expect(answers).toHaveBeenCalledTimes(1);
    await site.download(remote);
    expect(answers).toHaveBeenCalledTimes(2);
    answers.mockRejectedValue(new NoConnectionError('Нет соединения'));
    const both = await Promise.allSettled([site.download(remote), site.download(remote)]);
    expect(both.map((r) => r.status)).toEqual(['rejected', 'rejected']);
  });

  // сетевой кэш Android отдавал прежний файл, не обращаясь к сайту: «Скачать заново» ничего не обновляло и без сети молчало
  it('загрузка всегда идёт на сайт, а не берётся из сетевого кэша', async () => {
    const original = global.fetch;
    const sent = jest.fn().mockResolvedValue({ status: 304, headers: { get: () => null } });
    global.fetch = sent as unknown as typeof fetch;
    await fetchFile({ url: remote.url!, etag: null, lastModified: null, timeoutMs: 1000 });
    expect(sent.mock.calls[0][1].headers['Cache-Control']).toBe('no-cache');
    global.fetch = original;
  });

  // долгая загрузка называлась «нет интернета», хотя сеть была
  it('сайт не успел за отведённое время: это не «нет сети», а медленный сайт', async () => {
    answers.mockRejectedValue(new SlowSiteError('Сайт не ответил вовремя'));
    await expect(site.download(remote)).rejects.toBeInstanceOf(SlowDownloadError);
  });

  it('«Отмена» прерывает загрузку, копия не появляется, следующая идёт заново', async () => {
    answers.mockImplementation(
      (request) => new Promise((_resolve, reject) => request.signal!.addEventListener('abort', () => reject(new CancelledFetchError('отменено')))),
    );
    const going = site.download(remote);
    site.cancel(remote);
    await expect(going).rejects.toBeInstanceOf(CancelledDownloadError);
    expect(site.saved(remote)).toBe(false);
    site.cancel(remote); // когда ничего не качается, отменять нечего
    ok('%PDF-1 заново');
    await site.download(remote);
    expect(site.saved(remote)).toBe(true);
  });

  it('запрос различает свой тайм-аут и отмену', async () => {
    const original = global.fetch;
    global.fetch = jest.fn((_url, init: RequestInit) => new Promise((_resolve, reject) => {
      const fail = () => reject(new Error('Aborted'));
      if (init.signal!.aborted) fail();
      else init.signal!.addEventListener('abort', fail);
    })) as unknown as typeof fetch;
    const request = { url: remote.url!, etag: null, lastModified: null };
    await expect(fetchFile({ ...request, timeoutMs: 5 })).rejects.toBeInstanceOf(SlowSiteError);
    const stop = new AbortController();
    const going = fetchFile({ ...request, timeoutMs: 1000, signal: stop.signal });
    stop.abort();
    await expect(going).rejects.toBeInstanceOf(CancelledFetchError);
    await expect(fetchFile({ ...request, timeoutMs: 1000, signal: stop.signal })).rejects.toBeInstanceOf(CancelledFetchError);
    global.fetch = original;
  });

  it('загрузка без ответа сети даёт NoConnectionError', async () => {
    const original = global.fetch;
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed')) as unknown as typeof fetch;
    await expect(fetchFile({ url: remote.url!, etag: null, lastModified: null, timeoutMs: 1000 })).rejects.toBeInstanceOf(NoConnectionError);
    global.fetch = original;
  });
});
