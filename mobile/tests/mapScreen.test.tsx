import { NavigationContext } from '@react-navigation/native';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { Dimensions, processColor, StyleSheet } from 'react-native';
import { LessonCard } from '../src/features/common/LessonCard';
import { PlanContext } from '../src/features/common/PlanContext';
import { MapScreen } from '../src/features/map/MapScreen';
import type { DayLesson } from '../src/domain/schedule';
import { DEMO_PLAN } from '../src/plan/demoMainFloor1';
import { campus } from './support/building';
import { annexed, lettered, room, withRooms } from './support/areas';
import { systemBack } from './support/back';
import { buildTheme, themes, ThemeProvider } from '../src/features/common/theme';
import { DEFAULT_APPEARANCE, type Appearance } from '../src/domain/appearance';
import { DARK_PLAN, PLAN_COLORS, ZEFIR_PLAN } from '../src/plan/appearance';

const press = async (label: string) => fireEvent.press(screen.getByText(label));
const tap = async (testID: string) => fireEvent.press(screen.getByTestId(testID));
/** Открывает поле, набирает запрос и выбирает подсказку по тексту. */
async function choose(field: 'from' | 'to', query: string, suggestion: string) {
  await tap(`field-${field}`);
  await fireEvent.changeText(screen.getByTestId('search-input'), query);
  // подсказки идут после полей: берётся последнее совпадение
  await fireEvent.press(screen.getAllByText(suggestion).at(-1)!);
}

