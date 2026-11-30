import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Linking, Share, StyleSheet } from 'react-native';
import { themes } from '../src/features/common/theme';
import { StoreProvider } from '../src/features/common/StoreContext';
import { GroupPicker } from '../src/features/onboarding/GroupPicker';
import { Button } from '../src/features/common/components';
import { OnboardingScreen } from '../src/features/onboarding/OnboardingScreen';
import { ScheduleScreen } from '../src/features/schedule/ScheduleScreen';
import { SettingsScreen } from '../src/features/settings/SettingsScreen';
import { TodayScreen } from '../src/features/today/TodayScreen';
import { updatedAt } from '../src/domain/dates';
import { daySummary, lessonsOn, subgroupNumbers } from '../src/domain/schedule';
import { teacherLessons, teacherList } from '../src/domain/teachers';
import { createAppStore, type AppStore, type Services } from '../src/state/store';
import { createEnv, type Env } from './support/env';

/** Экраны на настоящем наборе (8 реальных файлов) и настоящей SQLite; время зафиксировано: понедельник 23.11.2026, 10:00. */

const NOW = new Date(2026, 10, 23, 10, 0, 0);

let env: Env;
let store: AppStore;
let services: Services;

function ui(children: React.ReactNode) {
  return <StoreProvider store={store} services={services}>{children}</StoreProvider>;
}

async function freshStore(options: { withDataset: boolean }) {
  env = await createEnv();
  if (options.withDataset) await env.service.run({ force: true });
  services = { app: env.app, datasets: env.datasets, sync: env.service, now: () => NOW };
  store = createAppStore(services);
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
});
afterEach(async () => {
  jest.useRealTimers();
  await env?.dispose();
});

describe('первый запуск', () => {
  it('без набора показывает приглашение загрузить; загрузка приводит к выбору группы', async () => {
    await freshStore({ withDataset: false });
    await store.getState().boot();
    expect(store.getState().phase).toBe('needs-dataset');

    await render(ui(<OnboardingScreen />));
    expect(screen.getByText('Загрузить расписание')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('load'));
    await waitFor(() => expect(store.getState().phase).toBe('needs-group'), { timeout: 30000 });
    expect(store.getState().dataset?.datasetVersion).toBe(1);
  });

  // без сети экран показывал английский технический текст и список из десяти файлов, а «Повторить» уезжала вниз
  it('нет связи: одна понятная фраза и «Повторить», без списка файлов', async () => {
    await freshStore({ withDataset: false });
    env.site.allDown = true;
    await store.getState().boot();
    await render(ui(<OnboardingScreen />));
    await fireEvent.press(screen.getByTestId('load'));
    await waitFor(() => expect(screen.getByText('Повторить')).toBeTruthy(), { timeout: 30000 });
    expect(store.getState().phase).toBe('needs-dataset');
    expect(screen.getByText('Нет связи с сайтом вуза. Проверьте интернет и нажмите «Повторить».')).toBeTruthy();
    expect(screen.queryByText(/Нет соединения|Не удалось собрать/)).toBeNull();
    expect(screen.queryByText(/^• /)).toBeNull();
    expect(screen.getByText('Отправить отчёт')).toBeTruthy();
    expect(screen.getByText('Написать боту')).toBeTruthy();
  });

  it('сайт отвечает ошибкой: причина по файлам видна, как раньше', async () => {
    await freshStore({ withDataset: false });
    for (const url of env.site.files.keys()) env.site.broken.set(url, 'NOT_FOUND');
    await store.getState().boot();
    await render(ui(<OnboardingScreen />));
    await fireEvent.press(screen.getByTestId('load'));
    await waitFor(() => expect(screen.getByText('Повторить')).toBeTruthy(), { timeout: 30000 });
    expect(screen.getAllByText(/Сайт ответил 404/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Проверьте интернет/)).toBeNull();
  });
});

describe('кнопка с ожиданием', () => {
  // без своего названия Android оставлял кнопке описание «busy» и после окончания работы
  it('называется своей надписью и пока занята, и после', async () => {
    await freshStore({ withDataset: false });
    for (const busy of [false, true, false]) {
      const view = await render(<Button label="Проверить обновления" onPress={() => undefined} busy={busy} />);
      expect(screen.getByRole('button', { name: 'Проверить обновления' }).props.accessibilityLabel).toBe('Проверить обновления');
      await view.unmount();
    }
  });
});

