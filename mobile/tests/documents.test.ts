import { bundledDocuments, expiredUntil, findAid, formatSize, nearPack, parsePack, remoteDocuments, searchPack, studyYear, yearEnd } from '../src/domain/documents';
import { rawPack } from './support/documents';

const pack = parsePack(rawPack);
const situation = (id: string) => pack.situations.find((s) => s.id === id)!;

describe('разбор пакета', () => {
  it('строки сроков и важного становятся строками с необязательным сроком действия', () => {
    expect(situation('leave').deadlines).toEqual([{ text: 'Деканат отвечает за 2 дня' }]);
    expect(situation('social').notes).toEqual([{ text: 'Назначают со дня подачи' }, { text: 'Надбавка 50 ₽ первому курсу', validUntil: '2026-12-31', source: 'приказ № 1' }]);
  });

  it('разделы по порядку, строки матпомощи и бланк заявления', () => {
    expect(pack.categories.map((c) => c.title)).toEqual(['Учёба', 'Деньги']);
    expect(pack.aidRows).toHaveLength(3);
    expect(pack.aidFormId).toBe('form-aid');
    expect(pack.verified).toBe('2026-11-28');
  });

  it('внутри приложения только бланки, образцы и перечни, в порядке запроса', () => {
    expect(bundledDocuments(pack).map((d) => d.id)).toEqual(['form-leave', 'form-aid', 'sample-note', 'ref-aid']);
    expect(bundledDocuments(pack, ['reg-leave', 'sample-note', 'нет такого', 'form-aid']).map((d) => d.id)).toEqual(['sample-note', 'form-aid']);
  });
});

describe('документы с сайта вуза', () => {
  it('все или названные, в порядке запроса', () => {
    expect(remoteDocuments(pack).map((d) => d.id)).toEqual(['reg-leave', 'order-money', 'schedule-all']);
    expect(remoteDocuments(pack, ['schedule-all', 'form-aid', 'reg-leave']).map((d) => d.id)).toEqual(['schedule-all', 'reg-leave']);
    expect(situation('leave').regulationId).toBe('reg-leave');
  });

  it('размер в мегабайтах с запятой, не меньше десятой', () => {
    expect([formatSize(250191), formatSize(7104144), formatSize(5480141), formatSize(900)]).toEqual(['0,3 МБ', '7,1 МБ', '5,5 МБ', '0,1 МБ']);
  });
});

describe('поиск', () => {
  const found = (query: string) => searchPack(pack, query).situations.map((s) => s.id);

  it('по названию, описанию и ключевым словам, без регистра и «ё»', () => {
    expect(found('МАТЕРИАЛЬНАЯ')).toEqual(['help']);
    expect(found('временно')).toEqual(['leave']);
    expect(found('академ')).toEqual(['leave']);
    expect(found('еще деньги')).toEqual(['help']);
    expect(found('учебы')).toEqual(['leave']);
  });

  it('все слова запроса в любом порядке; пустой и незнакомый запрос ничего не находят', () => {
    expect(found('помощь материальная')).toEqual(['help']);
    expect(found('помощь отпуск')).toEqual([]);
    expect(found('   ')).toEqual([]);
    expect(found('общежитие')).toEqual([]);
  });

  it('документы ищутся по названию: и в приложении, и на сайте', () => {
    expect(searchPack(pack, 'заявление').documents.map((d) => d.id)).toEqual(['form-leave', 'form-aid']);
    expect(searchPack(pack, 'положение').documents.map((d) => d.id)).toEqual(['reg-leave']);
  });
});

describe('поиск прощает обычные слова', () => {
  const found = (query: string) => searchPack(pack, query).situations.map((s) => s.id);
  const near = (query: string) => nearPack(pack, query).map((s) => s.id);

  it('другое окончание и одна опечатка', () => {
    expect(found('материальную помощь')).toEqual(['help']);
    expect(found('выплату')).toEqual(['help', 'social']);
    expect(found('пересдачу')).toEqual(['leave']);
    expect(found('пересдча')).toEqual(['leave']);
    expect(found('абракадабра')).toEqual([]);
    expect(found('отпускник')).toEqual([]);
  });

  it('слова-связки не мешают, но из одних связок ничего не пропадает', () => {
    expect(found('как мне получить материальную помощь')).toEqual(['help']);
    expect(found('взять академ')).toEqual(['leave']);
  });

  it('разговорные слова: военкомат, перевестись, академический', () => {
    const words = parsePack({ ...rawPack, situations: [
      { ...rawPack.situations[0], id: 'army', title: 'Служба', summary: '', keywords: ['армия', 'повестка'] },
      { ...rawPack.situations[0], id: 'move', title: 'Перевод в другой вуз', summary: '', keywords: [] },
      { ...rawPack.situations[0], id: 'rest', title: 'Академотпуск', summary: '', keywords: [] },
    ] });
    const ids = (query: string) => searchPack(words, query).situations.map((s) => s.id);
    expect(ids('военкомат')).toEqual(['army']);
    expect(ids('перевестись')).toEqual(['move']);
    expect(ids('академический отпуск')).toEqual(['rest']);
  });

  it('когда все слова вместе не нашлись, предлагается похожее; при точном ответе и по одному слову нет', () => {
    expect(near('помощь отпуск')).toEqual(['help', 'leave']);
    expect(near('материальная помощь')).toEqual([]);
    expect(near('абракадабра')).toEqual([]);
    expect(near('абра кадабра')).toEqual([]);
  });
});

describe('сроки', () => {
  it('в день окончания сведения ещё действуют, на следующий уже нет', () => {
    expect(expiredUntil(situation('social'), '2026-12-31')).toBeNull();
    expect(expiredUntil(situation('social'), '2027-01-01')).toBe('2026-12-31');
    expect(expiredUntil(situation('leave'), '2030-01-01')).toBeNull();
  });

  it('учебный год проверки: с сентября до конца августа следующего года', () => {
    expect([studyYear(pack), yearEnd(pack)]).toEqual(['2026–2027', '2027-08-31']);
    const spring = { ...pack, verified: '2027-03-10' };
    expect([studyYear(spring), yearEnd(spring)]).toEqual(['2026–2027', '2027-08-31']);
  });
});

describe('матпомощь', () => {
  const who = (query: string, category: 'I' | 'II' | 'III' | null) => findAid(pack.aidRows, query, category).map((r) => r.who);

  it('по тексту и категории; общая строка входит в каждую категорию', () => {
    expect(who('', null)).toHaveLength(3);
    expect(who('донор', null)).toEqual(['Доноры']);
    expect(who('', 'I')).toEqual(['Студенты, потерявшие родителя', 'Все при тяжёлом положении']);
    expect(who('', 'II')).toEqual(['Все при тяжёлом положении']);
    expect(who('тяжелом', 'III')).toEqual(['Все при тяжёлом положении']);
    expect(who('донор', 'I')).toEqual([]);
  });
});
