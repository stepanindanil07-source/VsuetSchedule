import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';
import { AppRoot } from '../src/app/AppRoot';
import { DEFAULT_APPEARANCE } from '../src/domain/appearance';
import { buildTheme } from '../src/features/common/theme';
import { parsePack } from '../src/domain/documents';
import { createAppStore, type AppStore, type Services } from '../src/state/store';
import { systemBack } from './support/back';
import { rawPack } from './support/documents';
import { createEnv, type Env } from './support/env';
import { ACTIVE_PLAN } from '../src/plan/activePlan';
import { deaneryRef } from '../src/plan/search';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const NOW = new Date(2026, 10, 23, 10, 0, 0);
let env: Env;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
});
afterEach(async () => {
  jest.useRealTimers();
  await env?.dispose();
});

describe('рама меловой доски', () => {
  it('есть только в «Меловой доске»', async () => {
    env = await createEnv();
    await env.service.run({ force: true });
    await env.app.setSetting('appearance', '{"special":"chalk"}');
    const services: Services = { app: env.app, datasets: env.datasets, sync: env.service, now: () => NOW };
    const store = createAppStore(services);
    await store.getState().boot();
    const [group] = await env.datasets.groups('uits', 2);
    await store.getState().chooseGroup(group.id, null);
    await render(<AppRoot store={store} services={services} />);
    await waitFor(() => expect(screen.getByTestId('theme-frame')).toBeTruthy());
    await act(async () => {
      await store.getState().setAppearance({ special: 'notebook' });
    });
    expect(screen.queryByTestId('theme-frame')).toBeNull();
  });
});