describe('вкладка «Карта»', () => {
  it('сначала поля «Откуда» и «Куда», этажи и план; шагов нет', async () => {
    await render(<MapScreen plan={campus} />);
    expect(screen.getByText('Откуда')).toBeTruthy();
    expect(screen.getByText('Куда')).toBeTruthy();
    for (const label of ['−1', '1', '2', '3']) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.queryByText(/Шаг 1/)).toBeNull();
  });

  it('этажи стоят столбиком на самой карте: верхний сверху, подвал снизу, текущий отмечен', async () => {
    await render(<MapScreen plan={campus} />);
    const buttons = () => within(screen.getByTestId('floor-column')).getAllByRole('button');
    expect(buttons().map((b) => b.props.accessibilityLabel)).toEqual(['Этаж 3', 'Этаж 2', 'Этаж 1', 'Этаж −1']);
    const selected = () => buttons().filter((b) => b.props.accessibilityState?.selected).map((b) => b.props.accessibilityLabel);
    expect(selected()).toEqual(['Этаж 1']);
    await fireEvent.press(screen.getByLabelText('Этаж 3'));
    expect(selected()).toEqual(['Этаж 3']);
    // столбик лежит внутри рамки карты, а не отдельной полосой над ней
    expect(within(screen.getByTestId('plan-frame')).getByTestId('floor-column')).toBeTruthy();
  });

  it('вход отмечен на своём этаже, на других его нет', async () => {
    await render(<MapScreen plan={campus} />);
    await fireEvent(screen.getByTestId('plan-canvas'), 'layout', { nativeEvent: { layout: { width: 400, height: 600 } } });
    expect(screen.getByTestId('entrance')).toBeTruthy();
    await press('3');
    expect(screen.queryByTestId('entrance')).toBeNull();
  });

  it('выбор двух мест строит маршрут по шагам с подтверждением', async () => {
    await render(<MapScreen plan={campus} />);
    await choose('to', 'деканат', 'Деканат факультета УИТС');
    await choose('from', '101', 'Аудитория 101');
    expect(screen.getByText('Аудитория 101 → Деканат факультета УИТС')).toBeTruthy();
    expect(screen.getByText('Шаг 1 из 2 · 1 этаж')).toBeTruthy();
    expect(screen.getByText('Дойдите до лестницы и поднимитесь на 2 этаж')).toBeTruthy();
    await press('Выполнено');
    expect(screen.getByText('Шаг 2 из 2 · 2 этаж')).toBeTruthy();
    expect(screen.getByText('Дойдите до аудитории 217а (Деканат факультета УИТС)')).toBeTruthy();
    await press('‹ Предыдущий шаг');
    expect(screen.getByText('Шаг 1 из 2 · 1 этаж')).toBeTruthy();
    await press('Выполнено');
    // на последнем шаге кружки стоят на обоих концах линии, поэтому приписки про «кружок у двери» нет
    expect(screen.queryByText(/Дверь на плане/)).toBeNull();
    await press('Я на месте');
    expect(screen.queryByText(/Шаг \d из/)).toBeNull();
    expect(screen.getByText('Откуда')).toBeTruthy();
    expect(screen.queryByText('Деканат факультета УИТС')).toBeNull();
  });

  it('отмена маршрута убирает шаги, выбранные места остаются в полях', async () => {
    await render(<MapScreen plan={campus} />);
    await choose('to', 'деканат', 'Деканат факультета УИТС');
    await choose('from', '101', 'Аудитория 101');
    await press('Выполнено');
    for (const name of ['‹ Предыдущий шаг', 'Отменить маршрут']) {
      const face = within(screen.getByRole('button', { name })).getByTestId('button-face');
      expect(StyleSheet.flatten(face.props.style).backgroundColor).toBe(themes.light.accent);
    }
    await press('‹ Предыдущий шаг');
    await press('Отменить маршрут');
    expect(screen.queryByText(/Шаг \d из/)).toBeNull();
    expect(screen.getByText('Деканат факультета УИТС')).toBeTruthy();
    expect(screen.getByText('Аудитория 101')).toBeTruthy();
    await press('Построить маршрут');
    expect(screen.getByText('Шаг 1 из 2 · 1 этаж')).toBeTruthy();
  });

  it('начало и цель в одном месте: «Вы уже здесь»', async () => {
    await render(<MapScreen plan={campus} />);
    await choose('to', '101', 'Аудитория 101');
    await choose('from', '101', 'Аудитория 101');
    expect(screen.getByText(/Вы уже здесь/)).toBeTruthy();
    expect(screen.queryByText(/Шаг \d из/)).toBeNull();
  });

  it('нет прохода: объясняет, а не показывает пустой маршрут', async () => {
    await render(<MapScreen plan={campus} />);
    await choose('to', '7', '−1 этаж');
    await choose('from', '101', 'Аудитория 101');
    expect(screen.getByText(/прохода нет/)).toBeTruthy();
    expect(screen.queryByText(/Шаг \d из/)).toBeNull();
  });
});

describe('цвета плана по теме', () => {
  const painted = async (appearance: Appearance, request?: { roomRef: string; nonce: number }) => {
    const view = await render(
      <ThemeProvider appearance={appearance} fontsReady>
        <MapScreen plan={campus} request={request} />
      </ThemeProvider>,
    );
    await fireEvent(view.getByTestId('plan-canvas'), 'layout', { nativeEvent: { layout: { width: 400, height: 600 } } });
    return view;
  };
  /** Заливка так, как её получает нативный рисунок. */
  const native = (colour: string) => ({ type: 0, payload: processColor(colour) });
  const fillOf = (ref: string) => screen.getByTestId(`room-shape-${ref}`, { includeHiddenElements: true }).props.fill;

  it.each([
    ['обычная светлая', DEFAULT_APPEARANCE, PLAN_COLORS],
    ['тёмная', { ...DEFAULT_APPEARANCE, mode: 'dark' as const }, DARK_PLAN],
    ['«Зефир»', { ...DEFAULT_APPEARANCE, special: 'zefir' as const }, ZEFIR_PLAN],
  ])('%s: рамка, помещения и подсвеченная аудитория в цветах набора', async (_name, appearance, colours) => {
    await painted(appearance, { roomRef: '101', nonce: 1 });
    expect(StyleSheet.flatten(screen.getByTestId('plan-frame').props.style).backgroundColor).toBe(colours.background);
    expect(fillOf('101')).toEqual(native(colours.target));
    expect(fillOf('102')).toEqual(native(colours.classroom));
  });
});

