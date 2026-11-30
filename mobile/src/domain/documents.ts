/**
 * Документы вуза для студента: ситуации («что мне нужно сделать»), бланки и таблица матпомощи. Данные приходят пакетом, который
 * переносит tools/documents/import.py.
 */
export type DocumentType = 'form' | 'reference' | 'sample' | 'regulation' | 'schedule' | 'order';

export interface PackDocument {
  id: string;
  type: DocumentType;
  title: string;
  /** Путь внутри пакета (у объединённого из нескольких пуст). */
  file: string;
  sizeBytes: number;
  /** Адрес на сайте вуза: есть у документов, которых нет в приложении. */
  url?: string;
  /** Оговорка о самом документе: показывается рядом с ним. */
  note?: string;
}

/** Строка срока или важного условия; `validUntil`: последний день, когда она действует. */
export interface Line {
  text: string;
  validUntil?: string;
  /** Приказ или другой источник строки. */
  source?: string;
}

export interface Situation {
  id: string;
  categoryId: string;
  title: string;
  summary: string;
  submitTo: string | null;
  formIds: string[];
  attachments: string[];
  steps: string[];
  deadlines: Line[];
  notes: Line[];
  relatedDocumentIds: string[];
  /** Положение, по которому составлена ситуация. */
  regulationId: string | null;
  sourceRef: string;
  keywords: string[];
}

export type AidCategory = 'I' | 'II' | 'III';

export interface AidRow {
  /** «I», «II», «III» или несколько через запятую. */
  category: string;
  who: string;
  documents: string[];
}

export interface DocumentPack {
  /** День проверки данных, «YYYY-MM-DD». */
  verified: string;
  /** Ситуации блока «Частое». */
  featured: string[];
  categories: Array<{ id: string; title: string }>;
  situations: Situation[];
  documents: PackDocument[];
  aidRows: AidRow[];
  /** Бланк заявления на матпомощь: по нему ситуация узнаёт, что ей нужен поиск категории. */
  aidFormId: string | null;
}

/** Эти документы лежат внутри приложения. */
export const BUNDLED_TYPES: readonly DocumentType[] = ['form', 'sample', 'reference'];

interface RawPack {
  verified: string;
  featured: string[];
  categories: Array<{ id: string; title: string; order: number }>;
  situations: Array<Omit<Situation, 'deadlines' | 'notes'> & { deadlines: Array<string | Line>; notes: Array<string | Line> }>;
  documents: PackDocument[];
  materialAid: { formId: string | null; rows: AidRow[] };
}

const line = (value: string | Line): Line => (typeof value === 'string' ? { text: value } : value);

/** Пакет из сборки приложения. Формат уже проверен инструментом переноса. */
export function parsePack(raw: unknown): DocumentPack {
  const pack = raw as RawPack;
  return {
    verified: pack.verified,
    featured: pack.featured,
    categories: [...pack.categories].sort((a, b) => a.order - b.order).map(({ id, title }) => ({ id, title })),
    situations: pack.situations.map((s) => ({ ...s, deadlines: s.deadlines.map(line), notes: s.notes.map(line) })),
    documents: pack.documents,
    aidRows: pack.materialAid.rows,
    aidFormId: pack.materialAid.formId,
  };
}

export const isBundled = (doc: PackDocument): boolean => BUNDLED_TYPES.includes(doc.type);

/** Все документы или названные, в порядке запроса. */
const picked = (pack: DocumentPack, ids?: readonly string[]): PackDocument[] =>
  ids === undefined ? pack.documents : ids.flatMap((id) => pack.documents.filter((d) => d.id === id));

/** Документы внутри приложения. */
export const bundledDocuments = (pack: DocumentPack, ids?: readonly string[]): PackDocument[] => picked(pack, ids).filter(isBundled);

/** Документы, которые скачиваются с сайта вуза. */
export const remoteDocuments = (pack: DocumentPack, ids?: readonly string[]): PackDocument[] => picked(pack, ids).filter((d) => !isBundled(d));

/** «0,3 МБ»; меньше десятой не пишется. */
export const formatSize = (bytes: number): string => `${Math.max(0.1, bytes / 1e6).toFixed(1).replace('.', ',')} МБ`;

const plain = (text: string): string => text.toLowerCase().replace(/ё/g, 'е');

/** Слова, без которых запрос значит то же самое. */
const FILLER = new Set(['а', 'и', 'в', 'во', 'на', 'о', 'об', 'по', 'из', 'с', 'со', 'к', 'у', 'для', 'за', 'как', 'мне', 'я', 'получить', 'взять', 'оформить', 'нужна', 'нужно', 'нужен', 'хочу', 'сделать']);

/** Как говорят студенты (начало слова) и какими словами это названо в документах. */
const SPOKEN: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['перевест', ['перевод']],
  ['военком', ['армия', 'военн', 'повестк']],
  ['академичес', ['академ']],
];

const ENDING = /(иями|ями|ами|ией|ого|его|ому|ему|ыми|ими|ую|юю|ая|яя|ое|ее|ой|ей|ий|ый|ам|ям|ах|ях|ом|ем|ов|ев|ию|ия|ии|ие|а|я|у|ю|ы|и|о|е|ь)$/;