describe('нижние вкладки', () => {
  let storeNow: AppStore;
  async function open() {
    env = await createEnv();
    await env.service.run({ force: true });
    const documents = { pack: parsePack(rawPack), files: { open: async () => 'OPENED' as const, share: async () => undefined, saved: () => false, download: async () => undefined, cancel: () => undefined } };
    const services: Services = { app: env.app, datasets: env.datasets, sync: env.service, now: () => NOW, documents };
    const store = createAppStore(services);
    storeNow = store;
    await store.getState().boot();
    const [group] = await env.datasets.groups('uits', 2);
    await store.getState().chooseGroup(group.id, null);
    await render(<AppRoot store={store} services={services} />);
    await waitFor(() => expect(screen.getAllByText('День').length).toBeGreaterThanOrEqual(2)); // заголовок и вкладка
  }

  it('настройки открываются шестерёнкой в заголовке', async () => {
    await open();
    expect(screen.queryByText('Настройки')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Настройки' }));
    // заголовок самого экрана рисует система: проверяется содержимое
    await waitFor(() => expect(screen.getByText('Изменить группу')).toBeTruthy());
  });

  it('из «Документов» открываются раздел, ситуация и поиск категории', async () => {
    await open();
    await fireEvent.press(screen.getByText('Документы'));
    await waitFor(() => expect(screen.getByText('Разделы')).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: 'Деньги, ситуаций: 2' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Социальная выплата' })).toBeTruthy());
    await fireEvent.press(screen.getAllByRole('button', { name: 'Материальная помощь' }).at(-1)!);
    await fireEvent.press(await screen.findByRole('button', { name: 'Найти свою категорию' }));
    await waitFor(() => expect(screen.getByTestId('aid-search')).toBeTruthy());
  });

  // подчёркивание самого текста Android обрезал при крупном шрифте: черта под активной вкладкой это рамка обёртки
  it('в «Тетради» активная вкладка отмечена чертой под подписью', async () => {
    await open();
    await act(async () => {
      await storeNow.getState().setAppearance({ special: 'notebook' });
    });
    // подпись вкладки отличается от одноимённого заголовка ограничением роста шрифта
    const label = (tab: string) => screen.getAllByText(tab).find((node) => node.props.maxFontSizeMultiplier === 1.15)!;
    const line = (tab: string) => StyleSheet.flatten(label(tab).parent!.props.style) as { borderBottomWidth?: number; borderBottomColor?: string };
    const primary = buildTheme({ ...DEFAULT_APPEARANCE, special: 'notebook' }, 'light', false).primary;
    expect(line('Неделя')).toMatchObject({ borderBottomWidth: 2, borderBottomColor: 'transparent' });
    expect(line('Документы')).toMatchObject({ borderBottomColor: 'transparent' });
    await fireEvent.press(screen.getByText('Документы'));
    await waitFor(() => expect(line('Документы').borderBottomColor).toBe(primary));
  });

  it('в милой теме активная вкладка в «таблетке»; после обычной темы она не остаётся', async () => {
    await open();
    const label = (tab: string) => screen.getAllByText(tab).find((node) => node.props.maxFontSizeMultiplier === 1.15)!;
    const pill = (tab: string) => StyleSheet.flatten(label(tab).parent!.props.style) as { backgroundColor?: string; borderRadius?: number };
    const zefir = buildTheme({ ...DEFAULT_APPEARANCE, special: 'zefir' }, 'light', false);
    await act(async () => {
      await storeNow.getState().setAppearance({ special: 'zefir' });
    });
    expect(pill('Неделя').backgroundColor).toBe('transparent');
    await fireEvent.press(screen.getByText('Документы'));
    await waitFor(() => expect(pill('Документы').backgroundColor).toBe(zefir.accent));
    expect(pill('Документы').borderRadius).toBeGreaterThan(20);
    // «таблетка» занимает место: при крупном шрифте «Документы» помещаются, только если она узкая, а подпись помельче
    expect((pill('Документы') as { paddingHorizontal?: number }).paddingHorizontal).toBeLessThanOrEqual(5);
    expect(StyleSheet.flatten(label('Документы').props.style).fontSize).toBeLessThanOrEqual(12);
    expect(screen.getAllByTestId('backdrop-gingham')).toHaveLength(1);
    await act(async () => {
      await storeNow.getState().setAppearance({ special: null });
    });
    expect(pill('Документы').backgroundColor).toBe('transparent');
    expect(screen.queryByTestId('backdrop-gingham')).toBeNull();
  });

  it('стрелки недели в милой теме тоже с контуром, а после обычной без него', async () => {
    await open();
    await fireEvent.press(screen.getByText('Неделя'));
    const arrow = async () => StyleSheet.flatten((await screen.findByRole('button', { name: 'Предыдущая неделя' })).props.style) as { borderWidth?: number };
    await act(async () => {
      await storeNow.getState().setAppearance({ special: 'cloud' });
    });
    expect((await arrow()).borderWidth).toBeGreaterThan(0);
    await act(async () => {
      await storeNow.getState().setAppearance({ special: null });
    });
    expect((await arrow()).borderWidth).toBe(0);
  });

  it('«назад» возвращает на прежнюю вкладку, а не сразу на «День»; с «Дня» уходит из приложения', async () => {
    const back = systemBack();
    await open();
    await act(async () => {
      await storeNow.getState().setAppearance({ special: 'zefir' });
    });
    const accent = buildTheme({ ...DEFAULT_APPEARANCE, special: 'zefir' }, 'light', false).accent;
    const label = (tab: string) => screen.getAllByText(tab).find((node) => node.props.maxFontSizeMultiplier === 1.15)!;
    const current = () => ['День', 'Неделя', 'Карта', 'Документы'].filter((tab) => (StyleSheet.flatten(label(tab).parent!.props.style) as { backgroundColor?: string }).backgroundColor === accent);
    await fireEvent.press(label('Неделя'));
    await fireEvent.press(label('Карта'));
    await waitFor(() => expect(current()).toEqual(['Карта']));
    expect(await back()).toBe(true);
    await waitFor(() => expect(current()).toEqual(['Неделя']));
    expect(await back()).toBe(true);
    await waitFor(() => expect(current()).toEqual(['День']));
    expect(await back()).toBe(false);
    jest.restoreAllMocks();
  });

  it('нажатие на вкладку «Неделя» открывает своё расписание, а «назад» оставляет преподавателя на месте', async () => {
    const back = systemBack();
    await open();
    const tab = (name: string) => screen.getAllByText(name).find((node) => node.props.maxFontSizeMultiplier === 1.15)!;
    await fireEvent.press(tab('Неделя'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Расписание преподавателя' }));
    await fireEvent.press(tab('Карта'));
    await waitFor(() => expect(screen.getByText('Куда')).toBeTruthy());
    await back();
    expect(screen.getByTestId('teacher-search')).toBeTruthy();
    await fireEvent.press(tab('День'));
    await fireEvent.press(tab('Неделя'));
    await waitFor(() => expect(screen.queryByTestId('teacher-search')).toBeNull());
    expect(screen.getByRole('button', { name: 'Расписание преподавателя' })).toBeTruthy();
    // и выбранная неделя забывается тем же нажатием
    const dates = () => (screen.getByText(/ – /).props.children as string[]).join('');
    const shown = dates();
    await fireEvent.press(screen.getByRole('button', { name: 'Следующая неделя' }));
    expect(dates()).not.toBe(shown);
    await fireEvent.press(tab('Неделя'));
    await waitFor(() => expect(dates()).toBe(shown));
    jest.restoreAllMocks();
  });

  it('в теме с фото плашка вкладок тёмная в тёмном виде и белая в светлом', async () => {
    await open();
    const plate = () => (StyleSheet.flatten(screen.getByTestId('tab-plate').props.style) as { backgroundColor: string }).backgroundColor;
    await act(async () => {
      await storeNow.getState().setAppearance({ special: 'fjord', mode: 'light' });
    });
    expect(plate()).toBe('#FFFFFFF2');
    await act(async () => {
      await storeNow.getState().setAppearance({ mode: 'dark' });
    });
    expect(plate()).toBe('#1A1D24F2');
  });

  // «назад» с карты уводил на список документов: ситуацию приходилось искать заново
  (deaneryRef(ACTIVE_PLAN, 'uits') === null ? it.skip : it)('«На карте» из ситуации: «назад» возвращает в ту же ситуацию', async () => {
    const back = systemBack();
    await open();
    await fireEvent.press(screen.getByText('Документы'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Отпуск от учёбы' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Показать деканат на карте' }));
    await waitFor(() => expect(screen.getByTestId('plan-canvas')).toBeTruthy());
    expect(screen.queryByText('Что сделать')).toBeNull();
    expect(await back()).toBe(true);
    await waitFor(() => expect(screen.getByText('Что сделать')).toBeTruthy());
    jest.restoreAllMocks();
  });

  it('с «Документов» открываются положения и приказы', async () => {
    await open();
    await fireEvent.press(screen.getByText('Документы'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Положения и приказы' }));
    await waitFor(() => expect(screen.getByText('Приказ о выплатах')).toBeTruthy());
  });

  // на узком экране и при крупном шрифте было «Докумен…»
  it.each([
    [411, 1, 13],
    [320, 1, 12],
    [360, 1.3, 12],
    [320, 1.3, 10],
  ])('ширина %d, шрифт %d: кегль подписей %d', async (width, fontScale, size) => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 800, scale: 2, fontScale });
    await open();
    expect(StyleSheet.flatten(screen.getByText('Документы').props.style).fontSize).toBe(size);
    jest.restoreAllMocks();
  });

  it('подписи вкладок не растут шире своего места при крупном шрифте', async () => {
    await open();
    for (const tab of ['Неделя', 'Карта', 'Документы']) {
      const label = screen.getByText(tab);
      expect([label.props.maxFontSizeMultiplier, label.props.numberOfLines]).toEqual([1.15, 1]);
    }
  });

  it('называются «День», «Неделя», «Карта», «Документы»', async () => {
    await open();
    for (const tab of ['Неделя', 'Карта', 'Документы']) expect(screen.getByText(tab)).toBeTruthy();
    expect(screen.queryByText('Расписание')).toBeNull();
    expect(screen.getAllByText('Сегодня')).toHaveLength(1); // остался только переключатель на экране дня

    await fireEvent.press(screen.getByText('Неделя'));
    await waitFor(() => expect(screen.getByText('Расписание преподавателя')).toBeTruthy());
    expect(screen.getAllByText('Неделя').length).toBeGreaterThanOrEqual(2);
  });
});