describe('кнопки масштаба на плане', () => {
  // заливка кнопок почти того же цвета, что фон плана: без контура они выглядели просто надписями
  it.each(['zefir', 'cloud', 'snow', 'cocoa', 'garland'] as const)('%s: с контуром; в обычной теме без него', async (special) => {
    const border = () => (StyleSheet.flatten(screen.getByRole('button', { name: '+' }).props.style) as { borderWidth: number }).borderWidth;
    const ui = (appearance: Appearance) => (
      <ThemeProvider appearance={appearance} fontsReady>
        <MapScreen plan={campus} />
      </ThemeProvider>
    );
    const view = await render(ui({ ...DEFAULT_APPEARANCE, special }));
    expect(border()).toBeGreaterThan(0);
    await view.rerender(ui(DEFAULT_APPEARANCE));
    expect(border()).toBe(0);
  });
});

describe('столбик этажей', () => {
  // он лежит поверх плана: сквозь полупрозрачный проступали номера аудиторий
  it.each([
    ['«Фьорд» светлый', { ...DEFAULT_APPEARANCE, special: 'fjord' as const, mode: 'light' as const }],
    ['«Фьорд» тёмный', { ...DEFAULT_APPEARANCE, special: 'fjord' as const, mode: 'dark' as const }],
    ['«Облачко»', { ...DEFAULT_APPEARANCE, special: 'cloud' as const }],
    ['обычная', DEFAULT_APPEARANCE],
  ])('%s: непрозрачный, цвета карточки темы', async (_name, appearance) => {
    await render(
      <ThemeProvider appearance={appearance} fontsReady>
        <MapScreen plan={campus} />
      </ThemeProvider>,
    );
    const { backgroundColor } = StyleSheet.flatten(screen.getByTestId('floor-column').props.style) as { backgroundColor: string };
    expect(backgroundColor).toBe(buildTheme(appearance, 'light', true).card.slice(0, 7));
    expect(backgroundColor).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });
});