describe('выбор группы', () => {
  it('факультет, курс, группа: выбор сохраняется по естественному ключу', async () => {
    await freshStore({ withDataset: true });
    await store.getState().boot();
    expect(store.getState().phase).toBe('needs-group');

    const done = jest.fn();
    await render(ui(<GroupPicker onDone={done} />));
    await fireEvent.press(await screen.findByText('Факультет управления и информатики в технологических системах'));
    await fireEvent.press(await screen.findByText('2 курс'));
    const [first] = await env.datasets.groups('uits', 2);
    await fireEvent.press(await screen.findByText(first.name));
    await fireEvent.press(screen.getByTestId('save-group'));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(store.getState().groupId).toBe(first.id);
    expect(await env.app.getSetting('groupId')).toBe(first.id);
    expect(store.getState().phase).toBe('ready');
  });
});

describe('настройки без связи', () => {
  // одно и то же писалось дважды: строкой «Последняя проверка» и жёлтой плашкой
  async function check(prepare: () => void) {
    await freshStore({ withDataset: true });
    await store.getState().boot();
    prepare();
    await render(ui(<SettingsScreen onChangeGroup={() => undefined} />));
    await fireEvent.press(screen.getByTestId('check-updates'));
    await waitFor(() => expect(store.getState().lastSync?.usedOfflineCopies).toBe(true), { timeout: 30000 });
  }

  it('нет связи: одна плашка', async () => {
    await check(() => (env.site.allDown = true));
    expect(screen.getByText('Нет связи с сайтом вуза. Проверьте интернет: расписание на телефоне работает.')).toBeTruthy();
    expect(screen.queryByText(/Последняя проверка/)).toBeNull();
  });

  // связь пропала посреди проверки: писалось только «сайт не отвечает»
  it('часть файлов не загрузилась: советует проверить интернет', async () => {
    await check(() => env.site.broken.set([...env.site.files.keys()].at(-1)!, 'NETWORK'));
    expect(screen.getByText('Часть файлов не загрузилась. Проверьте интернет: если он работает, не отвечает сайт вуза. Показано сохранённое расписание.')).toBeTruthy();
    expect(screen.queryByText(/Последняя проверка/)).toBeNull();
  });
});

describe('расписание только по датам', () => {
  // у заочников писалось «Неделя: знаменатель», хотя от недели у них ничего не зависит
  it('числитель и знаменатель не показаны ни на «Дне», ни на «Неделе», ни в настройках', async () => {
    await freshStore({ withDataset: true });
    await store.getState().boot();
    const groups = await env.datasets.groups('zao', 5);
    await store.getState().chooseGroup(groups[0].id, null);
    for (const screenNode of [<TodayScreen key="t" />, <ScheduleScreen key="s" />, <SettingsScreen key="n" onChangeGroup={() => undefined} />]) {
      const view = await render(ui(screenNode));
      expect(screen.queryByText(/числитель|знаменатель/i)).toBeNull();
      await view.unmount();
    }
  });
});

describe('заочная форма', () => {
  it('сказано, почему есть не все курсы; у других факультетов этой строки нет', async () => {
    await freshStore({ withDataset: true });
    await store.getState().boot();
    await render(ui(<GroupPicker onDone={() => undefined} />));
    const note = 'Расписания остальных курсов пока не подключены, смотрите на сайте вуза.';
    await fireEvent.press(await screen.findByText('Факультет управления и информатики в технологических системах'));
    expect(screen.queryByText(note)).toBeNull();
    // нажатие на выбранный факультет снова открывает список
    await fireEvent.press(screen.getByText('Факультет управления и информатики в технологических системах'));
    await fireEvent.press(await screen.findByText('Заочная форма обучения'));
    expect(await screen.findByText(note)).toBeTruthy();
  });
});

