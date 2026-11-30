import { render, screen } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';
import { DEFAULT_APPEARANCE, type Appearance } from '../src/domain/appearance';
import { LessonCard } from '../src/features/common/LessonCard';
import { PlanContext } from '../src/features/common/PlanContext';
import { StoreProvider } from '../src/features/common/StoreContext';
import { ThemeProvider } from '../src/features/common/theme';
import { PlaceField } from '../src/features/map/PlaceField';
import { ScheduleScreen } from '../src/features/schedule/ScheduleScreen';
import { createAppStore, type Services } from '../src/state/store';
import type { EntryRow } from '../src/storage/datasetRepo';
import { createEnv, type Env } from './support/env';

/** Крупный шрифт телефона: слова и время не должны ломаться посередине из-за жёсткой ширины. */

const styleOf = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const phoneFont = (fontScale: number) => jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 411, height: 914, scale: 2.6, fontScale });

const entry: EntryRow = {
  id: 'uits/У-251#1', groupId: 'uits/У-251', subject: 'Философия', lessonType: 'PRACTICE', rawLessonType: 'пр.', teacher: 'Петрова А.А.', classroom: '214',
  dayOfWeek: 1, specificDate: null, startTime: '11:50', endTime: '13:25', weekType: 'EVERY_WEEK', subgroupNumber: null, sourceId: 'uits', originalText: null,
};

afterEach(() => {
  jest.restoreAllMocks();
});

describe('крупный шрифт телефона', () => {
  const card = (appearance: Appearance) => (
    <ThemeProvider appearance={appearance} fontsReady>
      <LessonCard lesson={{ entry, weekUncertain: false }} showSubgroup={false} />
    </ThemeProvider>
  );

  it.each([
    ['обычная тема', DEFAULT_APPEARANCE, 1.5, 1],
    ['«Тетрадь» с крупными буквами', { ...DEFAULT_APPEARANCE, special: 'notebook' } as Appearance, 1.3, 1.18],
  ])('%s: колонка времени растёт вместе со шрифтом, время в одну строку', async (_name, appearance, phone, themeScale) => {
    phoneFont(phone);
    await render(card(appearance));
    const column = styleOf(screen.getByTestId('time-column'));
    expect(column.width).toBeUndefined();
    // ровно под время: лишняя ширина отнимала бы место у названия предмета и ломала длинные слова
    expect(column.minWidth).toBeGreaterThanOrEqual(44 * phone * themeScale);
    expect(column.minWidth).toBeLessThan(48 * phone * themeScale);
    for (const time of ['11:50', '13:25']) expect(screen.getByText(time).props.numberOfLines).toBe(1);
  });

  const withMap = (
    <PlanContext.Provider value={{ openPlan: () => undefined }}>
      <LessonCard lesson={{ entry: { ...entry, classroom: '129' }, weekUncertain: false }} showSubgroup={false} />
    </PlanContext.Provider>
  );

  it('обычный шрифт: колонка времени прежней ширины, кнопка карты в строке с аудиторией', async () => {
    phoneFont(1);
    await render(withMap);
    expect(styleOf(screen.getByTestId('time-column')).minWidth).toBe(52);
    expect(styleOf(screen.getByTestId('place-row')).flexDirection).toBe('row');
  });

  it('крупный шрифт: кнопка карты уходит под аудиторию, и фамилии хватает всей ширины', async () => {
    phoneFont(1.5);
    await render(withMap);
    expect(styleOf(screen.getByTestId('place-row')).flexDirection).toBe('column');
    // в столбце растяжение по высоте не нужно: текст занимает свои строки
    expect(styleOf(screen.getByText('129 · Петрова А.А.')).flex).toBeUndefined();
  });

  it('подпись «Откуда» не зажата в жёсткую ширину', async () => {
    phoneFont(1.5);
    await render(<PlaceField testID="field" label="Откуда" value={null} editing={false} query="" onOpen={() => undefined} onQuery={() => undefined} onClose={() => undefined} />);
    const label = styleOf(screen.getByText('Откуда'));
    expect(label.width).toBeUndefined();
    expect(label.minWidth).toBeGreaterThanOrEqual(58 * 1.5);
  });

  it('на «Неделе» кнопка преподавателя переносится ниже, а не сжимает название группы', async () => {
    const env: Env = await createEnv();
    try {
      await env.service.run({ force: true });
      const services: Services = { app: env.app, datasets: env.datasets, sync: env.service, now: () => new Date(2026, 10, 23, 10) };
      const store = createAppStore(services);
      await store.getState().boot();
      const [group] = await env.datasets.groups('uits', 2);
      await store.getState().chooseGroup(group.id, null);
      await render(
        <StoreProvider store={store} services={services}>
          <ScheduleScreen />
        </StoreProvider>,
      );
      expect(styleOf(await screen.findByTestId('week-header')).flexWrap).toBe('wrap');
      const name = styleOf(screen.getByTestId('week-group'));
      expect([name.flex, name.flexGrow]).toEqual([undefined, 1]);
    } finally {
      await env.dispose();
    }
  });
});