describe('низкий экран', () => {
  const phone = (width: number, height: number, fontScale = 1) => jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height, scale: 2, fontScale });
  afterEach(() => jest.restoreAllMocks());
  const floorHeights = () => screen.getAllByRole('button', { name: /^Этаж / }).map((b) => StyleSheet.flatten(b.props.style).height as number);
  const canvas = (height: number) => fireEvent(screen.getByTestId('plan-canvas'), 'layout', { nativeEvent: { layout: { width: 340, height } } });

  // на 360x640 верхний и нижний этажи столбика обрезались
  it('этажи столбиком сжимаются, чтобы помещаться все, но не меньше пальца', async () => {
    await render(<MapScreen plan={campus} />);
    await canvas(600);
    expect(new Set(floorHeights())).toEqual(new Set([40]));
    await canvas(140);
    const [each] = floorHeights();
    expect(each).toBeLessThan(40);
    expect(each * floorHeights().length).toBeLessThanOrEqual(140 - 16);
    await canvas(60);
    expect(floorHeights()[0]).toBe(28);
  });

  it.each([
    ['низкий экран', 360, 640, 1, true],
    ['обычный экран, крупный шрифт', 411, 914, 1.5, true],
    ['обычный экран', 411, 914, 1, false],
  ])('%s: кнопки шага в одну строку: %s', async (_name, width, height, font, compact) => {
    phone(width, height, font);
    await render(<MapScreen plan={campus} />);
    await choose('to', 'деканат', 'Деканат факультета УИТС');
    await choose('from', '101', 'Аудитория 101');
    expect(screen.queryByTestId('step-row') !== null).toBe(compact);
    await press('Выполнено');
    for (const name of ['‹ Предыдущий шаг', 'Отменить маршрут', 'Я на месте']) expect(screen.getByRole('button', { name })).toBeTruthy();
    // на низком экране надписи короче, а названия кнопок для чтения с экрана прежние
    await fireEvent.press(screen.getByRole('button', { name: '‹ Предыдущий шаг' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Отменить маршрут' }));
    expect(screen.queryByText(/Шаг \d из/)).toBeNull();
  });
});

describe('откуда идти', () => {
  const twoDoors: typeof campus = { ...campus, buildings: [{ ...campus.buildings[0], floors: campus.buildings[0].floors.map((f) => (f.level === 2 ? { ...f, entrances: [[350, 0] as const] } : f)) }] };

  it('входы предлагаются по отдельности: ни «Любого входа», ни «Ближайшего выхода»', async () => {
    await render(<MapScreen plan={twoDoors} />);
    for (const field of ['field-to', 'field-from']) {
      await tap(field);
      expect(screen.getByText('Вход, 1 этаж')).toBeTruthy();
      expect(screen.getByText('Вход, 2 этаж')).toBeTruthy();
      expect(screen.queryByText(/Любой вход|Ближайший выход/)).toBeNull();
    }
  });
});

describe('свой деканат в быстром списке', () => {
  const faculties: typeof campus = { ...campus, buildings: [{ ...campus.buildings[0], deaneries: { uits: 'Деканат факультета УИТС' } }] };

  it('виден студенту своего факультета, как только открыт поиск', async () => {
    await render(<MapScreen plan={faculties} unitId="uits" />);
    await tap('field-to');
    expect(screen.getByText('ваш деканат · 217а · 2 этаж')).toBeTruthy();
  });

  it('другому факультету чужой деканат не предлагается', async () => {
    await render(<MapScreen plan={faculties} unitId="tf" />);
    await tap('field-to');
    expect(screen.queryByText(/ваш деканат/)).toBeNull();
    expect(screen.getByText('Библиотека')).toBeTruthy();
  });
});

describe('системная «назад» на карте', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('закрывает поиск, а без открытого уходит системе', async () => {
    const back = systemBack();
    await render(<MapScreen plan={campus} />);
    await tap('field-to');
    expect(await back()).toBe(true);
    expect(screen.queryByTestId('search-input')).toBeNull();
    expect(await back()).toBe(false);
  });

  it('в маршруте идёт на шаг назад, с первого шага отменяет маршрут, выбранные места остаются', async () => {
    const back = systemBack();
    await render(<MapScreen plan={campus} />);
    await choose('to', 'деканат', 'Деканат факультета УИТС');
    await choose('from', '101', 'Аудитория 101');
    await press('Выполнено');
    expect(await back()).toBe(true);
    expect(screen.getByText('Шаг 1 из 2 · 1 этаж')).toBeTruthy();
    expect(await back()).toBe(true);
    expect(screen.queryByText(/Шаг \d из/)).toBeNull();
    expect(screen.getByText('Деканат факультета УИТС')).toBeTruthy();
    expect(screen.getByText('Построить маршрут')).toBeTruthy();
    expect(await back()).toBe(false);
  });

  it('из поиска «Откуда» после «Вести сюда» возвращает к вариантам', async () => {
    const back = systemBack();
    await render(<MapScreen plan={annexed} request={{ roomRef: '7', subject: 'История России', nonce: 1 }} />);
    await press('Вести сюда');
    expect(await back()).toBe(true);
    expect(screen.getByText('Аудитория 7: выберите из списка')).toBeTruthy();
  });

  it('на другой вкладке не вмешивается', async () => {
    const back = systemBack();
    const hidden = { isFocused: () => false } as unknown as React.ContextType<typeof NavigationContext>;
    await render(
      <NavigationContext.Provider value={hidden}>
        <MapScreen plan={campus} />
      </NavigationContext.Provider>,
    );
    await tap('field-to');
    expect(await back()).toBe(false);
    expect(screen.getByTestId('search-input')).toBeTruthy();
  });
});

