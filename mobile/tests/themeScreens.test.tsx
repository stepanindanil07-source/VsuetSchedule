import { fireEvent, render, screen, waitFor, within as inside } from '@testing-library/react-native';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Dimensions, StyleSheet } from 'react-native';
import { DEFAULT_APPEARANCE, type Appearance } from '../src/domain/appearance';
import { Backing, PhotoBackdrop } from '../src/features/common/Backing';
import { SmallButton } from '../src/features/common/components';
import { Screen } from '../src/features/common/Screen';
import { StoreProvider } from '../src/features/common/StoreContext';
import { Text, TextInput } from '../src/features/common/text';
import { buildTheme, ThemeProvider } from '../src/features/common/theme';
import { HeaderOrnament, Wallpaper } from '../src/features/common/Wallpaper';
import { AppearanceCard } from '../src/features/settings/AppearanceCard';
import { SettingsScreen } from '../src/features/settings/SettingsScreen';
import { createAppStore, type AppStore, type Services } from '../src/state/store';
import { createEnv, type Env } from './support/env';

const notebook: Appearance = { ...DEFAULT_APPEARANCE, special: 'notebook' };
const within = (appearance: Appearance, children: React.ReactNode, fontsReady = true) => (
  <ThemeProvider appearance={appearance} fontsReady={fontsReady}>
    {children}
  </ThemeProvider>
);
const styleOf = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

