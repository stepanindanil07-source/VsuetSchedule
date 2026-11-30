import { ACCENTS, DEFAULT_APPEARANCE, MODES, parseAppearance, SEASONS, SPECIAL_THEMES, type Appearance } from '../src/domain/appearance';
import { cardShape } from '../src/features/common/components';
import { buildTheme, themes, type Theme } from '../src/features/common/theme';
import { wallpaperTones } from '../src/features/common/Wallpaper';
import { createAppStore, type Services } from '../src/state/store';
import { createEnv, type Env } from './support/env';

const look = (over: Partial<Appearance> = {}): Appearance => ({ ...DEFAULT_APPEARANCE, ...over });

/** Контраст двух цветов «#RRGGBB» по WCAG. */
function contrast(a: string, b: string): number {
  const luminance = (c: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Все темы, какие можно получить в настройках. */
const all: Array<[string, Theme]> = [
  ...ACCENTS.flatMap((accent) => (['light', 'dark'] as const).map((scheme): [string, Theme] => [`${accent} ${scheme}`, buildTheme(look({ accent }), scheme, true)])),
  ...SPECIAL_THEMES.map((special): [string, Theme] => [special, buildTheme(look({ special, photo: 'file:///photo.jpg' }), 'light', true)]),
  ...(['fjord', 'road', 'own'] as const).map((special): [string, Theme] => [`${special} dark`, buildTheme(look({ special, photo: 'file:///photo.jpg', mode: 'dark' }), 'light', true)]),
];

describe('сохранённый выбор оформления', () => {
  it('пусто или мусор: обычное оформление по телефону, синее', () => {
    for (const raw of [null, '', 'тема', '42', 'null', '[]', '{}']) expect(parseAppearance(raw)).toEqual(DEFAULT_APPEARANCE);
    expect(DEFAULT_APPEARANCE).toEqual({ mode: 'system', accent: 'blue', special: null, photo: null });
  });

  it('незнакомое значение (например, тема из будущей версии) заменяется обычным, остальное сохраняется', () => {
    expect(parseAppearance('{"mode":"dark","accent":"green","special":"chalk-from-future"}')).toEqual({ ...DEFAULT_APPEARANCE, mode: 'dark', accent: 'green' });
    expect(parseAppearance('{"mode":"ночь","accent":"pink","special":"notebook","photoMode":"сумерки"}')).toEqual({ ...DEFAULT_APPEARANCE, special: 'notebook' });
  });

  it('прежний отдельный «Вид с фото» переносится в общий вид там, где было выбрано фото: вид не меняется', () => {
    expect(parseAppearance('{"mode":"light","special":"road","photoMode":"dark"}')).toEqual({ ...DEFAULT_APPEARANCE, mode: 'dark', special: 'road' });
    // выбрано не фото: действовал обычный вид, он и остаётся
    expect(parseAppearance('{"mode":"light","photoMode":"dark"}')).toEqual({ ...DEFAULT_APPEARANCE, mode: 'light' });
    expect(parseAppearance('{"mode":"dark","special":"road","photoMode":"сумерки"}').mode).toBe('dark');
  });
});

describe('сборка темы', () => {
  it('«Как в телефоне» следует за телефоном, закреплённый режим нет', () => {
    expect(buildTheme(look(), 'dark', true)).toEqual(themes.dark);
    expect(buildTheme(look(), 'light', true)).toEqual(themes.light);
    expect(buildTheme(look({ mode: 'light' }), 'dark', true).dark).toBe(false);
    expect(buildTheme(look({ mode: 'dark' }), 'light', true).dark).toBe(true);
    expect(MODES).toEqual(['system', 'light', 'dark']);
  });

  it('четыре цвета различаются кнопками и в светлом, и в тёмном виде', () => {
    for (const scheme of ['light', 'dark'] as const) {
      expect(new Set(ACCENTS.map((accent) => buildTheme(look({ accent }), scheme, true).primary)).size).toBe(4);
    }
  });

  it('«Тетрадь» выглядит одинаково при любых режиме и цвете: своя бумага в клетку и рукописный шрифт', () => {
    const notebook = buildTheme(look({ special: 'notebook' }), 'light', true);
    expect(buildTheme(look({ special: 'notebook', mode: 'dark', accent: 'orange' }), 'dark', true)).toEqual(notebook);
    expect(notebook.backdrop).toBe('grid');
    expect(notebook.font?.family).toBe('Neucha_400Regular');
    expect(notebook.dark).toBe(false);
    expect(themes.light.backdrop).toBe('plain');
    expect(themes.light.font).toBeNull();
  });

  it('особых тем одиннадцать; цвет обычного оформления на них не действует', () => {
    expect([...SPECIAL_THEMES]).toEqual(['notebook', 'chalk', 'blueprint', 'zefir', 'cloud', 'snow', 'cocoa', 'garland', 'fjord', 'road', 'own']);
    expect(SEASONS).toEqual([{ title: 'Зимние', themes: ['snow', 'cocoa', 'garland'] }]);
    for (const special of SPECIAL_THEMES) {
      const photo = 'file:///photo.jpg';
      expect(buildTheme(look({ special, photo, accent: 'orange' }), 'light', true)).toEqual(buildTheme(look({ special, photo }), 'light', true));
    }
  });

  it('у рисованных тем один вид: ни переключатель, ни настройка телефона на них не действуют', () => {
    for (const special of ['notebook', 'chalk', 'blueprint', 'zefir', 'cloud', 'snow', 'cocoa', 'garland'] as const) {
      expect(buildTheme(look({ special, mode: 'dark' }), 'dark', true)).toEqual(buildTheme(look({ special }), 'light', true));
    }
  });

  it.each(['fjord', 'road', 'own'] as const)('%s: светлый и тёмный вид по общему переключателю или по телефону', (special) => {
    const of = (mode: 'system' | 'light' | 'dark', scheme: 'light' | 'dark') => buildTheme(look({ special, photo: 'file:///a.jpg', mode }), scheme, true);
    expect([of('system', 'light').dark, of('system', 'dark').dark, of('light', 'dark').dark, of('dark', 'light').dark]).toEqual([false, true, false, true]);
    const [light, dark] = [of('light', 'light'), of('dark', 'light')];
    expect(dark.photo).toEqual(light.photo);
    expect(dark.card).not.toBe(light.card);
    expect(dark.kinds).toEqual(themes.dark.kinds);
    // в тёмном виде снимок приглушён сильнее на любой высоте
    expect(Math.min(...dark.shade.map((s) => s.opacity))).toBeGreaterThan(Math.min(...light.shade.map((s) => s.opacity)));
    expect(dark.onBackdrop).toEqual(light.onBackdrop);
  });

  it('своё фото без самого фото не включается', () => {
    expect(parseAppearance('{"special":"own"}').special).toBeNull();
    expect(parseAppearance('{"special":"own","photo":42}').special).toBeNull();
    expect(parseAppearance('{"special":"own","photo":"file:///a.jpg"}')).toMatchObject({ special: 'own', photo: 'file:///a.jpg' });
    expect(buildTheme(look({ special: 'own' }), 'light', true)).toEqual(themes.light);
  });

  it('готовые фото: свой шрифт, белый текст прямо на снимке с тенью, без подложки', () => {
    for (const special of ['fjord', 'road'] as const) {
      const theme = buildTheme(look({ special }), 'light', true);
      expect(theme).toMatchObject({ backdrop: 'photo', font: { family: 'Rubik_400Regular' }, onBackdrop: { backing: null }, tabMark: 'none' });
      expect(theme.photo).not.toBeNull();
    }
    expect(buildTheme(look({ special: 'fjord' }), 'light', true).photo).not.toEqual(buildTheme(look({ special: 'road' }), 'light', true).photo);
  });

  it('своё фото: обычный шрифт телефона, и белый текст читается даже на белом снимке', () => {
    const theme = buildTheme(look({ special: 'own', photo: 'file:///a.jpg' }), 'light', true);
    expect(theme.font).toBeNull();
    expect(theme.photo).toEqual({ uri: 'file:///a.jpg' });
    // самый светлый случай: белая точка снимка под самым слабым затемнением и подложкой
    const over = (channel: number, layer: { rgb: number; alpha: number }) => channel * (1 - layer.alpha) + layer.rgb * layer.alpha;
    const parse = (rgba: string) => {
      const [r, , , alpha] = rgba.match(/[\d.]+/g)!.map(Number);
      return { rgb: r, alpha };
    };
    const weakest = Math.min(...theme.shade.map((s) => s.opacity));
    const channel = Math.round(over(over(255, { rgb: 10, alpha: weakest }), parse(theme.onBackdrop!.backing!)));
    const grey = `#${channel.toString(16).padStart(2, '0').repeat(3)}`;
    expect(contrast('#FFFFFF', grey)).toBeGreaterThanOrEqual(4.5);
    // значки строки состояния лежат на самом верху снимка без подложки: им нужен контраст не ниже 3
    const top = Math.round(over(255, { rgb: 10, alpha: theme.shade[0].opacity }));
    expect(contrast('#FFFFFF', `#${top.toString(16).padStart(2, '0').repeat(3)}`)).toBeGreaterThanOrEqual(3);
  });

  it('«Меловая доска»: тёмно-зелёная доска в деревянной раме, пунктир и свой шрифт', () => {
    const chalk = buildTheme(look({ special: 'chalk' }), 'light', true);
    expect(chalk).toMatchObject({ backdrop: 'chalk', dark: true, dashed: true, font: { family: 'Pangolin_400Regular' }, frame: { color: '#8A6238' } });
    expect(chalk.rule).toMatchObject({ dashed: true });
  });

  it('«Чертёж»: миллиметровка, прямые углы, заглавные буквы и шрифт помельче', () => {
    const blueprint = buildTheme(look({ special: 'blueprint' }), 'light', true);
    expect(blueprint).toMatchObject({ backdrop: 'blueprint', dark: true, caps: true, tabMark: 'overline', radius: { card: 0, button: 0 }, font: { family: 'PTMono_400Regular' }, frame: null });
    expect(blueprint.font!.scale).toBeLessThan(1);
  });

  it('«Зефир»: клетка с бантиками, рукописные заголовки, круглый текст с настоящим жирным и вкладка-«таблетка»', () => {
    const zefir = buildTheme(look({ special: 'zefir' }), 'dark', true);
    expect(zefir).toMatchObject({
      backdrop: 'gingham', dark: false, tabMark: 'pill',
      font: { family: 'Nunito_400Regular', bold: 'Nunito_700Bold' },
      titleFont: { family: 'MarckScript_400Regular' },
    });
  });

  it('«Облачко»: небо с облаками, заголовки Comfortaa', () => {
    const cloud = buildTheme(look({ special: 'cloud' }), 'dark', true);
    expect(cloud).toMatchObject({
      backdrop: 'clouds', dark: false, tabMark: 'pill',
      font: { family: 'Nunito_400Regular', bold: 'Nunito_700Bold' },
      titleFont: { family: 'Comfortaa_700Bold' },
    });
  });

  it('в прежних темах отдельного шрифта заголовков и «таблетки» нет', () => {
    for (const [name, theme] of all) {
      if (['zefir', 'cloud', 'snow', 'cocoa', 'garland'].includes(name)) continue;
      expect([name, theme.titleFont, theme.tabMark === 'pill']).toEqual([name, null, false]);
    }
  });

  it('милые темы без загруженных шрифтов: тот же вид, а текст и заголовки шрифтом телефона', () => {
    for (const special of ['zefir', 'cloud'] as const) {
      expect(buildTheme(look({ special }), 'light', false)).toMatchObject({ font: null, titleFont: null, tabMark: 'pill' });
    }
  });

  it.each([
    ['snow', 'Comfortaa_700Bold', false],
    ['cocoa', 'MarckScript_400Regular', false],
    ['garland', 'Comfortaa_700Bold', true],
  ] as const)('%s: зимняя тема со своим фоном, шрифтом заголовков и плашкой под надписями на фоне', (special, titleFamily, dark) => {
    const theme = buildTheme(look({ special }), 'light', true);
    expect(theme).toMatchObject({ backdrop: special, dark, tabMark: 'pill', titleFont: { family: titleFamily }, font: { family: 'Nunito_400Regular' } });
    // под надписью на фоне плашка цвета карточки, а цвет букв остаётся цветом темы
    expect(theme.onBackdrop).toEqual({ backing: theme.card, keepInk: true });
    expect(buildTheme(look({ special }), 'light', false)).toMatchObject({ font: null, titleFont: null, backdrop: special });
  });

  it('в «Снежке» карточки, вкладки и плашки непрозрачные: сквозь них проступали ёлки', () => {
    const theme = buildTheme(look({ special: 'snow' }), 'light', true);
    for (const surface of [theme.card, theme.onBackdrop!.backing!, theme.segmentIdle!.background]) expect(surface).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });

  it.each(['zefir', 'cloud', 'snow', 'cocoa', 'garland'] as const)('%s: надписи прямо на фоне читаются на любом его участке', (special) => {
    const theme = buildTheme(look({ special }), 'light', true);
    const tones = wallpaperTones(theme.backdrop);
    expect(tones.length).toBeGreaterThan(1);
    for (const tone of tones) {
      for (const ink of [theme.text, theme.muted, theme.titleFont!.colour]) expect({ ink, tone, enough: contrast(ink, tone) >= 4.5 }).toEqual({ ink, tone, enough: true });
    }
  });

  it('у каждой темы вид карточки задан полностью: после смены темы не остаются прежние пунктир и тень', () => {
    for (const [, theme] of all) {
      const shape = cardShape(theme);
      expect(shape.borderStyle).toBe(theme.dashed ? 'dashed' : 'solid');
      expect(shape.boxShadow).toBeDefined();
    }
  });

  it('шрифт не загрузился: тема та же, а шрифт обычный', () => {
    const theme = buildTheme(look({ special: 'notebook' }), 'light', false);
    expect(theme.font).toBeNull();
    expect(theme.backdrop).toBe('grid');
  });

  it('типы занятий сохраняют смысл: у всех цветовых тем одного вида полосы одни и те же', () => {
    for (const [, theme] of all) expect(Object.keys(theme.kinds).sort()).toEqual(Object.keys(themes.light.kinds).sort());
    for (const accent of ACCENTS) expect(buildTheme(look({ accent }), 'light', true).kinds).toEqual(themes.light.kinds);
  });

  it.each(all)('%s: текст на карточках и кнопках читается (контраст не ниже 4,5)', (_name, theme) => {
    const pairs: Array<[string, string, string]> = [
      ['text', theme.text, theme.card],
      ['muted', theme.muted, theme.card],
      ['secondary', theme.secondary, theme.card],
      ['primary', theme.primary, theme.card],
      ['button', theme.onPrimary, theme.primary],
      ['soft button', theme.soft.ink, theme.soft.background],
      ['primary on accent', theme.primary, theme.accent],
      ['text on accent', theme.text, theme.accent],
      ...Object.entries(theme.kinds).map(([kind, c]): [string, string, string] => [kind, c.ink, theme.card]),
    ];
    for (const [what, ink, back] of pairs) expect({ what, enough: contrast(ink, back) >= 4.5 }).toEqual({ what, enough: true });
  });
});

describe('выбор оформления в приложении', () => {
  let env: Env;
  afterEach(async () => {
    await env?.dispose();
  });

  async function store(photos?: Services['photos']) {
    const services: Services = { app: env.app, datasets: env.datasets, sync: env.service, now: () => new Date(2026, 10, 29), photos };
    const created = createAppStore(services);
    await created.getState().boot();
    return created;
  }

  it('читается при запуске, меняется по частям и сохраняется', async () => {
    env = await createEnv();
    await env.app.setSetting('appearance', '{"mode":"dark","accent":"violet","special":null}');
    const first = await store();
    expect(first.getState().appearance).toEqual({ mode: 'dark', accent: 'violet', special: null, photo: null });
    await first.getState().setAppearance({ special: 'notebook' });
    expect(first.getState().appearance).toEqual({ mode: 'dark', accent: 'violet', special: 'notebook', photo: null });
    const second = await store();
    expect(second.getState().appearance).toEqual({ mode: 'dark', accent: 'violet', special: 'notebook', photo: null });
  });

  it('файл своего фото пропал: обычное оформление, а не пустой фон', async () => {
    env = await createEnv();
    await env.app.setSetting('appearance', '{"special":"own","photo":"file:///gone.jpg"}');
    expect((await store({ pick: async () => null, exists: () => false })).getState().appearance.special).toBeNull();
    expect((await store({ pick: async () => null, exists: () => true })).getState().appearance.special).toBe('own');
  });
});
