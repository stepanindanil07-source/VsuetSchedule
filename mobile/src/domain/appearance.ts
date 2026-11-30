/**
 * Выбор оформления пользователем. Особая тема имеет собственный вид; цвет при ней помнится, но не действует. Светлый или тёмный вид
 * (`mode`) один на всё, что умеет быть тем и другим: четыре цвета и темы с фото; у рисованных тем вид один.
 */
export const MODES = ['system', 'light', 'dark'] as const;
export const ACCENTS = ['blue', 'green', 'violet', 'orange'] as const;
export const SPECIAL_THEMES = ['notebook', 'chalk', 'blueprint', 'zefir', 'cloud', 'snow', 'cocoa', 'garland', 'fjord', 'road', 'own'] as const;

export type Mode = (typeof MODES)[number];
export type Accent = (typeof ACCENTS)[number];
export type SpecialTheme = (typeof SPECIAL_THEMES)[number];

export interface Appearance {
  mode: Mode;
  accent: Accent;
  special: SpecialTheme | null;
  /** Адрес копии своего фото на телефоне; помнится и при других темах. */
  photo: string | null;
}

/**
 * Сезонные темы: в настройках стоят своим рядом. Приложение их само не включает и после сезона не убирает; новый сезон приходит с
 * обновлением приложения.
 */
export const SEASONS: ReadonlyArray<{ title: string; themes: readonly SpecialTheme[] }> = [{ title: 'Зимние', themes: ['snow', 'cocoa', 'garland'] }];

/** Темы, у которых за приложением снимок. */
export const isPhotoTheme = (special: SpecialTheme | null): special is 'fjord' | 'road' | 'own' => special === 'fjord' || special === 'road' || special === 'own';

export const DEFAULT_APPEARANCE: Appearance = { mode: 'system', accent: 'blue', special: null, photo: null };

const known = <T extends string>(list: readonly T[], value: unknown): T | undefined => list.find((item) => item === value);

/** Разбирает сохранённую настройку; всё непонятное (в том числе тема из другой версии) заменяется обычным по отдельности. */
export function parseAppearance(raw: string | null): Appearance {
  // photoMode: прежний отдельный «Вид с фото»
  let saved: Partial<Record<keyof Appearance | 'photoMode', unknown>> = {};
  try {
    saved = (JSON.parse(raw ?? '{}') as typeof saved) ?? {};
  } catch {
    // повреждённая настройка: считаем, что её нет
  }
  const photo = typeof saved.photo === 'string' && saved.photo !== '' ? saved.photo : null;
  const named = known(SPECIAL_THEMES, saved.special) ?? null;
  const special = named === 'own' && photo === null ? null : named;
  // у кого выбрано фото, после обновления вид не меняется: общим становится прежний вид этого фото
  const shown = isPhotoTheme(special) ? known(MODES, saved.photoMode) : undefined;
  return {
    mode: shown ?? known(MODES, saved.mode) ?? DEFAULT_APPEARANCE.mode,
    accent: known(ACCENTS, saved.accent) ?? DEFAULT_APPEARANCE.accent,
    special,
    photo,
  };
}