describe('«Показать на карте» из расписания', () => {
  it('показывает аудиторию и предлагает построить маршрут, спрашивая, откуда', async () => {
    await render(<MapScreen plan={campus} request={{ roomRef: '301', nonce: 1 }} />);
    expect(screen.getByText('Аудитория 301')).toBeTruthy();
    expect(screen.getByText('Главный корпус, 3 этаж')).toBeTruthy();
    expect(screen.queryByText('Откуда')).toBeNull();
    await press('Построить маршрут');
    expect(screen.getByTestId('search-input')).toBeTruthy();
    await press('Вход, 1 этаж');
    expect(screen.getByText('Шаг 1 из 2 · 1 этаж')).toBeTruthy();
    expect(screen.getByText('Вход, 1 этаж → Аудитория 301')).toBeTruthy();
  });

  it('новый запрос из расписания сбрасывает идущий маршрут', async () => {
    const view = await render(<MapScreen plan={campus} request={{ roomRef: '301', nonce: 1 }} />);
    await press('Построить маршрут');
    await press('Вход, 1 этаж');
    await view.rerender(<MapScreen plan={campus} request={{ roomRef: '101', nonce: 2 }} />);
    expect(screen.queryByText(/Шаг \d из/)).toBeNull();
    expect(screen.getByText('Аудитория 101')).toBeTruthy();
    expect(screen.getByText('Главный корпус, 1 этаж')).toBeTruthy();
  });

  it('соседние двойники: подсвечены оба, об этом сказано, выбирать не надо', async () => {
    const two = await render(<MapScreen plan={DEMO_PLAN} request={{ roomRef: '125', nonce: 1 }} />);
    expect(two.getByText(/2 помещения с таким номером/)).toBeTruthy();
    // подписи о происхождении плана под картой нет
    expect(two.queryByText(/Демо: схематичный первый этаж/)).toBeNull();
    expect(two.queryByText(/выберите из списка/)).toBeNull();
    expect(two.getByText('Построить маршрут')).toBeTruthy();
  });

  it('аудитория не найдена: понятное сообщение и обычные поля', async () => {
    await render(<MapScreen plan={campus} request={{ roomRef: '999', nonce: 1 }} />);
    expect(screen.getByText(/«999» пока не размечена на плане/)).toBeTruthy();
    expect(screen.getByText('Откуда')).toBeTruthy();
  });
});

