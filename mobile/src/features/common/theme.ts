import { createContext, createElement, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme, type ImageSourcePropType } from 'react-native';
import { DEFAULT_APPEARANCE, type Accent, type Appearance, type SpecialTheme } from '../../domain/appearance';
import type { PlanName } from '../../plan/appearance';

/** Вид занятия для оформления: цвет подписи типа и цвет полосы на краю карточки. */
export type LessonKind = 'LECTURE' | 'PRACTICE' | 'LAB' | 'EXAM' | 'CREDIT' | 'OTHER';

/** Рисованные фоны за всем приложением (features/common/Wallpaper.tsx). */
export const WALLPAPERS = ['gingham', 'clouds', 'snow', 'cocoa', 'garland'] as const;
export type Wallpapered = (typeof WALLPAPERS)[number];

export interface Theme {
  background: string;
  card: string;
  text: string;
  muted: string;
  /** Важнее обычного серого: время окончания занятия. */
  secondary: string;
  kinds: Record<LessonKind, { ink: string; bar: string }>;
  border: string;
  primary: string;
  onPrimary: string;
  accent: string;
  warningBg: string;
  warningText: string;
  errorText: string;
  /** Тёмная ли тема: для строки состояния и навигации. */
  dark: boolean;
  /** Шрифт темы (scale: во сколько раз крупнее обычных кегли; bold: начертание для жирного текста) или null: обычный шрифт телефона. */
  font: { family: string; scale: number; bold?: string } | null;
  /** Свой шрифт и цвет заголовков экранов или null: заголовок оформлен как остальной текст темы. */
  titleFont: { family: string; scale: number; colour: string } | null;
  /** Что нарисовано за содержимым экрана. `photo` и рисованные «обои» рисуются один раз за всем приложением. */
  backdrop: 'plain' | 'grid' | 'chalk' | 'blueprint' | 'photo' | Wallpapered;
  /** Снимок за всем приложением. */
  photo: ImageSourcePropType | null;
  /** Затемнение снимка сверху вниз. */
  shade: Array<{ offset: number; opacity: number }>;
  /**
   * Как пишется текст прямо на фоне: белым (над снимком) или, с `keepInk`, цветом темы; `backing`: подложка под ним. null: фон
   * обычный.
   */
  onBackdrop: { backing: string | null; keepInk?: boolean } | null;
  /** Невыбранная половина переключателя, лежащего прямо на фоне, или null. */
  segmentIdle: { background: string; ink: string } | null;
  /** Дополнительный отступ текстовых экранов слева (поле тетради). */
  gutter: number;
  radius: { card: number; button: number };
  /** Небольшие кнопки второстепенных действий. */
  soft: { background: string; ink: string };
  /** Контур этих кнопок там, где их заливка сливается с фоном, или null. */
  softEdge: string | null;
  /** Цвет контура невыбранных вариантов выбора и второстепенных кнопок; null: они рисуются заливкой. */
  outline: string | null;
  /** Контуры карточек и вариантов выбора пунктирные. */
  dashed: boolean;
  /** Черта под заголовком и над нижними вкладками или null. */
  rule: { color: string; width: number; dashed: boolean } | null;
  /** Заголовки, вкладки и переключатели заглавными буквами. */
  caps: boolean;
  /** Как отмечена активная вкладка, кроме цвета. */
  tabMark: 'none' | 'underline' | 'overline' | 'pill';
  /** Каким набором цветов рисуется план этажей. */
  plan: PlanName;
  /** Рама вокруг всего приложения или null. */
  frame: { color: string; width: number } | null;
  /** Тень карточек (boxShadow) или null. */
  cardShadow: string | null;
}

type Colours = Pick<Theme, 'background' | 'card' | 'text' | 'muted' | 'secondary' | 'kinds' | 'border' | 'primary' | 'onPrimary' | 'accent' | 'warningBg' | 'warningText' | 'errorText'>;