describe('смена группы', () => {
  async function opened(subgroup: number | null = 2) {
    await freshStore({ withDataset: true });
    await store.getState().boot();
    // своя группа должна делиться на подгруппы, другая любая
    const all = await env.datasets.groups('uits', 2);
    const split = await Promise.all(all.map(async (g) => subgroupNumbers(await env.datasets.entries(g.id), g.subgroupCount).length >= 2));
    const mine = all[split.indexOf(true)];
    const other = all.find((g) => g.id !== mine.id)!;
    await store.getState().chooseGroup(mine.id, subgroup);
    await render(ui(<GroupPicker onDone={() => undefined} initialGroupId={mine.id} />));
    return [mine, other];
  }
  const selected = (name: string) => screen.getByRole('button', { name }).props.accessibilityState?.selected === true;

  it('открывается на своей группе: она и подгруппа уже отмечены, «Готово» доступно', async () => {
    const [mine, other] = await opened(2);
    await waitFor(() => expect(selected(mine.name)).toBe(true));
    expect(selected(other.name)).toBe(false);
    await waitFor(() => expect(selected('2')).toBe(true));
    await fireEvent.press(screen.getByTestId('save-group'));
    await waitFor(() => expect(store.getState()).toMatchObject({ groupId: mine.id, subgroup: 2 }));
  });

  it('другая группа начинается с «Все», а при возврате к своей подгруппа снова ваша', async () => {
    const [mine, other] = await opened(2);
    await waitFor(() => expect(selected('2')).toBe(true));
    await fireEvent.press(screen.getByRole('button', { name: other.name }));
    await waitFor(() => expect(screen.queryByRole('button', { name: '2', selected: true })).toBeNull());
    await fireEvent.press(screen.getByRole('button', { name: mine.name }));
    await waitFor(() => expect(selected('2')).toBe(true));
  });

  it('«Готово» закреплено под списком, а не в его конце', async () => {
    await opened();
    const footer = await screen.findByTestId('picker-footer');
    expect(within(footer).getByTestId('save-group')).toBeTruthy();
    expect(within(screen.getByTestId('picker-scroll')).queryByTestId('save-group')).toBeNull();
  });
});