describe('номер аудитории есть в разных местах', () => {
  const option = (i: number) => screen.getByTestId(`room-option-${i}`);
  const checked = () => screen.getAllByTestId(/^room-option-/).map((o) => o.props.accessibilityState.checked);
  const floorShown = () =>
    within(screen.getByTestId('floor-column')).getAllByRole('button').filter((b) => b.props.accessibilityState?.selected).map((b) => b.props.accessibilityLabel);
  const open = (subject?: string, nonce = 1) => <MapScreen plan={annexed} request={{ roomRef: '7', subject, nonce }} />;

  it('без догадки ничего не выбрано и маршрут не предлагается', async () => {
    await render(open('Математика'));
    expect(screen.getByText('Аудитория 7: выберите из списка')).toBeTruthy();
    expect(within(option(0)).getByText('Дальний корпус, 3 этаж')).toBeTruthy();
    expect(within(option(1)).getByText('У столовой, −1 этаж')).toBeTruthy();
    expect(checked()).toEqual([false, false]);
    expect(screen.queryByText('Вести сюда')).toBeNull();
    expect(screen.queryByText('Построить маршрут')).toBeNull();
    expect(screen.queryByText(/ближайш/)).toBeNull();
    expect(screen.queryByText(/по предмету/)).toBeNull();
    expect(screen.queryByText('Откуда')).toBeNull();
  });

  it('сказано, что номер не один, а выбор отмечается кружком, не квадратом-галочкой', async () => {
    await render(open());
    expect(screen.getByText('Номер есть в нескольких местах')).toBeTruthy();
    const marks = screen.getAllByTestId('room-mark').map((mark) => StyleSheet.flatten(mark.props.style) as { width: number; borderRadius: number });
    expect(marks).toHaveLength(2);
    for (const mark of marks) expect(mark.borderRadius).toBe(mark.width / 2);
  });

  // после переключения Android рисовал внутри кружка квадрат: перекрашенная точка теряла скругление
  it('точка есть только у выбранного и каждый раз появляется заново, круглой', async () => {
    await render(open());
    const dots = () => screen.queryAllByTestId('room-dot').map((dot) => (StyleSheet.flatten(dot.props.style) as { borderRadius: number; width: number }));
    await fireEvent.press(screen.getByTestId('room-option-1'));
    expect(dots()).toHaveLength(1);
    expect(dots()[0].borderRadius).toBe(dots()[0].width / 2);
    await fireEvent.press(screen.getByTestId('room-option-0'));
    expect(dots()).toHaveLength(1);
  });

  it('выбор варианта показывает его этаж, и только у него появляется «Вести сюда»', async () => {
    await render(open());
    await fireEvent.press(option(1));
    expect(floorShown()).toEqual(['Этаж −1']);
    expect(checked()).toEqual([false, true]);
    expect(screen.getAllByText('Вести сюда')).toHaveLength(1);
    await fireEvent.press(option(0));
    expect(floorShown()).toEqual(['Этаж 3']);
    expect(checked()).toEqual([true, false]);
  });

  it('вероятный по предмету уже выбран, подписан и показан', async () => {
    await render(open('Иностранный язык'));
    expect(within(option(0)).getByText('У столовой, −1 этаж')).toBeTruthy();
    expect(within(option(0)).getByText('по предмету «Иностранный язык»')).toBeTruthy();
    expect(checked()).toEqual([true, false]);
    expect(floorShown()).toEqual(['Этаж −1']);
    expect(screen.getByText('Вести сюда')).toBeTruthy();
  });

  it('«Вести сюда» спрашивает «Откуда» и строит маршрут в выбранную аудиторию', async () => {
    await render(open('История России'));
    await press('Вести сюда');
    expect(screen.getByTestId('search-input')).toBeTruthy();
    expect(screen.queryByText(/выберите из списка/)).toBeNull();
    await press('Вход, 1 этаж');
    expect(screen.getByText('Вход, 1 этаж → Аудитория 7')).toBeTruthy();
    expect(screen.getByText('Шаг 1 из 2 · 1 этаж')).toBeTruthy();
    await press('Выполнено');
    expect(screen.getByText('Шаг 2 из 2 · 3 этаж')).toBeTruthy();
  });

  it('маршрут назван номером аудитории, даже если у помещения есть название', async () => {
    const titled = withRooms(campus, 3, [{ ...room('55', 110, 100), title: 'Отдел кадров' }, { ...room('55', 390, 100), title: 'Склад' }]);
    await render(<MapScreen plan={titled} request={{ roomRef: '55', nonce: 1 }} />);
    await fireEvent.press(option(0));
    await press('Вести сюда');
    await press('Вход, 1 этаж');
    expect(screen.getByText('Вход, 1 этаж → Аудитория 55')).toBeTruthy();
  });

  it('другой вариант после «Вести сюда»: прежняя цель не остаётся', async () => {
    await render(open('История России'));
    await press('Вести сюда');
    await fireEvent.press(screen.getByLabelText('Закрыть поиск'));
    expect(screen.queryByText('Построить маршрут')).toBeNull();
    await fireEvent.press(option(1));
    await press('Вести сюда');
    await press('Вход, 1 этаж');
    // на −1 этаж выдуманного корпуса прохода нет: значит, вели именно туда
    expect(screen.getByText(/прохода нет/)).toBeTruthy();
    expect(screen.queryByText(/Шаг \d из/)).toBeNull();
  });

  it('другое «Куда», выбранное вручную, убирает варианты', async () => {
    await render(open('История России'));
    await press('Вести сюда');
    await choose('to', '101', 'Аудитория 101');
    expect(screen.queryByText(/выберите из списка/)).toBeNull();
    await choose('from', 'вход', 'Вход, 1 этаж');
    expect(screen.getByText('Вход, 1 этаж → Аудитория 101')).toBeTruthy();
  });

  it('отменённый маршрут не возвращает варианты, выбранные места остаются', async () => {
    await render(open('История России'));
    await press('Вести сюда');
    await press('Вход, 1 этаж');
    await press('Отменить маршрут');
    expect(screen.queryByText(/выберите из списка/)).toBeNull();
    expect(screen.getByText('Построить маршрут')).toBeTruthy();
  });

  it('новый запрос из расписания выбирает заново', async () => {
    const view = await render(open('История России'));
    await fireEvent.press(option(1));
    await view.rerender(open('Математика', 2));
    expect(checked()).toEqual([false, false]);
    expect(screen.queryByText('Вести сюда')).toBeNull();
    await view.rerender(open('Иностранный язык', 3));
    expect(checked()).toEqual([true, false]);
  });

  it('в поиске у такой аудитории названо место', async () => {
    await render(<MapScreen plan={annexed} />);
    await tap('field-to');
    await fireEvent.changeText(screen.getByTestId('search-input'), '7');
    expect(screen.getByText('3 этаж · Дальний корпус')).toBeTruthy();
    expect(screen.getByText('−1 этаж · У столовой')).toBeTruthy();
  });
});

