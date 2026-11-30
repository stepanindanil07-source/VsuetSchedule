import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { PanResponder, type PanResponderCallbacks, type PanResponderGestureState } from 'react-native';
import { targetOf } from '../src/domain/notes';
import { lessonsOn } from '../src/domain/schedule';
import { StoreProvider } from '../src/features/common/StoreContext';
import { ScheduleScreen } from '../src/features/schedule/ScheduleScreen';
import { createAppStore, type AppStore, type Services } from '../src/state/store';
import { createEnv, type Env } from './support/env';

/** Какую неделю открывает вкладка «Неделя». Настоящий набор; 23.11.2026 понедельник, 29.11.2026 воскресенье. */

let env: Env | undefined;
let store: AppStore;
let services: Services;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 10, 29, 12), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
});
afterEach(async () => {
  jest.useRealTimers();
  await env?.dispose();
  env = undefined;
});

async function open() {
  env = await createEnv();
  await env.service.run({ force: true });
  services = { app: env.app, datasets: env.datasets, sync: env.service, now: () => new Date() };
  store = createAppStore(services);
  await store.getState().boot();
  const [group] = await env.datasets.groups('uits', 2);
  await store.getState().chooseGroup(group.id, null);
}
const show = () =>
  render(
    <StoreProvider store={store} services={services}>
      <ScheduleScreen />
    </StoreProvider>,
  );
const middle = () => screen.getByTestId('week-middle');

describe('листание недели пальцем', () => {
  /** Жест, который экран отдал системе: из него берутся решения «забрать» и «отпустить». */
  let gesture: PanResponderCallbacks;
  beforeEach(() => {
    const create = PanResponder.create.bind(PanResponder);
    jest.spyOn(PanResponder, 'create').mockImplementation((config) => {
      gesture = config;
      return create(config);
    });
    jest.setSystemTime(new Date(2026, 10, 23, 12));
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const move = (dx: number, dy: number) => ({ dx, dy }) as PanResponderGestureState;
  const takes = (dx: number, dy: number) => gesture.onMoveShouldSetPanResponderCapture!({} as never, move(dx, dy));
  const swipe = (dx: number, dy = 0) =>
    act(async () => {
      gesture.onPanResponderRelease!({} as never, move(dx, dy));
    });

  it('влево следующая неделя, вправо предыдущая', async () => {
    await open();
    await show();
    await swipe(-120);
    expect(screen.getByText('30 ноября – 6 декабря')).toBeTruthy();
    await swipe(120);
    await swipe(120);
    expect(screen.getByText('16 ноября – 22 ноября')).toBeTruthy();
  });

  it('прокрутка вверх-вниз и короткое движение неделю не меняют', async () => {
    await open();
    await show();
    expect(takes(10, 0)).toBe(false);
    expect(takes(30, 40)).toBe(false);
    expect(takes(-40, 8)).toBe(true);
    await swipe(-40);
    await swipe(-120, 90);
    expect(screen.getByText('23 ноября – 29 ноября')).toBeTruthy();
  });

  it('дальше первой недели расписания пальцем не уйти', async () => {
    await open();
    await show();
    for (let i = 0; i < 30; i += 1) await swipe(120);
    const first = (screen.getByText(/ – /).props.children as string[]).join('');
    await swipe(120);
    expect((screen.getByText(/ – /).props.children as string[]).join('')).toBe(first);
    expect(screen.getByRole('button', { name: 'Предыдущая неделя' }).props.accessibilityState.disabled).toBe(true);
  });
});

describe('неделя при открытии', () => {
  it('в свободное воскресенье это следующая неделя, и так подписана', async () => {
    await open();
    await show();
    expect(screen.getByText('30 ноября – 6 декабря')).toBeTruthy();
    expect(screen.getByText(/следующая неделя/)).toBeTruthy();
    // нажатие на даты не уводит в прошедшую неделю
    await fireEvent.press(middle());
    expect(screen.getByText('30 ноября – 6 декабря')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Предыдущая неделя' }));
    expect(screen.getByText('23 ноября – 29 ноября')).toBeTruthy();
    expect(screen.getByText(/текущая неделя/)).toBeTruthy();
  });

  it('дальше следующей недели даты предлагают вернуться к текущей', async () => {
    await open();
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Следующая неделя' }));
    expect(screen.getByText(/к этой неделе/)).toBeTruthy();
    await fireEvent.press(middle());
    expect(screen.getByText('23 ноября – 29 ноября')).toBeTruthy();
  });

  it('в будний день это текущая неделя', async () => {
    jest.setSystemTime(new Date(2026, 10, 23, 12));
    await open();
    await show();
    expect(screen.getByText('23 ноября – 29 ноября')).toBeTruthy();
    expect(screen.getByText(/текущая неделя/)).toBeTruthy();
  });

  it('воскресенье, на котором есть что показать, остаётся в своей неделе', async () => {
    await open();
    const [lesson] = lessonsOn(store.getState().entries, '2026-11-23', 'NUMERATOR', null).map((l) => l.entry);
    await store.getState().saveNote({ ...targetOf(lesson, '2026-11-29'), text: 'Перенесли' }, []);
    await show();
    await waitFor(() => expect(screen.getByText('23 ноября – 29 ноября')).toBeTruthy());
  });
});