/** Слово без окончания; короткий остаток слишком многое нашёл бы, тогда слово остаётся целым. */
const stem = (word: string): string => {
  const short = word.replace(ENDING, '');
  return short.length >= 4 ? short : word;
};

/** Отличаются не больше чем одной буквой: пропущенной, лишней или заменённой. */
function oneTypo(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let from = 0;
  while (from < a.length && a[from] === b[from]) from += 1;
  let tail = 0;
  while (tail < Math.min(a.length, b.length) - from && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
  return Math.max(a.length, b.length) - from - tail <= 1;
}

/** Значимые слова запроса; если все они связки, берутся все. */
function queryWords(query: string): string[] {
  const all = plain(query).split(/[^a-zа-я0-9]+/).filter(Boolean);
  const meaningful = all.filter((w) => !FILLER.has(w));
  return meaningful.length > 0 ? meaningful : all;
}

/** Есть ли слово запроса в тексте: как есть, с другим окончанием, другим словом о том же или с одной опечаткой. */
function holds(word: string, haystack: string): boolean {
  const root = stem(word);
  if (haystack.includes(word) || haystack.includes(root)) return true;
  if (SPOKEN.some(([start, same]) => word.startsWith(start) && same.some((s) => haystack.includes(s)))) return true;
  // в коротком слове одна другая буква это уже другое слово
  if (word.length < 6) return false;
  return haystack.split(/[^a-zа-я0-9]+/).some((have) => oneTypo(word, have) || (root.length >= 6 && oneTypo(root, have.slice(0, root.length))));
}

/** Все слова запроса есть в тексте, в любом порядке. Пустой запрос ничего не находит. */
function matcher(query: string): (text: string) => boolean {
  const words = queryWords(query);
  return (text) => {
    const haystack = plain(text);
    return words.length > 0 && words.every((word) => holds(word, haystack));
  };
}

const about = (s: Situation): string => [s.title, s.summary, ...s.keywords].join(' ');

export function searchPack(pack: DocumentPack, query: string): { situations: Situation[]; documents: PackDocument[] } {
  const fits = matcher(query);
  return {
    situations: pack.situations.filter((s) => fits(about(s))),
    documents: pack.documents.filter((d) => fits(d.title)),
  };
}

/** Столько похожих ситуаций предлагается самое большее. */
const NEAR = 5;

/**
 * Когда все слова вместе не нашлись нигде: ситуации, где есть хотя бы часть из них. Сначала те, где слов больше, затем по порядку слов
 * в запросе.
 */
export function nearPack(pack: DocumentPack, query: string): Situation[] {
  const words = queryWords(query);
  const exact = searchPack(pack, query);
  if (words.length < 2 || exact.situations.length + exact.documents.length > 0) return [];
  return pack.situations
    .map((situation) => {
      const haystack = plain(about(situation));
      const hit = words.map((w, i) => (holds(w, haystack) ? i : -1)).filter((i) => i >= 0);
      return { situation, hits: hit.length, first: hit[0] ?? 0 };
    })
    .filter((s) => s.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.first - b.first)
    .slice(0, NEAR)
    .map((s) => s.situation);
}

/** Самая поздняя из прошедших дат окончания в ситуации; null: просроченного нет. */
export function expiredUntil(situation: Situation, today: string): string | null {
  const past = [...situation.deadlines, ...situation.notes].map((l) => l.validUntil).filter((until): until is string => until !== undefined && today > until);
  return past.sort().at(-1) ?? null;
}

/** Первый год учебного года, в котором проверены данные: он начинается 1 сентября. */
const startYear = (pack: DocumentPack): number => Number(pack.verified.slice(0, 4)) - (Number(pack.verified.slice(5, 7)) >= 9 ? 0 : 1);

export const studyYear = (pack: DocumentPack): string => `${startYear(pack)}–${startYear(pack) + 1}`;

/** Последний день учебного года проверки: после него данные считаются прошлогодними. */
export const yearEnd = (pack: DocumentPack): string => `${startYear(pack) + 1}-08-31`;

export function findAid(rows: readonly AidRow[], query: string, category: AidCategory | null): AidRow[] {
  const fits = matcher(query);
  const all = query.trim() === '';
  return rows.filter((r) => (category === null || r.category.split(',').some((c) => c.trim() === category)) && (all || fits(r.who)));
}

/** Сохранённые отметки шагов; испорченное значение: отметок нет. */
export function parseChecks(raw: string | null): Record<string, string[]> {
  if (raw === null) return {};
  try {
    const saved: unknown = JSON.parse(raw);
    if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter(([, steps]) => Array.isArray(steps) && steps.every((x) => typeof x === 'string')) as Array<[string, string[]]>);
  } catch {
    return {};
  }
}

export function toggled(checks: Record<string, string[]>, situationId: string, step: string): Record<string, string[]> {
  const steps = checks[situationId] ?? [];
  return { ...checks, [situationId]: steps.includes(step) ? steps.filter((x) => x !== step) : [...steps, step] };
}