describe('кнопка «Показать на карте» в карточке занятия', () => {
  const lesson = (classroom: string | null, groupId = 'uits/У-251'): DayLesson => ({
    weekUncertain: false,
    entry: {
      id: 'x', groupId, subject: 'Теоретическая механика', lessonType: 'LECTURE', rawLessonType: 'л.', teacher: 'Давыдов О.Ю.', classroom,
      dayOfWeek: 2, specificDate: null, startTime: '11:50', endTime: '13:25', weekType: 'EVERY_WEEK', subgroupNumber: null, sourceId: 'uits', originalText: null,
    },
  });
  const opened: string[] = [];
  const subjects: Array<string | undefined> = [];
  const wrap = (classroom: string | null, groupId?: string) => (
    <PlanContext.Provider value={{ openPlan: (r, subject) => void (opened.push(r), subjects.push(subject)) }}>
      <LessonCard lesson={lesson(classroom, groupId)} showSubgroup={false} />
    </PlanContext.Provider>
  );

  it('есть для аудитории, найденной на плане, и открывает карту по этому номеру', async () => {
    await render(wrap('129'));
    await press('На карте');
    expect(opened).toEqual(['129']);
    expect(subjects).toEqual(['Теоретическая механика']);
  });

  it('это небольшая кнопка с заливкой, а зона нажатия не меньше 44 точек', async () => {
    await render(wrap('129'));
    const button = screen.getByTestId('show-on-map');
    const face = StyleSheet.flatten(within(button).getByTestId('button-face').props.style);
    expect(face.backgroundColor).toBe(themes.light.accent);
    expect(face.minHeight).toBeLessThanOrEqual(36);
    expect(StyleSheet.flatten(button.props.style).minHeight).toBeGreaterThanOrEqual(44);
    expect(screen.getByLabelText('Показать на карте')).toBeTruthy();
  });

  it('у СПО есть только для аудитории с пометкой «ВГУИТ» и открывает её номер', async () => {
    await render(wrap('129', 'fspo/ОИС-2652'));
    expect(screen.queryByText('На карте')).toBeNull();
    await render(wrap('129 ВГУИТ', 'fspo/ОИС-2652'));
    await press('На карте');
    expect(opened.at(-1)).toBe('129');
  });

  it('нет для аудитории не с плана, для пустой и без провайдера', async () => {
    await render(wrap('999'));
    expect(screen.queryByText('На карте')).toBeNull();
    await render(wrap(null));
    expect(screen.queryByText('На карте')).toBeNull();
    await render(<LessonCard lesson={lesson('129')} showSubgroup={false} />);
    expect(screen.queryByText('На карте')).toBeNull();
  });
});