describe('основное приложение', () => {
  async function ready(groupCourse = 2) {
    await freshStore({ withDataset: true });
    await store.getState().boot();
    const [group] = await env.datasets.groups('uits', groupCourse);
    await store.getState().chooseGroup(group.id, null);
    return group;
  }

  it('«Сегодня»: занятия понедельника по календарю (23.11 это числитель)', async () => {
    const group = await ready();
    const expected = lessonsOn(await env.datasets.entries(group.id), '2026-11-23', 'NUMERATOR', null);
    expect(expected.length).toBeGreaterThan(0);

    await render(ui(<TodayScreen />));
    expect(screen.getByText(/понедельник, 23 ноября/)).toBeTruthy();
    expect(screen.getByText('Неделя: числитель')).toBeTruthy();
    for (const lesson of expected) expect(screen.getAllByText(lesson.entry.subject).length).toBeGreaterThan(0);
  });

  it('«Сегодня»: в 10:00 идущее занятие помечено «Сейчас идёт»', async () => {
    await ready();
    await render(ui(<TodayScreen />));
    const lessons = lessonsOn(store.getState().entries, '2026-11-23', 'NUMERATOR', null);
    const startsBefore10 = lessons.some((l) => l.entry.startTime <= '10:00' && l.entry.endTime > '10:00');
    expect(screen.queryAllByText('Сейчас идёт').length > 0).toBe(startsBefore10);
  });

  it('«Расписание»: подпись недели становится кнопкой возврата, только когда открыта не текущая неделя', async () => {
    await ready();
    await render(ui(<ScheduleScreen />));
    const middle = () => StyleSheet.flatten(screen.getByTestId('week-middle').props.style);
    expect(middle().backgroundColor).toBeUndefined();
    await fireEvent.press(screen.getByLabelText('Следующая неделя'));
    expect(middle().backgroundColor).toBe(themes.light.accent);
    await fireEvent.press(screen.getByTestId('week-middle'));
    expect(screen.getByText(/23 ноября – 29 ноября/)).toBeTruthy();
  });

  it('«Расписание»: неделя с типом недели, переключение на следующую неделю меняет тип', async () => {
    await ready();
    await render(ui(<ScheduleScreen />));
    expect(screen.getByText(/23 ноября – 29 ноября/)).toBeTruthy();
    expect(screen.getByText(/числитель · текущая неделя/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Следующая неделя'));
    expect(screen.getByText(/30 ноября – 6 декабря/)).toBeTruthy();
    expect(screen.getByText(/^знаменатель · к этой неделе/)).toBeTruthy();
  });

  it('«Настройки»: ручной выбор «Сейчас знаменатель» меняет тип недели и сохраняется', async () => {
    await ready();
    await render(ui(<SettingsScreen onChangeGroup={() => undefined} />));
    expect(screen.getByText(/Сейчас: числитель \(по календарю семестра\)/)).toBeTruthy();
    await fireEvent.press(screen.getAllByText('Сейчас знаменатель')[0]);
    await waitFor(() => expect(screen.getByText(/Сейчас: знаменатель \(указано вручную\)/)).toBeTruthy());
    expect(await env.app.getSetting('weekOverride')).toContain('DENOMINATOR');

    await fireEvent.press(screen.getByText('Автоматически'));
    await waitFor(() => expect(screen.getByText(/по календарю семестра/)).toBeTruthy());
    expect(await env.app.getSetting('weekOverride')).toBeNull();
  });

  it('«Настройки»: без служебных фраз, время обновления по часам телефона', async () => {
    await ready();
    await render(ui(<SettingsScreen onChangeGroup={() => undefined} />));
    expect(screen.getByText('Если неделя определена неверно, выберите правильную, дальше они будут чередоваться сами.')).toBeTruthy();
    expect(screen.getByText(`Обновлено ${updatedAt(store.getState().dataset!.generatedAt)}`)).toBeTruthy();
    expect(screen.queryByText(/не подключено/)).toBeNull();
    expect(screen.queryByText(/без сервера/)).toBeNull();
    expect(screen.queryByText(/UTC/)).toBeNull();
  });

  it('«Настройки»: «Написать боту» открывает бота в Telegram', async () => {
    await ready();
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(ui(<SettingsScreen onChangeGroup={() => undefined} />));
    await fireEvent.press(screen.getByText('Написать боту'));
    await waitFor(() => expect(open).toHaveBeenCalledWith('tg://resolve?domain=vsuet_pocket_bot'));
    expect(open).toHaveBeenCalledTimes(1);
    open.mockRestore();
  });

  it('«Настройки»: без Telegram бот открывается ссылкой в браузере', async () => {
    await ready();
    const open = jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(new Error('no activity')).mockResolvedValue(undefined);
    await render(ui(<SettingsScreen onChangeGroup={() => undefined} />));
    await fireEvent.press(screen.getByText('Написать боту'));
    await waitFor(() => expect(open).toHaveBeenLastCalledWith('https://t.me/vsuet_pocket_bot'));
    expect(screen.queryByText(/Не получилось открыть/)).toBeNull();
    open.mockRestore();
  });

  it('«Настройки»: если открыть нечем, приложение называет бота', async () => {
    await ready();
    const open = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no activity'));
    await render(ui(<SettingsScreen onChangeGroup={() => undefined} />));
    await fireEvent.press(screen.getByText('Написать боту'));
    await waitFor(() => expect(screen.getByText('Не получилось открыть Telegram. Найдите в нём бота @vsuet_pocket_bot.')).toBeTruthy());
    open.mockRestore();
  });

  it('«Настройки»: простая карточка про ошибку отправляет отчёт разработчику', async () => {
    await ready();
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await render(ui(<SettingsScreen onChangeGroup={() => undefined} />));
    expect(screen.getByText('Нашли ошибку или есть идея?')).toBeTruthy();
    expect(screen.getByText('Напишите боту приложения в Telegram. Если ошибка в расписании, нажмите «Отправить отчёт» и выберите этого бота.')).toBeTruthy();
    expect(screen.queryByText(/диагностик/i)).toBeNull();
    await fireEvent.press(screen.getByText('Отправить отчёт'));
    await waitFor(() => expect(share).toHaveBeenCalled());
    const { message } = share.mock.calls[0][0] as { message: string };
    expect(message).toMatch(/^Диагностика расписания ВГУИТ\nНабор: версия 1, /);
    expect(message).toContain('\nФайлы:\n- ');
    expect(message).toContain('парсер spo-prof-xls@2');
    expect(message).toContain('Сообщения парсеров (');
    share.mockRestore();
  });

  it('«Настройки»: если отправка не открылась, приложение говорит об этом и не падает', async () => {
    await ready();
    const share = jest.spyOn(Share, 'share').mockRejectedValue(new Error('нет приложений'));
    await render(ui(<SettingsScreen onChangeGroup={() => undefined} />));
    await fireEvent.press(screen.getByText('Отправить отчёт'));
    await waitFor(() => expect(screen.getByText('Не получилось открыть отправку. Попробуйте ещё раз.')).toBeTruthy());
    share.mockRestore();
  });

  it('выбранная группа пропала из нового набора: приложение просит выбрать заново, а не падает', async () => {
    await ready();
    await env.app.setSetting('groupId', 'uits/НЕТ-999');
    const second = createAppStore(services);
    await second.getState().boot();
    expect(second.getState().phase).toBe('needs-group');
    expect(second.getState().groupMissing).toBe(true);
  });
});

describe('даты расписания', () => {
  async function chosen(unit: string, name?: string) {
    await freshStore({ withDataset: true });
    await store.getState().boot();
    const list = await env.datasets.groups(unit, 2);
    const group = name ? list.find((g) => g.name === name)! : list[0];
    await store.getState().chooseGroup(group.id, null);
    return group;
  }
  const today = (year: number, month: number, day: number) => jest.setSystemTime(new Date(year, month - 1, day, 10, 0, 0));
  const NEXT = 'Следующая неделя';
  const PREVIOUS = 'Предыдущая неделя';
  const disabled = (label: string) => screen.getByLabelText(label).props.accessibilityState?.disabled === true;
  /** Листает в одну сторону, пока стрелка не станет неактивной. */
  async function toEdge(label: string) {
    for (let i = 0; i < 30 && !disabled(label); i++) await fireEvent.press(screen.getByLabelText(label));
  }

  it('«Сегодня» после семестра: «Нет данных на этот период», без занятий, недели и «ближайших»', async () => {
    await chosen('uits');
    today(2027, 1, 1);
    await render(ui(<TodayScreen />));
    expect(screen.getByText('Нет данных на этот период')).toBeTruthy();
    expect(screen.queryByText(/Неделя:/)).toBeNull();
    expect(screen.queryByText(/Ближайшие занятия/)).toBeNull();
    expect(screen.queryByText(/занятий нет/)).toBeNull();
    expect(screen.queryByText(/Лекция|Практика|Лабораторная/)).toBeNull();
  });

  // «Нет данных» без объяснения: студент не понимал, сломалось ли приложение
  it('после семестра сказано, что он закончился и что делать', async () => {
    await chosen('uits');
    today(2027, 1, 11);
    const view = await render(ui(<TodayScreen />));
    expect(screen.getByText(/^Семестр закончился .+\. Новое расписание появится после обновления\.$/)).toBeTruthy();
    await view.unmount();
    await render(ui(<ScheduleScreen />));
    expect(screen.getByText(/семестр закончился/)).toBeTruthy();
  });

  it('до семестра сказано, когда начинается расписание', async () => {
    await chosen('uits');
    today(2026, 8, 20);
    await render(ui(<TodayScreen />));
    expect(screen.getByText(/^Расписание начинается /)).toBeTruthy();
  });

  it('«Сегодня» у ЗВС-25м 12 января: занятия есть, хотя семестр кончился', async () => {
    await chosen('zao', 'ЗВС-25м');
    today(2027, 1, 12);
    await render(ui(<TodayScreen />));
    expect(screen.getAllByText(/Пропедевтика|Ветеринарно/).length).toBeGreaterThan(0);
    expect(screen.queryByText('Нет данных на этот период')).toBeNull();
    expect(screen.queryByText(/Неделя:|числитель|знаменатель/)).toBeNull();
  });

  it('«Сегодня» у ЗВС-25м 20 января: данных уже нет', async () => {
    await chosen('zao', 'ЗВС-25м');
    today(2027, 1, 20);
    await render(ui(<TodayScreen />));
    expect(screen.getByText('Нет данных на этот период')).toBeTruthy();
  });

  it('«Расписание» не листается дальше семестра; дни вне дат подписаны', async () => {
    await chosen('uits');
    await render(ui(<ScheduleScreen />));
    await toEdge(NEXT);
    expect(screen.getByText(/28 декабря – 3 января/)).toBeTruthy();
    expect(screen.getAllByText('Нет данных на этот период')).toHaveLength(2); // пятница 1 и суббота 2 января
    await fireEvent.press(screen.getByLabelText(NEXT));
    expect(screen.getByText(/28 декабря – 3 января/)).toBeTruthy();
    await toEdge(PREVIOUS);
    expect(screen.getByText(/31 августа – 6 сентября/)).toBeTruthy();
    expect(screen.getAllByText('Нет данных на этот период')).toHaveLength(1); // понедельник 31 августа
    expect(disabled(NEXT)).toBe(false);
  });

  it('«Расписание» у ЗВС-25м открыто до недели 15 января, и в январе нет разговора о числителе', async () => {
    await chosen('zao', 'ЗВС-25м');
    await render(ui(<ScheduleScreen />));
    await toEdge(NEXT);
    expect(screen.getByText(/11 января – 17 января/)).toBeTruthy();
    expect(screen.getAllByText(/Пропедевтика/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/числител|знаменател|тип недели/i)).toBeNull();
  });

  it('«Расписание»: если сегодня за краем, открыта ближайшая неделя с данными', async () => {
    await chosen('uits');
    today(2027, 3, 1);
    await render(ui(<ScheduleScreen />));
    expect(screen.getByText(/28 декабря – 3 января/)).toBeTruthy();
    expect(disabled(NEXT)).toBe(true);
    expect(screen.queryByText(/текущ/)).toBeNull();
  });

  it('«Расписание»: смена группы, пока открыт январь, возвращает неделю в границы новой группы', async () => {
    await chosen('zao', 'ЗВС-25м');
    await render(ui(<ScheduleScreen />));
    await toEdge(NEXT);
    const [other] = await env.datasets.groups('uits', 2);
    await act(async () => {
      await store.getState().chooseGroup(other.id, null);
    });
    expect(screen.getByText(/28 декабря – 3 января/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(PREVIOUS));
    expect(screen.getByText(/21 декабря – 27 декабря/)).toBeTruthy();
  });
});

describe('«Завтра»', () => {
  async function opened(day: Date) {
    await freshStore({ withDataset: true });
    await store.getState().boot();
    const [group] = await env.datasets.groups('uits', 2);
    await store.getState().chooseGroup(group.id, null);
    jest.setSystemTime(day);
    return render(ui(<TodayScreen />));
  }
  const on = (date: string, week: 'NUMERATOR' | 'DENOMINATOR') => lessonsOn(store.getState().entries, date, week, null);
  const tomorrow = () => fireEvent.press(screen.getByText('Завтра'));

  it('кнопки «Сегодня» и «Завтра» делят ширину пополам', async () => {
    await opened(new Date(2026, 10, 23, 10, 0));
    for (const name of ['Сегодня', 'Завтра']) {
      expect(StyleSheet.flatten(screen.getByRole('button', { name }).props.style).flex).toBe(1);
    }
  });

  it('открывается «Сегодня»; по переключателю показан завтрашний день без пометок о текущей паре', async () => {
    await opened(new Date(2026, 10, 23, 10, 0));
    expect(screen.getByText(/понедельник, 23 ноября/)).toBeTruthy();
    expect(screen.queryByText(/Пары на сегодня закончились|^Завтра \d/)).toBeNull();
    await tomorrow();
    expect(screen.getByText(/вторник, 24 ноября/)).toBeTruthy();
    for (const l of on('2026-11-24', 'NUMERATOR')) expect(screen.getAllByText(l.entry.subject).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Сейчас идёт|Следующее/)).toBeNull();
    await fireEvent.press(screen.getByText('Сегодня'));
    expect(screen.getByText(/понедельник, 23 ноября/)).toBeTruthy();
  });

  it('после последней пары карточка говорит, сколько пар завтра, и открывает «Завтра»', async () => {
    await opened(new Date(2026, 10, 23, 23, 0));
    const hint = `Пары на сегодня закончились. Завтра ${daySummary(on('2026-11-24', 'NUMERATOR'))}`;
    expect(screen.getByText(/понедельник, 23 ноября/)).toBeTruthy();
    await fireEvent.press(screen.getByText(hint));
    expect(screen.getByText(/вторник, 24 ноября/)).toBeTruthy();
  });

  it('завтра пар нет: «Выходной 🎉» и ничего про следующие пары', async () => {
    await opened(new Date(2026, 10, 28, 23, 0));
    await fireEvent.press(screen.getByText(/Завтра выходной 🎉/));
    expect(screen.getByText('Выходной 🎉')).toBeTruthy();
    expect(screen.queryByText(/Ближайшие|Следующие пары/)).toBeNull();
  });

  it('в воскресенье карточка без слов о прошедших парах, а «Завтра» уже на следующей неделе', async () => {
    await opened(new Date(2026, 10, 29, 12, 0));
    expect(screen.queryByText(/Пары на сегодня закончились/)).toBeNull();
    await fireEvent.press(screen.getByText(`Завтра ${daySummary(on('2026-11-30', 'DENOMINATOR'))}`));
    expect(screen.getByText('Неделя: знаменатель')).toBeTruthy();
  });

  it('31 декабря: карточки нет, а про завтра сказано «Нет данных», не «Выходной»', async () => {
    await opened(new Date(2026, 11, 31, 23, 0));
    expect(screen.queryByText(/Завтра \d|Завтра выходной/)).toBeNull();
    await tomorrow();
    expect(screen.getByText('Нет данных на этот период')).toBeTruthy();
    expect(screen.queryByText(/Выходной|Неделя:/)).toBeNull();
  });

  it('наступили новые сутки: экран снова на «Сегодня»', async () => {
    await opened(new Date(2026, 10, 23, 23, 59, 30));
    await tomorrow();
    expect(screen.getByText(/вторник, 24 ноября/)).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(60_000); // наступило 24 ноября 00:00:30
    });
    expect(screen.getByText(/вторник, 24 ноября/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Сегодня', selected: true })).toBeTruthy();
  });
});

describe('поиск преподавателя', () => {
  async function opened() {
    await freshStore({ withDataset: true });
    await store.getState().boot();
    const [group] = await env.datasets.groups('uits', 2);
    await store.getState().chooseGroup(group.id, null);
    const view = await render(ui(<ScheduleScreen />));
    await fireEvent.press(screen.getByText('Расписание преподавателя'));
    await screen.findByTestId('teacher-search');
    return view;
  }
  const NOTE = 'Составлено из расписаний групп, возможны неточности';

  it('фамилия, список имён, неделя преподавателя с группами; можно вернуться к своей группе', async () => {
    await opened();
    expect(screen.getByText(NOTE)).toBeTruthy();
    const all = await env.datasets.entriesWithGroups();
    // общее занятие нескольких групп на этой неделе: у него одна карточка со всеми группами
    const common = teacherList(all)
      .flatMap((t) => teacherLessons(all, t.key).map((l) => ({ t, l })))
      .find(({ l }) => l.groups.length > 2 && l.entry.specificDate === null && l.entry.weekType === 'EVERY_WEEK')!;
    await fireEvent.changeText(screen.getByTestId('teacher-search'), common.t.name.split(' ')[0]);
    await fireEvent.press(await screen.findByText(common.t.name));
    expect(screen.getByText(common.t.name)).toBeTruthy();
    expect(screen.getByText(NOTE)).toBeTruthy();
    expect(screen.getAllByText(`Группы: ${common.l.groups.join(', ')}`).length).toBeGreaterThan(0);
    expect(screen.getByText(/23 ноября – 29 ноября/)).toBeTruthy();
    await fireEvent.press(screen.getByText('‹ Расписание группы'));
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(screen.getByText('Расписание преподавателя')).toBeTruthy();
  });

  it('неизвестная фамилия: об этом сказано', async () => {
    await opened();
    await fireEvent.changeText(screen.getByTestId('teacher-search'), 'Несуществующий');
    expect(screen.getByText('Такого преподавателя в расписаниях групп нет')).toBeTruthy();
  });
});