describe('текст и фон берутся из темы', () => {
  const sample = (
    <>
      <Text style={{ fontSize: 16, lineHeight: 20 }}>Пара</Text>
      <TextInput testID="input" style={{ fontSize: 15 }} />
    </>
  );

  it('в «Тетради» у текста и полей рукописный шрифт и кегль крупнее', async () => {
    await render(within(notebook, sample));
    expect(styleOf(screen.getByText('Пара'))).toMatchObject({ fontFamily: 'Neucha_400Regular', fontSize: 19, lineHeight: 24 });
    expect(styleOf(screen.getByTestId('input')).fontFamily).toBe('Neucha_400Regular');
  });

  it('в обычном оформлении и без загруженного шрифта ничего не добавляется', async () => {
    const plain = await render(within(DEFAULT_APPEARANCE, sample));
    expect(styleOf(plain.getByText('Пара'))).toEqual({ fontSize: 16, lineHeight: 20 });
    const failed = await render(within(notebook, sample, false));
    expect(styleOf(failed.getByText('Пара'))).toEqual({ fontSize: 16, lineHeight: 20 });
  });

  it('клетка за содержимым есть только в «Тетради», а текст отступает от поля', async () => {
    const content = (
      <Screen margin>
        <Text>Содержимое</Text>
      </Screen>
    );
    const plain = await render(within(DEFAULT_APPEARANCE, content));
    expect(plain.queryByTestId('backdrop-grid')).toBeNull();
    const paper = await render(within(notebook, content));
    expect(paper.getByTestId('backdrop-grid')).toBeTruthy();
    expect(styleOf(paper.getByTestId('screen-content')).paddingLeft).toBeGreaterThan(0);
  });

  it.each(['chalk', 'blueprint'] as const)('%s: за содержимым свой рисунок, клетки тетради нет', async (special) => {
    await render(
      within(
        { ...DEFAULT_APPEARANCE, special },
        <Screen>
          <Text>Содержимое</Text>
        </Screen>,
      ),
    );
    expect(screen.getByTestId(`backdrop-${special}`)).toBeTruthy();
    expect(screen.queryByTestId('backdrop-grid')).toBeNull();
  });

  it('в теме с фото за приложением снимок, а текст прямо на нём белый; в обычной всё как было', async () => {
    const content = (
      <>
        <PhotoBackdrop />
        <Backing>
          <Text style={{ color: '#000000', fontSize: 15 }}>Дата</Text>
        </Backing>
        <Text style={{ color: '#000000', fontSize: 15 }}>На карточке</Text>
      </>
    );
    const photo = await render(within({ ...DEFAULT_APPEARANCE, special: 'fjord' }, content));
    expect(photo.getByTestId('backdrop-photo')).toBeTruthy();
    expect(styleOf(photo.getByText('Дата')).color).toBe('#FFFFFF');
    expect(styleOf(photo.getByText('На карточке')).color).toBe('#000000');
    const plain = await render(within(DEFAULT_APPEARANCE, content));
    expect(plain.queryByTestId('backdrop-photo')).toBeNull();
    expect(styleOf(plain.getByText('Дата')).color).toBe('#000000');
  });

  it('жирный текст в милой теме пишется настоящим жирным начертанием; в «Тетради» всё как было', async () => {
    const bold = <Text style={{ fontSize: 16, fontWeight: '700' }}>Пара</Text>;
    const cute = await render(within({ ...DEFAULT_APPEARANCE, special: 'zefir' }, bold));
    expect(styleOf(cute.getByText('Пара'))).toMatchObject({ fontFamily: 'Nunito_700Bold', fontWeight: 'normal' });
    const paper = await render(within(notebook, bold));
    expect(styleOf(paper.getByText('Пара'))).toMatchObject({ fontFamily: 'Neucha_400Regular', fontWeight: '700' });
    const thin = await render(within({ ...DEFAULT_APPEARANCE, special: 'cloud' }, <Text style={{ fontWeight: '500' }}>Тонкий</Text>));
    expect(styleOf(thin.getByText('Тонкий'))).toMatchObject({ fontFamily: 'Nunito_400Regular', fontWeight: '500' });
  });

  it.each(['zefir', 'cloud'] as const)('%s: у небольших кнопок есть контур, иначе на фоне они теряются; в обычной теме контура нет', async (special) => {
    const button = <SmallButton label="Кнопка" onPress={() => undefined} />;
    const cute = await render(within({ ...DEFAULT_APPEARANCE, special }, button));
    const face = styleOf(cute.getByTestId('button-face'));
    expect(face.borderWidth).toBeGreaterThan(0);
    expect(face.borderColor).not.toBe(face.backgroundColor);
    const plain = await render(within(DEFAULT_APPEARANCE, button));
    expect(styleOf(plain.getByTestId('button-face')).borderWidth).toBe(0);
  });

  it.each([['zefir', 'gingham'], ['cloud', 'clouds'], ['snow', 'snow'], ['cocoa', 'cocoa'], ['garland', 'garland']] as const)('%s: один фон за всем приложением, экран над ним прозрачный, украшение шапки', async (special, kind) => {
    await render(
      within(
        { ...DEFAULT_APPEARANCE, special },
        <>
          <Wallpaper />
          <HeaderOrnament />
          <Screen>
            <Text>Содержимое</Text>
          </Screen>
        </>,
      ),
    );
    expect(screen.getAllByTestId(`backdrop-${kind}`)).toHaveLength(1);
    expect(screen.getByTestId(`ornament-${kind}`)).toBeTruthy();
    expect(styleOf(screen.getByTestId('screen-content').parent!).backgroundColor).toBe('transparent');
  });

  it('в остальных темах ни общего фона, ни украшения шапки нет', async () => {
    for (const appearance of [DEFAULT_APPEARANCE, notebook, { ...DEFAULT_APPEARANCE, special: 'fjord' as const }]) {
      await render(
        within(
          appearance,
          <>
            <Wallpaper />
            <HeaderOrnament />
          </>,
        ),
      );
      expect(screen.queryByTestId(/^(backdrop-(gingham|clouds|snow|cocoa|garland)|ornament-)/)).toBeNull();
    }
  });

  it('в зимней теме надпись на фоне лежит на плашке и остаётся цвета темы', async () => {
    await render(
      within(
        { ...DEFAULT_APPEARANCE, special: 'snow' },
        <Backing>
          <Text style={{ color: '#17395A' }}>Дата</Text>
        </Backing>,
      ),
    );
    expect(styleOf(screen.getByText('Дата')).color).toBe('#17395A');
    expect(styleOf(screen.getByText('Дата').parent!).backgroundColor).toBe(buildTheme({ ...DEFAULT_APPEARANCE, special: 'snow' }, 'light', true).card);
  });

  it('отступ от поля прибавляется к собственным отступам экрана, а не заменяет их', async () => {
    await render(
      within(
        notebook,
        <Screen margin style={{ paddingHorizontal: 16 }}>
          <Text>Содержимое</Text>
        </Screen>,
      ),
    );
    expect(styleOf(screen.getByTestId('screen-content'))).toMatchObject({ paddingLeft: 26 });
    expect(styleOf(screen.getByTestId('screen-content'))).not.toHaveProperty('paddingHorizontal');
    expect(styleOf(screen.getByTestId('screen-inner'))).toMatchObject({ paddingHorizontal: 16 });
  });

  it('все тексты приложения идут через общий Text: иначе в особой теме часть надписей осталась бы обычной', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
    const direct = ['features', 'app']
      .flatMap((dir) => files(join(__dirname, '../src', dir)))
      .filter((file) => !file.endsWith('common/text.tsx'))
      .filter((file) =>
        [...readFileSync(file, 'utf8').matchAll(/import\s*\{([^}]*)\}\s*from\s*'react-native'/g)].some(([, names]) =>
          names.split(',').some((name) => /^(type\s+)?(Text|TextInput)$/.test(name.trim()) && !name.trim().startsWith('type')),
        ),
      );
    expect(direct).toEqual([]);
  });
});