const light: Colours = {
  background: '#F3F4F8',
  card: '#FFFFFF',
  text: '#16181D',
  muted: '#6B7280',
  secondary: '#374151',
  kinds: {
    LECTURE: { ink: '#2447B8', bar: '#2F5BEA' },
    PRACTICE: { ink: '#0F6B45', bar: '#17935F' },
    LAB: { ink: '#8A4B00', bar: '#D9860B' },
    EXAM: { ink: '#A8201A', bar: '#D92D20' },
    CREDIT: { ink: '#6B21A8', bar: '#8B5CF6' },
    OTHER: { ink: '#4B5563', bar: '#C3C8D2' },
  },
  border: '#E1E4EA',
  primary: '#2F5BEA',
  onPrimary: '#FFFFFF',
  accent: '#E8EEFF',
  warningBg: '#FFF4D6',
  warningText: '#6B4E00',
  errorText: '#B42318',
};

const dark: Colours = {
  background: '#0F1115',
  card: '#1A1D24',
  text: '#ECEEF3',
  muted: '#9AA1AE',
  secondary: '#C5CAD5',
  kinds: {
    LECTURE: { ink: '#9DB4FF', bar: '#5B7FF0' },
    PRACTICE: { ink: '#6FD3A6', bar: '#2FAE7A' },
    LAB: { ink: '#F2B766', bar: '#D9922B' },
    EXAM: { ink: '#FF9A92', bar: '#E5564B' },
    CREDIT: { ink: '#C9A6FF', bar: '#9D74F0' },
    OTHER: { ink: '#B4BAC6', bar: '#4A505C' },
  },
  border: '#2A2E37',
  primary: '#7C9BFF',
  onPrimary: '#0F1115',
  accent: '#222A44',
  warningBg: '#3A3010',
  warningText: '#F3D675',
  errorText: '#FF8A80',
};

/** Цвета кнопок и выделения и лёгкий оттенок фона; всё остальное берётся из светлой или тёмной основы. */
type Tint = Pick<Theme, 'primary' | 'onPrimary' | 'accent' | 'background'> & Partial<Pick<Theme, 'card' | 'border'>>;

const TINTS: Record<Accent, { light: Tint; dark: Tint }> = {
  blue: { light: light, dark },
  green: {
    light: { primary: '#0F7550', onPrimary: '#FFFFFF', accent: '#E0F3EA', background: '#F1F6F3' },
    dark: { primary: '#63D3A5', onPrimary: '#0E1512', accent: '#1B3129', background: '#0E1311', card: '#18201D', border: '#29342F' },
  },
  violet: {
    light: { primary: '#6234CC', onPrimary: '#FFFFFF', accent: '#EEE7FF', background: '#F5F3F9' },
    dark: { primary: '#B8A2FF', onPrimary: '#15111F', accent: '#2B2445', background: '#110F17', card: '#1C1A26', border: '#302C40' },
  },
  orange: {
    light: { primary: '#A34A06', onPrimary: '#FFFFFF', accent: '#FFEBDA', background: '#F9F5F1' },
    dark: { primary: '#FFAD69', onPrimary: '#1B120A', accent: '#3A2817', background: '#14100D', card: '#211B16', border: '#383028' },
  },
};

/** План обычного оформления: у синего это исходный и тёмный. */
const PLAN_OF: Record<Accent, Record<'light' | 'dark', PlanName>> = {
  blue: { light: 'source', dark: 'dark' },
  green: { light: 'green', dark: 'greenDark' },
  violet: { light: 'violet', dark: 'violetDark' },
  orange: { light: 'orange', dark: 'orangeDark' },
};

function ordinary(accent: Accent, scheme: 'light' | 'dark'): Theme {
  const base = scheme === 'dark' ? dark : light;
  const { primary, onPrimary, accent: softer, background, card, border } = TINTS[accent][scheme];
  return {
    ...base,
    primary, onPrimary, accent: softer, background,
    card: card ?? base.card,
    border: border ?? base.border,
    dark: scheme === 'dark',
    plan: PLAN_OF[accent][scheme],
    font: null,
    titleFont: null,
    backdrop: 'plain',
    gutter: 0,
    radius: { card: 14, button: 12 },
    soft: { background: softer, ink: primary },
    softEdge: null,
    outline: null,
    dashed: false,
    rule: null,
    caps: false,
    tabMark: 'none',
    frame: null,
    cardShadow: null,
    photo: null,
    shade: [],
    onBackdrop: null,
    segmentIdle: null,
  };
}

