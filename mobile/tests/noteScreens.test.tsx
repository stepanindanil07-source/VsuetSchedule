import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { StyleSheet, TextInput as NativeTextInput } from 'react-native';
import { ACCENTS, DEFAULT_APPEARANCE, SPECIAL_THEMES } from '../src/domain/appearance';
import { addDays, dayMonth, weekdayOf, weekdayShort } from '../src/domain/dates';
import { targetOf, type LessonNote } from '../src/domain/notes';
import { lessonsOn } from '../src/domain/schedule';
import { ScheduleScreen } from '../src/features/schedule/ScheduleScreen';
import { TodayScreen } from '../src/features/today/TodayScreen';
import { LessonCard } from '../src/features/common/LessonCard';
import { StoreProvider } from '../src/features/common/StoreContext';
import { buildTheme, ThemeProvider } from '../src/features/common/theme';
import { NoteEditor, type NoteRequest } from '../src/features/notes/NoteEditor';
import { SavedNotice } from '../src/features/notes/SavedNotice';
import { createAppStore, type AppStore, type Services } from '../src/state/store';
import type { EntryRow } from '../src/storage/datasetRepo';
import { createEnv, type Env } from './support/env';

const MONDAY = '2026-11-23';
const THURSDAY = '2026-11-26';

const entry: EntryRow = {
  id: 'uits/У-251#1', groupId: 'uits/У-251', subject: 'Иностранный язык', lessonType: 'PRACTICE', rawLessonType: 'пр.', teacher: 'Петрова А.А.', classroom: '214',
  dayOfWeek: 1, specificDate: null, startTime: '09:45', endTime: '11:20', weekType: 'EVERY_WEEK', subgroupNumber: null, sourceId: 'uits', originalText: null,
};
const thursday: EntryRow = { ...entry, id: 'uits/У-251#2', dayOfWeek: 4, startTime: '11:50', endTime: '13:25' };
const note = (id: string, text: string, date = MONDAY, of = entry): LessonNote => ({ ...targetOf(of, date), id, text });

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const buttons = (name: string | RegExp) => screen.queryAllByRole('button', { name });
const disabled = (name: string | RegExp) => button(name).props.accessibilityState?.disabled === true;
const chosen = (name: string | RegExp) => button(name).props.accessibilityState?.selected === true;

let env: Env | undefined;
let store: AppStore;
let services: Services;
afterEach(async () => {
  await env?.dispose();
  env = undefined;
});