describe('номер с припиской части из расписания', () => {
  it('ведёт сразу к аудитории этой части, без выбора, и объясняет номер', async () => {
    await render(<MapScreen plan={lettered} request={{ roomRef: '7и', subject: 'Иностранный язык', nonce: 1 }} />);
    expect(screen.getByText('В расписании «7и»: это аудитория 7, часть «У столовой».')).toBeTruthy();
    expect(screen.queryByText('Номер есть в нескольких местах')).toBeNull();
    expect(screen.queryByText(/пока не размечена/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Построить маршрут' })).toBeTruthy();
  });

  it('у обычного номера такой подписи нет', async () => {
    await render(<MapScreen plan={lettered} request={{ roomRef: '101', nonce: 1 }} />);
    expect(screen.queryByText(/В расписании/)).toBeNull();
  });
});

describe('маршрут, а показан другой этаж', () => {
  // было «на этаже «2 этаж»»
  it('этаж линии назван без повтора слова', async () => {
    await render(<MapScreen plan={campus} />);
    await choose('to', 'деканат', 'Деканат факультета УИТС');
    await choose('from', '101', 'Аудитория 101');
    await fireEvent.press(screen.getByRole('button', { name: 'Этаж 3' }));
    expect(screen.getByText('Сейчас показан другой этаж: линия этого шага на 1 этаже.')).toBeTruthy();
  });
});

describe('кнопки масштаба в светлых темах', () => {
  const border = () => (StyleSheet.flatten(screen.getByRole('button', { name: '+' }).props.style) as { borderWidth: number }).borderWidth;
  it.each([
    ['зелёная светлая', { ...DEFAULT_APPEARANCE, accent: 'green' as const, mode: 'light' as const }, true],
    ['оранжевая светлая', { ...DEFAULT_APPEARANCE, accent: 'orange' as const, mode: 'light' as const }, true],
    ['«Фьорд» светлый', { ...DEFAULT_APPEARANCE, special: 'fjord' as const, mode: 'light' as const }, true],
    ['синяя светлая', { ...DEFAULT_APPEARANCE, mode: 'light' as const }, false],
    ['зелёная тёмная', { ...DEFAULT_APPEARANCE, accent: 'green' as const, mode: 'dark' as const }, false],
  ])('%s: контур: %s', async (_name, appearance, outlined) => {
    await render(
      <ThemeProvider appearance={appearance} fontsReady>
        <MapScreen plan={campus} />
      </ThemeProvider>,
    );
    expect(border() > 0).toBe(outlined);
  });
});

describe('подсказка в поле поиска', () => {
  // «номер, название или вход» обрезалась при крупном шрифте
  it('короткая', async () => {
    await render(<MapScreen plan={campus} />);
    await fireEvent.press(screen.getByTestId('field-to'));
    expect(screen.getByPlaceholderText('номер или название')).toBeTruthy();
  });
});

describe('поиск аудитории, которой нет на плане', () => {
  it.each(['6-31', '999'])('%s: сказано, что расположение пока неизвестно', async (query) => {
    await render(<MapScreen plan={campus} />);
    await fireEvent.press(screen.getByTestId('field-to'));
    await fireEvent.changeText(screen.getByPlaceholderText('номер или название'), query);
    expect(screen.getByText('Такой аудитории на карте нет: её расположение пока неизвестно.')).toBeTruthy();
  });

  it('слово без номера: прежняя подсказка', async () => {
    await render(<MapScreen plan={campus} />);
    await fireEvent.press(screen.getByTestId('field-to'));
    await fireEvent.changeText(screen.getByPlaceholderText('номер или название'), 'абракадабра');
    expect(screen.getByText('Ничего не нашлось. Попробуйте номер аудитории или часть названия.')).toBeTruthy();
  });
});