/** «Тетрадь в клетку»: бумага, чернила, почти прямые карточки с тенью. */
const notebook: Theme = {
  ...light,
  background: '#FBF8EE',
  plan: 'notebook',
  card: '#FFFDF6',
  text: '#1F3570',
  muted: '#4C5C8C',
  secondary: '#33467F',
  border: '#B7C6E6',
  primary: '#1F4FBF',
  onPrimary: '#FFFFFF',
  accent: '#E8EEFB',
  dark: false,
  font: { family: 'Neucha_400Regular', scale: 1.18 },
  titleFont: null,
  backdrop: 'grid',
  gutter: 26,
  radius: { card: 4, button: 4 },
  soft: { background: '#1F4FBF', ink: '#FFFFFF' },
  softEdge: null,
  outline: '#1F4FBF',
  dashed: false,
  rule: { color: '#1F3570', width: 2, dashed: false },
  caps: false,
  tabMark: 'underline',
  frame: null,
  cardShadow: '2px 3px 0px rgba(31, 53, 112, 0.14)',
  photo: null,
  shade: [],
  onBackdrop: null,
  segmentIdle: null,
};

/** «Меловая доска»: тёмно-зелёная доска в деревянной раме, меловые цвета и пунктир. */
const chalk: Theme = {
  ...notebook,
  background: '#1E3A2F',
  plan: 'chalk',
  card: '#24463A',
  text: '#F3F6EC',
  muted: '#BFD0C4',
  secondary: '#DCE7DD',
  kinds: {
    LECTURE: { ink: '#B4CCFF', bar: '#8FB0F5' },
    PRACTICE: { ink: '#A9ECC4', bar: '#74D3A0' },
    LAB: { ink: '#FFD59A', bar: '#F2B661' },
    EXAM: { ink: '#FFBAB2', bar: '#F28B82' },
    CREDIT: { ink: '#DCC8FF', bar: '#B99AF0' },
    OTHER: { ink: '#BFD0C4', bar: '#6E8A7C' },
  },
  border: 'rgba(243, 246, 236, 0.5)',
  primary: '#F6E27A',
  onPrimary: '#1E3A2F',
  accent: '#2E5546',
  warningBg: '#4A431F',
  warningText: '#F8E9A0',
  errorText: '#FFBAB2',
  dark: true,
  font: { family: 'Pangolin_400Regular', scale: 1 },
  backdrop: 'chalk',
  gutter: 0,
  radius: { card: 12, button: 10 },
  soft: { background: '#F6E27A', ink: '#1E3A2F' },
  outline: 'rgba(243, 246, 236, 0.6)',
  dashed: true,
  rule: { color: 'rgba(243, 246, 236, 0.45)', width: 2, dashed: true },
  tabMark: 'none',
  frame: { color: '#8A6238', width: 7 },
  cardShadow: null,
};

/** «Чертёж»: синяя миллиметровка, прямые углы, заглавные буквы. */
const blueprint: Theme = {
  ...chalk,
  background: '#13467E',
  plan: 'blueprint',
  card: '#0F355F',
  text: '#EAF3FF',
  muted: '#B3D0F0',
  secondary: '#D3E5FA',
  kinds: {
    LECTURE: { ink: '#A8CCFF', bar: '#6FA8FF' },
    PRACTICE: { ink: '#9CF0C6', bar: '#4FD99A' },
    LAB: { ink: '#FFD08A', bar: '#FFB547' },
    EXAM: { ink: '#FFBAB2', bar: '#FF7F73' },
    CREDIT: { ink: '#D9C6FF', bar: '#B294FF' },
    OTHER: { ink: '#B3D0F0', bar: '#5B84B5' },
  },
  border: '#8FC0F5',
  primary: '#FFFFFF',
  onPrimary: '#0F355F',
  accent: '#1B558F',
  font: { family: 'PTMono_400Regular', scale: 0.9 },
  backdrop: 'blueprint',
  radius: { card: 0, button: 0 },
  soft: { background: '#FFFFFF', ink: '#0F355F' },
  outline: '#8FC0F5',
  dashed: false,
  rule: { color: '#8FC0F5', width: 1, dashed: false },
  caps: true,
  tabMark: 'overline',
  frame: null,
};