describe('«Оформление» в настройках', () => {
  let env: Env;
  let store: AppStore;
  let services: Services;
  afterEach(async () => {
    await env?.dispose();
  });

  const picked: Array<string | null | Error> = [];
  const photos = {
    pick: async () => {
      const next = picked.shift() ?? null;
      if (next instanceof Error) throw next;
      return next;
    },
    exists: () => true,
  };

  async function open(children: React.ReactNode = <AppearanceCard />) {
    env = await createEnv();
    await env.service.run({ force: true });
    services = { app: env.app, datasets: env.datasets, sync: env.service, now: () => new Date(2026, 10, 29), photos };
    store = createAppStore(services);
    await store.getState().boot();
    await render(<StoreProvider store={store} services={services}>{children}</StoreProvider>);
  }
  const button = (name: string) => screen.getByRole('button', { name });
  const chosen = (name: string) => button(name).props.accessibilityState?.selected === true;

  it('режимы, четыре цвета и «Тетрадь»; отмечено то, что выбрано', async () => {
    await open();
    expect(screen.getByText('Оформление')).toBeTruthy();
    for (const name of ['Как в телефоне', 'Светлое', 'Тёмное', 'Синий', 'Зелёный', 'Фиолетовый', 'Оранжевый', 'Тетрадь']) expect(button(name)).toBeTruthy();
    expect([chosen('Как в телефоне'), chosen('Синий'), chosen('Тетрадь')]).toEqual([true, true, false]);
  });

  it('нажатие сразу меняет оформление и сохраняется', async () => {
    await open();
    await fireEvent.press(button('Зелёный'));
    await fireEvent.press(button('Тёмное'));
    expect(store.getState().appearance).toEqual({ mode: 'dark', accent: 'green', special: null, photo: null });
    await waitFor(async () => expect(await env.app.getSetting('appearance')).toContain('"dark"'));
    expect([chosen('Тёмное'), chosen('Зелёный'), chosen('Синий')]).toEqual([true, true, false]);
  });

  it('у темы с одним видом переключатель бледный и не нажимается, а под ним сказано почему', async () => {
    await open();
    await fireEvent.press(button('Тёмное'));
    await fireEvent.press(button('Какао'));
    expect(screen.getByText('У «Какао» один вид')).toBeTruthy();
    for (const name of ['Как в телефоне', 'Светлое', 'Тёмное']) expect(button(name).props.accessibilityState).toMatchObject({ disabled: true, selected: false });
    await fireEvent.press(button('Светлое'));
    expect(store.getState().appearance).toEqual({ mode: 'dark', accent: 'blue', special: 'cocoa', photo: null });
    expect([chosen('Какао'), chosen('Синий')]).toEqual([true, false]);
  });

  it('нажатие на цвет возвращает обычное оформление с прежним видом', async () => {
    await open();
    await fireEvent.press(button('Тёмное'));
    await fireEvent.press(button('Тетрадь'));
    await fireEvent.press(button('Оранжевый'));
    expect(store.getState().appearance).toEqual({ mode: 'dark', accent: 'orange', special: null, photo: null });
    expect([chosen('Оранжевый'), chosen('Тёмное'), chosen('Тетрадь')]).toEqual([true, true, false]);
    expect(button('Светлое').props.accessibilityState.disabled).toBeFalsy();
    expect(screen.queryByText(/один вид/)).toBeNull();
  });

  it('переключатель один: у темы с фото он действует на фото и тему не сбрасывает', async () => {
    await open();
    await fireEvent.press(button('Фьорд'));
    expect(screen.getAllByRole('button', { name: 'Тёмное' })).toHaveLength(1);
    expect(screen.queryByText('Вид с фото')).toBeNull();
    expect(screen.queryByText(/один вид/)).toBeNull();
    await fireEvent.press(button('Тёмное'));
    expect(store.getState().appearance).toMatchObject({ special: 'fjord', mode: 'dark' });
    expect([chosen('Фьорд'), chosen('Тёмное'), chosen('Синий')]).toEqual([true, true, false]);
    await waitFor(async () => expect(await env.app.getSetting('appearance')).toContain('"mode":"dark"'));
    await fireEvent.press(button('Дорога'));
    expect(store.getState().appearance).toMatchObject({ special: 'road', mode: 'dark' });
  });

  it('подпись у темы с одним видом называет её в правильном падеже', async () => {
    await open();
    for (const [name, of] of [['Тетрадь', 'Тетради'], ['Доска', 'Доски'], ['Чертёж', 'Чертежа'], ['Зефир', 'Зефира'], ['Облачко', 'Облачка'], ['Снежок', 'Снежка'], ['Какао', 'Какао'], ['Гирлянда', 'Гирлянды']] as const) {
      await fireEvent.press(button(name));
      expect(screen.getByText(`У «${of}» один вид`)).toBeTruthy();
    }
  });

  it('цвета это прямоугольники своего цвета с названием; выбранный обведён, и вид переключателя виден на них', async () => {
    await open();
    const tile = (name: string) => StyleSheet.flatten(button(name).props.style) as { backgroundColor: string; borderColor: string; borderWidth: number };
    for (const scheme of ['light', 'dark'] as const) {
      await fireEvent.press(button(scheme === 'light' ? 'Светлое' : 'Тёмное'));
      for (const [name, accent] of [['Синий', 'blue'], ['Зелёный', 'green'], ['Фиолетовый', 'violet'], ['Оранжевый', 'orange']] as const) {
        const look = buildTheme({ ...DEFAULT_APPEARANCE, accent, mode: scheme }, scheme, false);
        expect(tile(name).backgroundColor).toBe(look.primary);
        expect(styleOf(screen.getByText(name)).color).toBe(look.onPrimary);
        // название не обрезается: если буквы телефона шире, они чуть уменьшаются
        expect(screen.getByText(name).props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true });
      }
      expect(tile('Синий').borderColor).not.toBe(tile('Синий').backgroundColor);
      expect(tile('Зелёный').borderColor).toBe(tile('Зелёный').backgroundColor);
      expect(tile('Зелёный').borderWidth).toBe(tile('Синий').borderWidth);
    }
  });

  it('«Доска» и «Чертёж» выбираются и запоминаются', async () => {
    await open();
    for (const [name, special] of [['Доска', 'chalk'], ['Чертёж', 'blueprint']] as const) {
      await fireEvent.press(button(name));
      expect(store.getState().appearance.special).toBe(special);
      expect([chosen(name), chosen('Тетрадь'), chosen('Синий')]).toEqual([true, false, false]);
    }
    await waitFor(async () => expect(await env.app.getSetting('appearance')).toContain('blueprint'));
  });

  it.each([
    ['обычный шрифт', 411, 1, '25%', '33.3'],
    ['крупный шрифт', 411, 1.5, '50%', '50%'],
    ['узкий телефон', 360, 1, '50%', '33.3'],
  ])('%s: цветов и тем в ряду столько, сколько помещается без разрыва названий', async (_name, width, fontScale, colours, themes) => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 900, scale: 2.6, fontScale });
    await open();
    const widths = (testID: string) => [...new Set(inside(screen.getByTestId(testID)).getAllByTestId('grid-cell').map((cell) => String(styleOf(cell).width)))];
    expect(widths('colours')).toEqual([colours]);
    for (const row of ['special', 'season-Зимние']) {
      expect(widths(row)).toHaveLength(1);
      expect(widths(row)[0].startsWith(themes)).toBe(true);
    }
    jest.restoreAllMocks();
  });

  // отступы самой плитки сужали снимок на ней: справа оставалась пустая полоса
  it('снимок занимает плитку целиком: отступ стоит у названия, а не у плитки', async () => {
    await open();
    const tile = StyleSheet.flatten(button('Фьорд').props.style) as { paddingHorizontal?: number; padding?: number };
    expect([tile.paddingHorizontal, tile.padding]).toEqual([undefined, undefined]);
    expect(tile).not.toHaveProperty('width');
    expect(StyleSheet.flatten(screen.getByText('Фьорд').props.style)).toMatchObject({ marginHorizontal: 4 });
  });

  it('зимние темы стоят отдельным рядом «Зимние», выбираются и запоминаются', async () => {
    await open();
    const winter = () => inside(screen.getByTestId('season-Зимние'));
    expect(winter().getByText('Зимние')).toBeTruthy();
    for (const [name, special] of [['Снежок', 'snow'], ['Какао', 'cocoa'], ['Гирлянда', 'garland']] as const) {
      await fireEvent.press(winter().getByRole('button', { name }));
      expect(store.getState().appearance.special).toBe(special);
      expect([chosen(name), chosen('Зефир'), chosen('Синий')]).toEqual([true, false, false]);
    }
    // в общем ряду особых тем зимних нет
    expect(screen.getAllByRole('button', { name: 'Какао' })).toHaveLength(1);
    await waitFor(async () => expect(await env.app.getSetting('appearance')).toContain('"garland"'));
  });

  it('«Зефир» и «Облачко» выбираются и запоминаются', async () => {
    await open();
    for (const [name, special] of [['Зефир', 'zefir'], ['Облачко', 'cloud']] as const) {
      await fireEvent.press(button(name));
      expect(store.getState().appearance.special).toBe(special);
      expect([chosen(name), chosen('Доска'), chosen('Синий')]).toEqual([true, false, false]);
    }
    await waitFor(async () => expect(await env.app.getSetting('appearance')).toContain('"cloud"'));
  });

  it('готовые фото выбираются; своё берётся из системного окна и меняется повторным нажатием', async () => {
    await open();
    await fireEvent.press(button('Фьорд'));
    expect(store.getState().appearance.special).toBe('fjord');
    await fireEvent.press(button('Дорога'));
    expect(store.getState().appearance.special).toBe('road');

    picked.push(null); // окно закрыли без выбора
    await fireEvent.press(button('Своё фото'));
    expect(store.getState().appearance.special).toBe('road');

    picked.push('file:///one.jpg', 'file:///two.jpg');
    await fireEvent.press(button('Своё фото'));
    await waitFor(() => expect(store.getState().appearance).toMatchObject({ special: 'own', photo: 'file:///one.jpg' }));
    expect(chosen('Своё фото')).toBe(true);
    await fireEvent.press(button('Своё фото'));
    await waitFor(() => expect(store.getState().appearance.photo).toBe('file:///two.jpg'));
  });

  it('фото не открылось: об этом сказано, оформление прежнее', async () => {
    await open();
    picked.push(new Error('нет доступа'));
    await fireEvent.press(button('Своё фото'));
    await waitFor(() => expect(screen.getByText('Не получилось открыть фото. Попробуйте ещё раз.')).toBeTruthy());
    expect(store.getState().appearance.special).toBeNull();
  });

  it('карточка стоит в настройках после карточки группы', async () => {
    await open(<SettingsScreen onChangeGroup={() => undefined} />);
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('Изменить группу')).toBeLessThan(tree.indexOf('Оформление'));
    expect(tree.indexOf('Оформление')).toBeLessThan(tree.indexOf('Числитель и знаменатель'));
  });
});