describe('карандаш и полоска на карточке', () => {
  const lesson = { entry, weekUncertain: false };

  it('без заметок (расписание преподавателя) карандаша нет', async () => {
    await render(<LessonCard lesson={lesson} showSubgroup />);
    expect(buttons(/заметку/)).toEqual([]);
  });

  it('пустая пара: «Добавить заметку», полоски нет', async () => {
    const onPress = jest.fn();
    await render(<LessonCard lesson={lesson} showSubgroup note={{ text: '', onPress }} />);
    expect(screen.queryByTestId('note-strip')).toBeNull();
    await fireEvent.press(button('Добавить заметку'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('с заметкой: текст целиком на полоске, карандаш «Изменить заметку»', async () => {
    await render(<LessonCard lesson={lesson} showSubgroup note={{ text: 'Тест по темам 3 и 4', onPress: () => undefined }} />);
    expect(screen.getByTestId('note-strip')).toHaveTextContent('Тест по темам 3 и 4');
    expect(button('Изменить заметку')).toBeTruthy();
    expect(screen.getByText('Тест по темам 3 и 4').props.numberOfLines).toBeUndefined();
  });
});

describe('длинная заметка на карточке', () => {
  const lesson = { entry, weekUncertain: false };
  const long = 'Взять с собой отчёт и распечатки. '.repeat(8);
  const card = (text: string) => <LessonCard lesson={lesson} showSubgroup note={{ text, onPress: () => undefined }} />;
  const lines = (text: string) => screen.getByText(text.trim(), { exact: false }).props.numberOfLines;

  // она выталкивала остальные пары с экрана
  it.each([['длинный текст', long], ['много строк', 'раз\nдва\nтри\nчетыре\nпять\nшесть']])('%s свёрнута, «Показать всё» раскрывает, «Свернуть» возвращает', async (_name, text) => {
    await render(card(text));
    const shown = () => screen.getByTestId('note-text').props.numberOfLines;
    expect(shown()).toBe(5);
    await fireEvent.press(button('Показать всё'));
    expect(shown()).toBe(0); // 0: без ограничения; Android не снимает пропавшее свойство
    await fireEvent.press(button('Свернуть'));
    expect(shown()).toBe(5);
  });

  it('короткая видна целиком и без кнопки', async () => {
    await render(card('Тест'));
    expect(lines('Тест')).toBeUndefined();
    expect(buttons('Показать всё')).toEqual([]);
  });
});

describe('окно заметки', () => {
  const onClose = jest.fn();
  const request = (over: Partial<NoteRequest> = {}): NoteRequest => ({
    source: targetOf(entry, MONDAY), current: [], next: { date: THURSDAY, entry: thursday }, nextNotes: [], initial: 'this', changed: false, ...over,
  });

  async function open(over: Partial<NoteRequest> = {}, saved: LessonNote[] = []) {
    onClose.mockClear();
    env = await createEnv();
    await env.app.setSetting('notes', JSON.stringify(saved));
    services = { app: env.app, datasets: env.datasets, sync: env.service, now: () => new Date(2026, 10, 23, 10) };
    store = createAppStore(services);
    await store.getState().boot();
    await render(
      <StoreProvider store={store} services={services}>
        <NoteEditor request={request(over)} onClose={onClose} />
      </StoreProvider>,
    );
  }
  const type = (text: string) => fireEvent.changeText(screen.getByTestId('note-input'), text);
  const save = async () => {
    await fireEvent.press(button('Сохранить'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  };
  const saved = () => store.getState().notes.map((n) => [n.date, n.startTime, n.text]);

  // сквозь окно с полупрозрачным цветом карточки проступали пары, и текст ложился на текст
  it.each(['fjord', 'road', 'own', 'garland'] as const)('в теме %s окно непрозрачное', async (special) => {
    await open();
    const appearance = { ...DEFAULT_APPEARANCE, special, photo: 'file:///a.jpg' };
    await render(
      <ThemeProvider appearance={appearance} fontsReady>
        <StoreProvider store={store} services={services}>
          <NoteEditor request={request()} onClose={onClose} />
          <SavedNotice text="Заметка сохранена" onHide={onClose} />
        </StoreProvider>
      </ThemeProvider>,
    );
    for (const id of ['note-sheet', 'saved-notice']) {
      expect(StyleSheet.flatten(screen.getByTestId(id).props.style).backgroundColor).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  // на Android autoFocus внутри окна не открывает клавиатуру: фокус ставится, когда окно уже показано
  it('после появления окна курсор ставится в поле', async () => {
    const focus = jest.spyOn(NativeTextInput.prototype as unknown as { focus(): void }, 'focus');
    focus.mockClear();
    await open();
    expect(screen.getByTestId('note-input').props.autoFocus).toBeFalsy();
    await fireEvent(screen.getByTestId('note-modal'), 'show');
    await waitFor(() => expect(focus).toHaveBeenCalled());
    focus.mockRestore();
  });

  it('показывает пару и обе даты; пустую заметку не сохранить', async () => {
    await open();
    expect(screen.getByText('Заметка к паре')).toBeTruthy();
    expect(screen.getByText('Иностранный язык · Практика')).toBeTruthy();
    expect(screen.getByText('пн, 23 ноября')).toBeTruthy();
    expect(screen.getByText('чт, 26 ноября')).toBeTruthy();
    expect(disabled('Сохранить')).toBe(true);
    await type('   ');
    expect(disabled('Сохранить')).toBe(true);
    expect(buttons('Удалить')).toEqual([]);
  });

  it('«Эта пара»: заметка на своей дате, пробелы по краям убраны', async () => {
    await open();
    await type('  Тест по темам  ');
    expect(chosen(/^Эта пара/)).toBe(true);
    await save();
    expect(saved()).toEqual([[MONDAY, '09:45', 'Тест по темам']]);
  });

  it('«Следующая»: заметка на дате и времени следующей пары', async () => {
    await open();
    await type('Словарь');
    await fireEvent.press(button(/^Следующая/));
    await save();
    expect(saved()).toEqual([[THURSDAY, '11:50', 'Словарь']]);
  });

  it('заранее выбрана «Следующая», если так просит экран', async () => {
    await open({ initial: 'next' });
    expect([chosen(/^Следующая/), chosen(/^Эта пара/)]).toEqual([true, false]);
  });

  it('следующей пары нет: вариант недоступен', async () => {
    await open({ next: null });
    expect(screen.getByText('нет в расписании')).toBeTruthy();
    expect(disabled(/^Следующая/)).toBe(true);
  });

  it('перенос сохранённой заметки на следующую: на старой паре её не остаётся', async () => {
    const mine = note('a', 'Тест');
    await open({ current: [mine] }, [mine]);
    expect(screen.getByTestId('note-input').props.value).toBe('Тест');
    await fireEvent.press(button(/^Следующая/));
    await save();
    expect(saved()).toEqual([[THURSDAY, '11:50', 'Тест']]);
  });

  it('на следующей паре уже есть заметка: о ней сказано, новый текст добавляется с новой строки', async () => {
    const there = note('b', 'Словарь', THURSDAY, thursday);
    await open({ nextNotes: [there] }, [there]);
    expect(screen.queryByText(/уже есть заметка/)).toBeNull();
    await type('Тест');
    await fireEvent.press(button(/^Следующая/));
    expect(screen.getByText('На этой паре уже есть заметка: «Словарь». Новый текст добавится к ней.')).toBeTruthy();
    await save();
    expect(saved()).toEqual([[THURSDAY, '11:50', 'Словарь\nТест']]);
  });

  it('«Удалить» срабатывает только со второго нажатия', async () => {
    const mine = note('a', 'Тест');
    await open({ current: [mine] }, [mine]);
    await fireEvent.press(button('Удалить'));
    expect(store.getState().notes).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
    await fireEvent.press(button('Точно удалить?'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(store.getState().notes).toEqual([]);
  });

  it('«Отмена» ничего не меняет', async () => {
    const mine = note('a', 'Тест');
    await open({ current: [mine] }, [mine]);
    await type('Другое');
    await fireEvent.press(button('Отмена'));
    expect(onClose).toHaveBeenCalled();
    expect(store.getState().notes).toEqual([mine]);
  });

  const back = () => fireEvent(screen.getByTestId('note-modal'), 'requestClose');

  it('«назад» без изменений просто закрывает окно', async () => {
    await open({ current: [note('a', 'Старое')] }, [note('a', 'Старое')]);
    await back();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('«назад» с набранным текстом спрашивает, а не стирает', async () => {
    await open();
    await type('Принести словарь');
    await back();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Сохранить изменения?')).toBeTruthy();
    await save();
    expect(saved()).toEqual([[MONDAY, '09:45', 'Принести словарь']]);
  });

  it('«Не сохранять» закрывает окно, прежняя заметка не меняется', async () => {
    await open({ current: [note('a', 'Старое')] }, [note('a', 'Старое')]);
    await type('Новое');
    await back();
    await fireEvent.press(button('Не сохранять'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(saved()).toEqual([[MONDAY, '09:45', 'Старое']]);
  });

  it('второе «назад» возвращает к тексту, он на месте', async () => {
    await open();
    await type('Черновик');
    await back();
    await back();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText('Сохранить изменения?')).toBeNull();
    expect(screen.getByTestId('note-input').props.value).toBe('Черновик');
  });

  it('стёртый текст сохранить нельзя, но спрашивают и о нём', async () => {
    await open({ current: [note('a', 'Старое')] }, [note('a', 'Старое')]);
    await type('  ');
    await back();
    expect(screen.getByText('Закрыть без сохранения?')).toBeTruthy();
    expect(buttons('Сохранить')).toEqual([]);
    await fireEvent.press(button('Вернуться'));
    expect(screen.queryByText('Закрыть без сохранения?')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('перенос на следующую пару без правки текста это тоже изменение', async () => {
    await open({ current: [note('a', 'Старое')] }, [note('a', 'Старое')]);
    await fireEvent.press(button(/^Следующая/));
    await back();
    expect(screen.getByText('Сохранить изменения?')).toBeTruthy();
  });

  it('у новой пустой заметки выбор «Следующая» спрашивать не заставляет', async () => {
    await open();
    await fireEvent.press(button(/^Следующая/));
    await back();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('запись не удалась: об этом сказано, окно открыто, набранный текст на месте', async () => {
    await open();
    const broken = jest.spyOn(env!.app, 'setSetting').mockRejectedValue(new Error('нет места'));
    await type('Важное');
    await fireEvent.press(button('Сохранить'));
    await waitFor(() => expect(screen.getByText('Не получилось сохранить заметку. Попробуйте ещё раз.')).toBeTruthy());
    expect(screen.getByTestId('note-input').props.value).toBe('Важное');
    expect(onClose).not.toHaveBeenCalled();
    broken.mockRestore();
    await save();
    expect(saved()).toEqual([[MONDAY, '09:45', 'Важное']]);
  });

  it('удаление не удалось: об этом сказано, заметка на месте', async () => {
    const mine = note('a', 'Тест');
    await open({ current: [mine] }, [mine]);
    const broken = jest.spyOn(env!.app, 'setSetting').mockRejectedValue(new Error('нет места'));
    await fireEvent.press(button('Удалить'));
    await fireEvent.press(button('Точно удалить?'));
    await waitFor(() => expect(screen.getByText('Не получилось удалить заметку. Попробуйте ещё раз.')).toBeTruthy());
    expect(store.getState().notes).toHaveLength(1);
    broken.mockRestore();
  });

  it('у изменившейся пары первый вариант называется «Оставить здесь»', async () => {
    const mine = note('a', 'Тест');
    await open({ changed: true, current: [mine] }, [mine]);
    expect(button(/^Оставить здесь/)).toBeTruthy();
    expect(buttons(/^Эта пара/)).toEqual([]);
  });
});

describe('особые темы со сплошными кнопками', () => {
  const face = (node: Parameters<typeof within>[0], testID: string) => StyleSheet.flatten(within(node).getByTestId(testID).props.style) as { backgroundColor?: string };

  it.each(['chalk', 'blueprint', 'notebook'] as const)('%s: пустой карандаш тише заполненного, «Отмена» отличается от «Сохранить»', async (special) => {
    const appearance = { ...DEFAULT_APPEARANCE, special };
    const t = buildTheme(appearance, 'light', true);
    env = await createEnv();
    services = { app: env.app, datasets: env.datasets, sync: env.service, now: () => new Date(2026, 10, 23, 10) };
    store = createAppStore(services);
    await store.getState().boot();
    await render(
      <ThemeProvider appearance={appearance} fontsReady>
        <StoreProvider store={store} services={services}>
          <LessonCard lesson={{ entry, weekUncertain: false }} showSubgroup note={{ text: '', onPress: () => undefined }} />
          <NoteEditor request={{ source: targetOf(entry, MONDAY), current: [], next: null, nextNotes: [], initial: 'this', changed: false }} onClose={() => undefined} />
        </StoreProvider>
      </ThemeProvider>,
    );
    expect(face(button('Добавить заметку'), 'note-face').backgroundColor).toBe(t.card);
    expect(face(button('Отмена'), 'button-face').backgroundColor).toBe(t.card);
    expect(face(button('Сохранить'), 'button-face').backgroundColor).toBe(t.primary);
  });

  it('в обычном оформлении «Отмена» и пустой карандаш остаются мягкими кнопками', async () => {
    await render(<LessonCard lesson={{ entry, weekUncertain: false }} showSubgroup note={{ text: '', onPress: () => undefined }} />);
    expect(face(button('Добавить заметку'), 'note-face').backgroundColor).toBe(buildTheme(DEFAULT_APPEARANCE, 'light', true).soft.background);
  });
});

describe('цвета заметок', () => {
  const contrast = (a: string, b: string): number => {
    const luminance = (c: string) => {
      const [r, g, bl] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const themes = [
    ...ACCENTS.flatMap((accent) => (['light', 'dark'] as const).map((scheme) => buildTheme({ ...DEFAULT_APPEARANCE, accent }, scheme, true))),
    ...SPECIAL_THEMES.map((special) => buildTheme({ ...DEFAULT_APPEARANCE, special, photo: 'file:///a.jpg' }, 'light', true)),
  ];

  it('текст на полоске и «Удалить» читаются во всех темах', () => {
    for (const t of themes) {
      expect(contrast(t.warningText, t.warningBg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.errorText, t.card)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('заметки на «Дне» и «Неделе»', () => {
  // настоящий набор; понедельник 23.11.2026, числитель
  const TUESDAY = '2026-11-24';
  const SUNDAY = '2026-11-29';

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 10, 23, 7, 0), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  async function ready() {
    env = await createEnv();
    await env.service.run({ force: true });
    services = { app: env.app, datasets: env.datasets, sync: env.service, now: () => new Date() };
    store = createAppStore(services);
    await store.getState().boot();
    const [group] = await env.datasets.groups('uits', 2);
    await store.getState().chooseGroup(group.id, null);
  }
  const ui = (children: React.ReactNode) => (
    <StoreProvider store={store} services={services}>
      {children}
    </StoreProvider>
  );
  const lessons = (date: string, subgroup: number | null = null) => lessonsOn(store.getState().entries, date, 'NUMERATOR', subgroup).map((l) => l.entry);
  const pencils = () => screen.queryAllByTestId('note-button');
  /** Заметка на первой паре дня; `over` меняет, к какой паре она привязана. */
  const put = (date: string, text: string, over: Partial<LessonNote> = {}) =>
    store.getState().saveNote({ ...targetOf(lessons(date)[0] ?? lessons(MONDAY)[0], date), ...over, text }, []);
  const add = async (text: string) => {
    await fireEvent.changeText(screen.getByTestId('note-input'), text);
    await fireEvent.press(button('Сохранить'));
    await waitFor(() => expect(screen.queryByTestId('note-input')).toBeNull());
  };

  it('карандаш на каждой паре; в расписании преподавателя его нет', async () => {
    await ready();
    const view = await render(ui(<TodayScreen />));
    expect(pencils()).toHaveLength(lessons(MONDAY).length);
    await view.unmount();

    await render(ui(<ScheduleScreen />));
    expect(pencils().length).toBeGreaterThan(lessons(MONDAY).length);
    await fireEvent.press(button('Расписание преподавателя'));
    const teacher = lessons(MONDAY).find((e) => e.teacher !== null)!.teacher!;
    await fireEvent.changeText(screen.getByTestId('teacher-search'), teacher.split(' ')[0]);
    await fireEvent.press((await screen.findAllByText(new RegExp(teacher.split(' ')[0])))[0]);
    await waitFor(() => expect(screen.getByText('‹ Другой преподаватель')).toBeTruthy());
    expect(screen.getAllByTestId('type-bar').length).toBeGreaterThan(0);
    expect(pencils()).toEqual([]);
  });

  it('до начала пары выбрана «Эта пара»; сохранённое видно на «Дне» и на «Неделе»', async () => {
    await ready();
    const view = await render(ui(<TodayScreen />));
    await fireEvent.press(pencils()[0]);
    expect(chosen(/^Эта пара/)).toBe(true);
    await add('Принести отчёт');
    expect(screen.getByTestId('note-strip')).toHaveTextContent('Принести отчёт');
    expect(store.getState().notes[0]).toMatchObject({ date: MONDAY, subject: lessons(MONDAY)[0].subject, groupId: store.getState().group!.id });
    await view.unmount();

    await render(ui(<ScheduleScreen />));
    expect(screen.getByTestId('note-strip')).toHaveTextContent('Принести отчёт');
    expect(screen.queryByText('Пара изменилась в расписании')).toBeNull();
  });

  // переключили числитель на знаменатель, а у заметки писалось «Пара изменилась в расписании»
  it('пара бывает не каждую неделю: так и сказано, а не «изменилась в расписании»', async () => {
    await ready();
    const paired = store.getState().entries.find((e) => e.weekType === 'NUMERATOR' && e.specificDate === null)!;
    const date = addDays(MONDAY, paired.dayOfWeek! - 1);
    await store.getState().saveNote({ ...targetOf(paired, date), text: 'Сдать отчёт' }, []);
    await store.getState().setWeekType('DENOMINATOR');
    await render(ui(<ScheduleScreen />));
    await waitFor(() => expect(screen.getByText('На этой неделе этой пары нет')).toBeTruthy());
    expect(screen.queryByText('Пара изменилась в расписании')).toBeNull();
    expect(screen.getByText('Сдать отчёт')).toBeTruthy();
  });

  it('с идущей или прошедшей пары заранее выбрана «Следующая»: заметка уходит на другой день', async () => {
    await ready();
    jest.setSystemTime(new Date(2026, 10, 23, 23, 0));
    await render(ui(<TodayScreen />));
    await fireEvent.press(pencils()[0]);
    expect(chosen(/^Следующая/)).toBe(true);
    await add('Тест');
    const [saved] = store.getState().notes;
    expect(saved.date > MONDAY).toBe(true);
    expect(saved.subject).toBe(lessons(MONDAY)[0].subject);
    expect(screen.queryByTestId('note-strip')).toBeNull();
    // на той дате заметка стоит на паре, а не висит как изменившаяся
    expect(lessons(saved.date).map((e) => [e.subject, e.startTime])).toContainEqual([saved.subject, saved.startTime]);
  });

  const savedLine = () => screen.queryByText(/^Заметка сохранена на /);

  it('после заметки «на следующую» сказано, на какой день она ушла; через несколько секунд строка пропадает', async () => {
    await ready();
    jest.setSystemTime(new Date(2026, 10, 23, 23, 0));
    await render(ui(<TodayScreen />));
    await fireEvent.press(pencils()[0]);
    await add('Тест');
    const [saved] = store.getState().notes;
    expect(savedLine()!.props.children).toBe(`Заметка сохранена на ${weekdayShort(weekdayOf(saved.date)).toLowerCase()}, ${dayMonth(saved.date)}`);
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(savedLine()).toBeNull();
  });

  it('заметка на этой же паре видна сама: отдельной строки нет', async () => {
    await ready();
    await render(ui(<TodayScreen />));
    await fireEvent.press(pencils()[0]);
    await add('Здесь');
    expect(savedLine()).toBeNull();
  });

  it('на «Неделе» строка тоже есть и закрывается нажатием', async () => {
    await ready();
    jest.setSystemTime(new Date(2026, 10, 23, 23, 0));
    await render(ui(<ScheduleScreen />));
    await fireEvent.press(pencils()[0]);
    await add('Тест');
    await fireEvent.press(savedLine()!);
    expect(savedLine()).toBeNull();
  });

  it('изменившаяся пара: вверху дня с прежними предметом и временем, карандаш даёт «Оставить здесь»', async () => {
    await ready();
    await put(MONDAY, 'Взять халат', { subject: 'Убранный предмет', startTime: '07:30' });
    await render(ui(<TodayScreen />));
    expect(screen.getByText('Пара изменилась в расписании')).toBeTruthy();
    expect(screen.getByText('Было: Убранный предмет, 07:30')).toBeTruthy();
    expect(screen.getByTestId('note-strip')).toHaveTextContent('Взять халат');
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('Пара изменилась')).toBeLessThan(tree.indexOf(lessons(MONDAY)[0].subject));
    await fireEvent.press(button('Изменить заметку'));
    expect(button(/^Оставить здесь/)).toBeTruthy();
  });

  it('воскресенье с такой заметкой показано на «Неделе»', async () => {
    await ready();
    expect(lessons(SUNDAY)).toEqual([]);
    const view = await render(ui(<ScheduleScreen />));
    expect(screen.queryByText(/Воскресенье, 29 ноября/)).toBeNull();
    await view.unmount();
    await put(SUNDAY, 'Консультация перенесена');
    await render(ui(<ScheduleScreen />));
    expect(screen.getByText(/Воскресенье, 29 ноября/)).toBeTruthy();
    expect(screen.getByText('Пара изменилась в расписании')).toBeTruthy();
  });

  it('пара другой подгруппы скрыта вместе с заметкой и не считается изменившейся', async () => {
    await ready();
    let found: { groupId: string; subgroup: number } | null = null;
    for (const group of await env!.datasets.groups('uits', 2)) {
      const lesson = lessonsOn(await env!.datasets.entries(group.id), MONDAY, 'NUMERATOR', null).find((l) => l.entry.subgroupNumber !== null);
      if (lesson) {
        found = { groupId: group.id, subgroup: lesson.entry.subgroupNumber! };
        break;
      }
    }
    expect(found).not.toBeNull();
    await store.getState().chooseGroup(found!.groupId, found!.subgroup === 1 ? 2 : 1);
    const hidden = lessons(MONDAY).find((e) => e.subgroupNumber === found!.subgroup)!;
    await store.getState().saveNote({ ...targetOf(hidden, MONDAY), text: 'Скрытая' }, []);
    await render(ui(<TodayScreen />));
    expect(screen.queryByTestId('note-strip')).toBeNull();
    expect(screen.queryByText('Пара изменилась в расписании')).toBeNull();
  });

  it('заметки другой группы не видны', async () => {
    await ready();
    await put(MONDAY, 'Чужая', { groupId: 'uits/другая' });
    await render(ui(<TodayScreen />));
    expect(screen.queryByTestId('note-strip')).toBeNull();
    expect(screen.queryByText('Пара изменилась в расписании')).toBeNull();
  });

  it('подсказка о завтрашнем дне говорит о заметке', async () => {
    await ready();
    jest.setSystemTime(new Date(2026, 10, 23, 23, 0));
    const view = await render(ui(<TodayScreen />));
    expect(screen.getByText(/Завтра .*пар/).props.children).not.toContain('есть заметка');
    await view.unmount();
    await put(TUESDAY, 'Тест');
    await render(ui(<TodayScreen />));
    expect(screen.getByText(/Завтра .*пар.* · есть заметка$/)).toBeTruthy();
  });
});