/** «Фото на фоне»: снимок за всем приложением, почти непрозрачные карточки с большими скруглениями. */
const lightPhoto: Theme = {
  ...ordinary('blue', 'light'),
  card: '#FFFFFFED',
  text: '#17191E',
  muted: '#555C69',
  border: '#FFFFFF66',
  font: { family: 'Rubik_400Regular', scale: 1 },
  backdrop: 'photo',
  radius: { card: 18, button: 12 },
  soft: { background: '#E8EEFF', ink: '#2447B8' },
  shade: [
    { offset: 0, opacity: 0.34 },
    { offset: 0.45, opacity: 0.12 },
    { offset: 1, opacity: 0.45 },
  ],
  onBackdrop: { backing: null },
  segmentIdle: { background: 'rgba(15, 20, 32, 0.55)', ink: '#FFFFFF' },
};

/** Тёмный вид фототемы: тёмные полупрозрачные карточки, светлый текст, мягкий голубой, снимок приглушён. */
const darkPhoto: Theme = {
  ...ordinary('blue', 'dark'),
  card: '#1A1D24EB',
  muted: '#B4BAC6',
  border: '#FFFFFF1F',
  primary: '#8FA9FF',
  accent: '#252E4E',
  font: lightPhoto.font,
  backdrop: 'photo',
  radius: lightPhoto.radius,
  soft: { background: '#252E4E', ink: '#C3D2FF' },
  shade: [
    { offset: 0, opacity: 0.58 },
    { offset: 0.45, opacity: 0.44 },
    { offset: 1, opacity: 0.68 },
  ],
  onBackdrop: { backing: null },
  segmentIdle: { background: 'rgba(15, 20, 32, 0.72)', ink: '#FFFFFF' },
};

const PHOTO_LOOKS = { light: lightPhoto, dark: darkPhoto };

/** На своём фото верх темнее: там белые значки строки состояния, а снимок может быть белым. */
const OWN_SHADES: Record<'light' | 'dark', Theme['shade']> = {
  light: [{ offset: 0, opacity: 0.55 }, { offset: 0.16, opacity: 0.34 }, ...lightPhoto.shade.slice(1)],
  dark: [{ offset: 0, opacity: 0.66 }, { offset: 0.16, opacity: 0.52 }, ...darkPhoto.shade.slice(1)],
};

/** Готовые снимки. */
const PHOTOS = {
  fjord: require('../../../assets/photos/fjord.webp') as ImageSourcePropType,
  road: require('../../../assets/photos/road.webp') as ImageSourcePropType,
};

/** «Зефир»: розовая клетка с бантиками, кремовые круглые карточки, заголовки от руки. */
const zefir: Theme = {
  ...ordinary('blue', 'light'),
  background: '#FFF3F6',
  plan: 'zefir',
  card: '#FFFCFD',
  text: '#5A2A3C',
  muted: '#8A5668',
  secondary: '#6E3A4E',
  kinds: {
    LECTURE: { ink: '#A8325F', bar: '#E7739A' },
    PRACTICE: { ink: '#7A4FA8', bar: '#B99AE0' },
    LAB: { ink: '#8F531A', bar: '#F0B678' },
    EXAM: { ink: '#A8201A', bar: '#E5675D' },
    CREDIT: { ink: '#2F5F85', bar: '#8FB8D8' },
    OTHER: { ink: '#6E5B63', bar: '#D5C3CA' },
  },
  border: '#F5C3D3',
  primary: '#B93867',
  onPrimary: '#FFFFFF',
  accent: '#FFE3EC',
  font: { family: 'Nunito_400Regular', bold: 'Nunito_700Bold', scale: 1 },
  titleFont: { family: 'MarckScript_400Regular', scale: 1.5, colour: '#A82E5B' },
  backdrop: 'gingham',
  radius: { card: 22, button: 18 },
  soft: { background: '#FFE3EC', ink: '#A82E5B' },
  softEdge: '#E58FAE',
  tabMark: 'pill',
  cardShadow: '0px 5px 14px rgba(120, 40, 80, 0.10)',
  segmentIdle: { background: '#FFFCFD', ink: '#5A2A3C' },
};

/** «Облачко»: закатное небо с облаками и звёздочками, полупрозрачные белые карточки. */
const cloud: Theme = {
  ...zefir,
  background: '#EEE4FA',
  plan: 'cloud',
  card: '#FFFFFFE8',
  text: '#2E2A55',
  muted: '#4F4979',
  secondary: '#403A6B',
  kinds: {
    LECTURE: { ink: '#4F3BB0', bar: '#9C8BF0' },
    PRACTICE: { ink: '#A02F6C', bar: '#F29AC4' },
    LAB: { ink: '#8F4C1C', bar: '#F6B98A' },
    EXAM: { ink: '#A8201A', bar: '#F28B82' },
    CREDIT: { ink: '#1F6272', bar: '#7FC8D8' },
    OTHER: { ink: '#55507A', bar: '#C9C5E0' },
  },
  border: '#FFFFFF',
  primary: '#6148C2',
  accent: '#ECE7FF',
  titleFont: { family: 'Comfortaa_700Bold', scale: 1.15, colour: '#2E2A55' },
  backdrop: 'clouds',
  soft: { background: '#ECE7FF', ink: '#4F3BB0' },
  softEdge: '#A796E4',
  cardShadow: '0px 5px 14px rgba(80, 60, 140, 0.12)',
  segmentIdle: { background: '#FFFFFFE8', ink: '#2E2A55' },
};

/** Рисованные темы: у каждой один вид. */
/** Зимние темы устроены как милые; надписи прямо на фоне у них на плашке: под ними ёлки и кружка. */
const winter = (look: Theme): Theme => ({ ...look, onBackdrop: { backing: look.card, keepInk: true } });

/** «Снежок»: голубое утро, снежинки и ёлки в сугробах. */
const snow = winter({
  ...cloud,
  background: '#D3E9F8',
  plan: 'snow',
  card: '#FFFFFF',
  text: '#17395A',
  muted: '#3F5F7C',
  secondary: '#2A4C6B',
  kinds: {
    LECTURE: { ink: '#1F5E99', bar: '#6FB0E6' },
    PRACTICE: { ink: '#17706A', bar: '#63C4BA' },
    LAB: { ink: '#8A4F86', bar: '#D4A1D0' },
    EXAM: { ink: '#A8201A', bar: '#F28B82' },
    CREDIT: { ink: '#4F3BB0', bar: '#9C8BF0' },
    OTHER: { ink: '#4F6478', bar: '#BFD3E3' },
  },
  primary: '#1F6FA8',
  accent: '#E0F0FB',
  titleFont: { family: 'Comfortaa_700Bold', scale: 1.15, colour: '#17395A' },
  backdrop: 'snow',
  soft: { background: '#E0F0FB', ink: '#17608F' },
  softEdge: '#8DBFE0',
  cardShadow: '0px 5px 14px rgba(30, 70, 120, 0.12)',
  segmentIdle: { background: '#FFFFFF', ink: '#17395A' },
});

/** «Какао»: вязаный узор, гирлянда и кружка с зефирками, заголовки от руки. */
const cocoa = winter({
  ...zefir,
  background: '#F6E9DD',
  plan: 'cocoa',
  card: '#FFFBF7',
  text: '#4A2C1F',
  muted: '#765443',
  secondary: '#5E3D2C',
  kinds: {
    LECTURE: { ink: '#98392F', bar: '#D9776B' },
    PRACTICE: { ink: '#4E6B3C', bar: '#9DBA85' },
    LAB: { ink: '#8A5410', bar: '#E8A93D' },
    EXAM: { ink: '#A8201A', bar: '#E5675D' },
    CREDIT: { ink: '#5A4A86', bar: '#B3A3DB' },
    OTHER: { ink: '#6E5A4E', bar: '#D8C6BA' },
  },
  border: '#EBD3C1',
  primary: '#A8433A',
  accent: '#F8E1D3',
  titleFont: { family: 'MarckScript_400Regular', scale: 1.5, colour: '#98392F' },
  backdrop: 'cocoa',
  soft: { background: '#F8E1D3', ink: '#8E352D' },
  softEdge: '#D99A85',
  cardShadow: '0px 5px 14px rgba(110, 60, 40, 0.12)',
  segmentIdle: { background: '#FFFBF7', ink: '#4A2C1F' },
});

/** «Гирлянда»: тёмный зимний вечер с огоньками, месяцем и ёлками. */
const garland = winter({
  ...cloud,
  ...darkPhoto,
  background: '#1C2547',
  plan: 'garland',
  card: '#263056F0',
  text: '#F2F4FF',
  muted: '#B9C2E4',
  secondary: '#D5DBF2',
  border: '#46548A',
  primary: '#FFC857',
  onPrimary: '#2A1E05',
  accent: '#3A4673',
  warningBg: '#4A4020',
  warningText: '#FFE7A8',
  errorText: '#FFB4AB',
  font: cloud.font,
  titleFont: { family: 'Comfortaa_700Bold', scale: 1.15, colour: '#F2F4FF' },
  backdrop: 'garland',
  radius: cloud.radius,
  soft: { background: '#3A4673', ink: '#FFD98A' },
  softEdge: '#6272AE',
  tabMark: 'pill',
  cardShadow: '0px 5px 14px rgba(5, 8, 25, 0.35)',
  segmentIdle: { background: '#263056F0', ink: '#F2F4FF' },
  shade: [],
});

const SPECIAL: Record<Exclude<SpecialTheme, 'fjord' | 'road' | 'own'>, Theme> = {
  notebook,
  chalk,
  blueprint,
  zefir,
  cloud,
  snow,
  cocoa,
  garland,
};

/** Фон темы один на всё приложение: экраны, заголовки и контейнеры над ним прозрачные. */
export const sharedBackdrop = (t: Theme): boolean => t.backdrop === 'photo' || WALLPAPERS.some((kind) => kind === t.backdrop);

/**
 * Цвет без прозрачности: для того, что лежит поверх другого содержимого. Карточки некоторых тем полупрозрачны, и сквозь окно
 * проступали бы надписи под ним.
 */
export const solid = (colour: string): string => colour.slice(0, 7);

/** Тема по выбору пользователя, светлой или тёмной настройке телефона и тому, загрузились ли шрифты. */
export function buildTheme(appearance: Appearance, scheme: 'light' | 'dark', fontsReady: boolean): Theme {
  const { special, photo } = appearance;
  // один выбор вида на цвета и на фото
  const variant = appearance.mode === 'system' ? scheme : appearance.mode;
  if (special === 'own') {
    // своё фото может быть любым: шрифт телефона и тёмная подложка под текстом на снимке
    if (photo !== null) return { ...PHOTO_LOOKS[variant], photo: { uri: photo }, font: null, shade: OWN_SHADES[variant], onBackdrop: { backing: 'rgba(10, 14, 24, 0.55)' } };
  } else if (special === 'fjord' || special === 'road') {
    return { ...PHOTO_LOOKS[variant], photo: PHOTOS[special], ...(fontsReady ? null : { font: null }) };
  } else if (special !== null) {
    return fontsReady ? SPECIAL[special] : { ...SPECIAL[special], font: null, titleFont: null };
  }
  return ordinary(appearance.accent, variant);
}

/** Обычное синее оформление: то, что видно без выбора. */
export const themes = { light: ordinary(DEFAULT_APPEARANCE.accent, 'light'), dark: ordinary(DEFAULT_APPEARANCE.accent, 'dark') };

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({ appearance, fontsReady, children }: { appearance: Appearance; fontsReady: boolean; children?: ReactNode }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = useMemo(() => buildTheme(appearance, scheme, fontsReady), [appearance, scheme, fontsReady]);
  return createElement(ThemeContext.Provider, { value: theme }, children);
}

/** Текущая тема; вне ThemeProvider (в тестах отдельных экранов) обычная по настройке телефона. */
export function useTheme(): Theme {
  const given = useContext(ThemeContext);
  const scheme = useColorScheme();
  return given ?? (scheme === 'dark' ? themes.dark : themes.light);
}
