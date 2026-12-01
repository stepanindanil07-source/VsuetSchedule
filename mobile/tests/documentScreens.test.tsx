import { NavigationContext } from '@react-navigation/native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Linking, StyleSheet } from 'react-native';
import { parsePack, type PackDocument } from '../src/domain/documents';
import { StoreProvider } from '../src/features/common/StoreContext';
import { AidScreen } from '../src/features/documents/AidScreen';
import { CategoryScreen } from '../src/features/documents/CategoryScreen';
import { DocumentsScreen } from '../src/features/documents/DocumentsScreen';
import { DocumentRow } from '../src/features/documents/DocumentRow';
import { FormsScreen } from '../src/features/documents/FormsScreen';
import { LibraryScreen } from '../src/features/documents/LibraryScreen';
import { SituationScreen } from '../src/features/documents/SituationScreen';
import { CancelledDownloadError, OfflineError, SlowDownloadError } from '../src/storage/documentFiles';
import { createAppStore, type AppStore, type Services } from '../src/state/store';
import { rawPack } from './support/documents';
import { systemBack } from './support/back';
import { createEnv, type Env } from './support/env';

const pack = parsePack(rawPack);
const calls: string[] = [];
let viewer: 'OPENED' | 'NO_VIEWER' | 'BROKEN' = 'OPENED';
const files = {
  async open(doc: PackDocument) {
    calls.push(`open ${doc.id}`);
    if (viewer === 'BROKEN') throw new Error('нет файла');
    return viewer;
  },
  async share(doc: PackDocument) {
    calls.push(`share ${doc.id}`);
    if (viewer === 'BROKEN') throw new Error('нет файла');
  },
  saved: (doc: PackDocument) => onPhone.has(doc.id),
  async download(doc: PackDocument) {
    calls.push(`download ${doc.id}`);
    if (gate !== null) await gate;
    if (site === 'OFFLINE') throw new OfflineError('нет сети');
    if (site === 'BROKEN') throw new Error('404');
    if (site === 'SLOW') throw new SlowDownloadError('долго');
    if (site === 'CANCELLED') throw new CancelledDownloadError('отменено');
    onPhone.add(doc.id);
  },
  cancel(doc: PackDocument) {
    calls.push(`cancel ${doc.id}`);
    site = 'CANCELLED';
  },
};
const onOpen = jest.fn();
const onPhone = new Set<string>();
let site: 'OK' | 'OFFLINE' | 'BROKEN' | 'SLOW' | 'CANCELLED' = 'OK';
/** Пока обещание не выполнено, загрузка «идёт». */
let gate: Promise<void> | null = null;

let env: Env;
let store: AppStore;
let services: Services;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 10, 29, 12), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  calls.length = 0;
  viewer = 'OPENED';
  onOpen.mockClear();
  onPhone.clear();
  site = 'OK';
  gate = null;
});
afterEach(async () => {
  jest.useRealTimers();
  await env?.dispose();
});

async function show(node: React.ReactNode, withPack = true, given = pack, fileSet: typeof files = files) {
  env = await createEnv();
  services = { app: env.app, datasets: env.datasets, sync: env.service, now: () => new Date(), documents: withPack ? { pack: given, files: fileSet } : undefined };
  store = createAppStore(services);
  await store.getState().boot();
  return render(
    <StoreProvider store={store} services={services}>
      {node}
    </StoreProvider>,
  );
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.press(button(name));
const search = (text: string) => fireEvent.changeText(screen.getByTestId('doc-search'), text);
const styleOf = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style) as { textDecorationLine?: string };

describe('главный экран «Документы»', () => {
  const home = <DocumentsScreen onOpen={onOpen} />;

  it('частое, разделы с числом ситуаций и все бланки', async () => {
    await show(home);
    expect(screen.getByText('Частое')).toBeTruthy();
    await press('Материальная помощь');
    expect(onOpen).toHaveBeenLastCalledWith({ name: 'Situation', id: 'help' });
    await press('Деньги, ситуаций: 2');
    expect(onOpen).toHaveBeenLastCalledWith({ name: 'Category', id: 'money' });
    await press('Все бланки');
    expect(onOpen).toHaveBeenLastCalledWith({ name: 'Forms' });
    expect(screen.queryByText(/учебного года/)).toBeNull();
  });

  it('поиск находит ситуации и бланки, а на пустой ответ так и пишет', async () => {
    await show(home);
    await search('академ');
    expect(button('Отпуск от учёбы')).toBeTruthy();
    expect(screen.queryByText('Частое')).toBeNull();
    await search('заявление');
    expect(screen.getByText('Заявление на отпуск')).toBeTruthy();
    expect(screen.getByText('Заявление на помощь')).toBeTruthy();
    await search('абракадабра');
    expect(screen.getByText('Ничего не нашлось')).toBeTruthy();
    await search('');
    expect(screen.getByText('Частое')).toBeTruthy();
  });

  it('после конца учебного года предупреждает, что данные могли измениться', async () => {
    jest.setSystemTime(new Date(2027, 8, 1, 9));
    await show(home);
    expect(screen.getByText('Данные 2026–2027 учебного года. Суммы и сроки могли измениться.')).toBeTruthy();
  });

  it('сборка без пакета: сказано, что документов нет', async () => {
    await show(home, false);
    expect(screen.getByText('Документы не добавлены в эту сборку.')).toBeTruthy();
  });

  it('раздел: его ситуации', async () => {
    await show(<CategoryScreen categoryId="money" onOpen={onOpen} />);
    expect(button('Материальная помощь')).toBeTruthy();
    expect(screen.queryByText('Отпуск от учёбы')).toBeNull();
    await press('Социальная выплата');
    expect(onOpen).toHaveBeenLastCalledWith({ name: 'Situation', id: 'social' });
  });
});

describe('поиск: похожее, подсказка и «назад»', () => {
  const home = <DocumentsScreen onOpen={onOpen} />;

  it('нет точного ответа: показано похожее с пометкой', async () => {
    await show(home);
    await search('помощь отпуск');
    expect(screen.getByText('Точного совпадения нет, вот похожее')).toBeTruthy();
    expect(button('Материальная помощь')).toBeTruthy();
    expect(screen.queryByText('Ничего не нашлось')).toBeNull();
  });

  it('пустой ответ говорит, что набрать', async () => {
    await show(home);
    await search('абракадабра');
    expect(screen.getByText('Ничего не нашлось')).toBeTruthy();
    expect(screen.getByText('Попробуйте одно слово, например «стипендия», «академ» или «общежитие».')).toBeTruthy();
  });

  it('системная «назад» сначала очищает поиск, а потом уже уходит', async () => {
    const back = systemBack();
    await show(home);
    expect(await back()).toBe(false);
    await search('академ');
    expect(await back()).toBe(true);
    expect(screen.getByTestId('doc-search').props.value).toBe('');
    expect(await back()).toBe(false);
    jest.restoreAllMocks();
  });
});

describe('адреса в ситуации', () => {
  const linked = parsePack({
    ...rawPack,
    situations: [
      { ...rawPack.situations[0], id: 'mail', submitTo: 'Главному бухгалтеру; можно прислать на buh@example.ru', sourceRef: 'объявление на сайте от 02.09.2026: https://example.ru/obv/spravki' },
    ],
  });
  const open = () => show(<SituationScreen situationId="mail" onOpen={onOpen} />, true, linked);

  it('почту можно выделить и открыть письмо; адрес сайта убран в кнопку', async () => {
    const url = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await open();
    expect(screen.getByText('Главному бухгалтеру; можно прислать на buh@example.ru').props.selectable).toBe(true);
    await press('Написать письмо на buh@example.ru');
    expect(url).toHaveBeenLastCalledWith('mailto:buh@example.ru');
    expect(screen.getByText('Проверено 28.11.2026 · объявление на сайте от 02.09.2026')).toBeTruthy();
    expect(screen.queryByText(/https:/)).toBeNull();
    await press('Открыть на сайте: https://example.ru/obv/spravki');
    expect(url).toHaveBeenLastCalledWith('https://example.ru/obv/spravki');
    url.mockRestore();
  });

  it('открыть нечем: об этом сказано', async () => {
    const url = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no activity'));
    await open();
    await press('Написать письмо на buh@example.ru');
    await waitFor(() => expect(screen.getByText('Не нашлось программы для писем. Адрес можно выделить и скопировать.')).toBeTruthy());
    url.mockRestore();
  });

  it('без адресов лишних кнопок нет', async () => {
    await show(<SituationScreen situationId="leave" onOpen={onOpen} />);
    expect(screen.queryByText('Написать письмо')).toBeNull();
    expect(screen.queryByText('Открыть на сайте')).toBeNull();
  });
});

describe('экран ситуации', () => {
  const leave = <SituationScreen situationId="leave" onOpen={onOpen} />;

  it('куда идти, шаги, вложения, сроки, важное, бланк, образцы и подвал', async () => {
    await show(leave);
    for (const text of ['Отпуск от учёбы', 'Куда идти', 'Деканат своего факультета', 'Что сделать', 'Что приложить', 'Сроки', 'Важно', 'Бланк', 'Образцы и перечни', 'Заявление на отпуск', 'Образец справки', 'В бланке указан прежний ректор.']) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.getByText('Проверено 28.11.2026 · пп. 1–2')).toBeTruthy();
    expect(screen.getByText('Справочная информация, требования уточняйте в деканате.')).toBeTruthy();
    expect(screen.getByText('Положение и приказы')).toBeTruthy();
    expect(screen.getByText('Положение об отпусках')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Найти свою категорию' })).toBeNull();
  });

  it('пустые части не показываются; у матпомощи есть поиск категории', async () => {
    await show(<SituationScreen situationId="help" onOpen={onOpen} />);
    for (const empty of ['Что приложить', 'Сроки', 'Важно', 'Образцы и перечни']) expect(screen.queryByText(empty)).toBeNull();
    await press('Найти свою категорию');
    expect(onOpen).toHaveBeenLastCalledWith({ name: 'Aid' });
  });

  it('где список документов зависит от категории, кнопка поиска есть и прямо под ним', async () => {
    const aided = parsePack({ ...rawPack, situations: rawPack.situations.map((s) => (s.id === 'help' ? { ...s, attachments: ['Список зависит от категории'] } : s)) });
    await show(<SituationScreen situationId="help" onOpen={onOpen} />, true, aided);
    await fireEvent.press(within(screen.getByTestId('attachments')).getByRole('button', { name: 'Найти свою категорию' }));
    expect(onOpen).toHaveBeenLastCalledWith({ name: 'Aid' });
    expect(screen.getAllByRole('button', { name: 'Найти свою категорию' })).toHaveLength(2);
  });

  it('у «Деканата своего факультета» есть «На карте», когда кабинет известен', async () => {
    const show217 = jest.fn();
    await show(<SituationScreen situationId="leave" onOpen={onOpen} onShowDeanery={show217} />);
    await press('Показать деканат на карте');
    expect(show217).toHaveBeenCalledTimes(1);
  });

  it('кабинет неизвестен или идти не в свой деканат: кнопки нет', async () => {
    const unknown = await show(leave);
    expect(screen.queryByText('На карте')).toBeNull();
    await unknown.unmount();
    await show(<SituationScreen situationId="help" onOpen={onOpen} onShowDeanery={() => undefined} />);
    expect(screen.queryByText('На карте')).toBeNull();
  });

  it('отметка шага сохраняется и переживает перезапуск', async () => {
    await show(leave);
    const step = () => screen.getByRole('checkbox', { name: 'Получить заключение' });
    expect(step().props.accessibilityState.checked).toBe(false);
    await fireEvent.press(step());
    expect(step().props.accessibilityState.checked).toBe(true);
    expect(screen.getByRole('checkbox', { name: 'Сдать заявление' }).props.accessibilityState.checked).toBe(false);
    await waitFor(async () => expect(await env.app.getSetting('docChecks')).toContain('Получить заключение'));
    const again = createAppStore(services);
    await again.getState().boot();
    expect(again.getState().docChecks).toEqual({ leave: ['Получить заключение'] });
    await fireEvent.press(step());
    expect(store.getState().docChecks).toEqual({ leave: [] });
  });

  it('строка со сроком: до даты окончания подписана, после неё зачёркнута и сверху предупреждение', async () => {
    const social = <SituationScreen situationId="social" onOpen={onOpen} />;
    const view = await show(social);
    expect(screen.getByText('приказ № 1, действует до 31.12.2026')).toBeTruthy();
    expect(screen.queryByText('Срок действия истёк')).toBeNull();
    expect(styleOf('Надбавка 50 ₽ первому курсу').textDecorationLine).toBe('none');
    await view.unmount();

    jest.setSystemTime(new Date(2027, 0, 1, 9));
    await render(
      <StoreProvider store={store} services={services}>
        {social}
      </StoreProvider>,
    );
    expect(screen.getByText('Срок действия истёк')).toBeTruthy();
    expect(screen.getByText('Часть сведений действовала до 31.12.2026. Уточните в деканате.')).toBeTruthy();
    expect(styleOf('Надбавка 50 ₽ первому курсу').textDecorationLine).toBe('line-through');
    expect(styleOf('Назначают со дня подачи').textDecorationLine).toBe('none');
  });

  it('незнакомая ситуация не роняет приложение', async () => {
    await show(<SituationScreen situationId="нет такой" onOpen={onOpen} />);
    expect(screen.getByText('Ничего не нашлось')).toBeTruthy();
  });
});

describe('бланки', () => {
  it('все бланки, образцы и перечни по группам', async () => {
    await show(<FormsScreen />);
    for (const text of ['Бланки', 'Образцы', 'Перечни', 'Заявление на отпуск', 'Заявление на помощь', 'Образец справки', 'Перечень документов на помощь']) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText('Положение об отпусках')).toBeNull();
  });

  it('«Открыть» и «Поделиться» передают этот файл телефону', async () => {
    await show(<SituationScreen situationId="help" onOpen={onOpen} />);
    await press('Открыть: Заявление на помощь');
    await press('Поделиться: Заявление на помощь');
    await waitFor(() => expect(calls).toEqual(['open form-aid', 'share form-aid']));
    expect(screen.queryByText(/Не получилось|нет программы/)).toBeNull();
  });

  it('нечем открыть PDF или файл не отдался: об этом сказано', async () => {
    await show(<SituationScreen situationId="help" onOpen={onOpen} />);
    viewer = 'NO_VIEWER';
    await press('Открыть: Заявление на помощь');
    await waitFor(() => expect(screen.getByText('На телефоне нет программы для PDF.')).toBeTruthy());
    viewer = 'BROKEN';
    await press('Открыть: Заявление на помощь');
    await waitFor(() => expect(screen.getByText('Не получилось открыть файл. Попробуйте ещё раз.')).toBeTruthy());
    expect(screen.queryByText('На телефоне нет программы для PDF.')).toBeNull();
    viewer = 'OPENED';
    await press('Поделиться: Заявление на помощь');
    await waitFor(() => expect(screen.queryByText(/Не получилось/)).toBeNull());
  });
});

describe('матпомощь: подпись категорий', () => {
  it('над кнопками «I, II, III» сказано, что это категория', async () => {
    await show(<AidScreen />);
    expect(screen.getByText('Категория')).toBeTruthy();
  });
});

describe('матпомощь: поиск своей категории', () => {
  it('по словам и категории; выбранная строка показывает документы', async () => {
    await show(<AidScreen />);
    expect(screen.getByText('Доноры')).toBeTruthy();
    expect(screen.queryByText('• Справка о донорстве')).toBeNull();
    await press('Доноры, категория III');
    expect(screen.getByText('• Справка о донорстве')).toBeTruthy();
    await press('Доноры, категория III');
    expect(screen.queryByText('• Справка о донорстве')).toBeNull();

    await press('I');
    expect(screen.queryByText('Доноры')).toBeNull();
    expect(screen.getByText('Студенты, потерявшие родителя')).toBeTruthy();
    await press('Все');
    await fireEvent.changeText(screen.getByTestId('aid-search'), 'донор');
    expect(screen.getByText('Доноры')).toBeTruthy();
    expect(screen.queryByText('Студенты, потерявшие родителя')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('aid-search'), 'космонавт');
    expect(screen.getByText('Ничего не нашлось')).toBeTruthy();
  });
});

describe('матпомощь: одинаковые строки', () => {
  // в настоящем пакете одна формулировка стоит в двух категориях с разными документами
  it('раскрывается только нажатая строка', async () => {
    const twice = { ...pack, aidRows: [{ category: 'II', who: 'Трудное положение', documents: ['Справка'] }, { category: 'III', who: 'Трудное положение', documents: ['Ходатайство'] }] };
    env = await createEnv();
    services = { app: env.app, datasets: env.datasets, sync: env.service, now: () => new Date(), documents: { pack: twice, files } };
    store = createAppStore(services);
    await store.getState().boot();
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await render(
      <StoreProvider store={store} services={services}>
        <AidScreen />
      </StoreProvider>,
    );
    await press('Трудное положение, категория III');
    expect(screen.getByText('• Ходатайство')).toBeTruthy();
    expect(screen.queryByText('• Справка')).toBeNull();
    expect(errors.mock.calls.filter(([message]) => String(message).includes('same key'))).toEqual([]);
    errors.mockRestore();
  });
});

describe('документы с сайта вуза', () => {
  const doc = pack.documents.find((d) => d.id === 'reg-leave')!;
  const name = (action: string) => `${action}: ${doc.title}`;
  const row = <DocumentRow doc={doc} />;
  const said = (text: string) => waitFor(() => expect(screen.getByText(text)).toBeTruthy());

  it('до скачивания показан размер; «Открыть» скачивает и открывает, потом документ на телефоне', async () => {
    await show(row);
    expect(screen.getByText('Скачается с vsuet.ru: 0,3 МБ')).toBeTruthy();
    expect(screen.queryByRole('button', { name: name('Скачать заново') })).toBeNull();
    await press(name('Открыть'));
    await said('Сохранён на телефоне');
    expect(calls).toEqual(['download reg-leave', 'open reg-leave']);
    expect(button(name('Скачать заново'))).toBeTruthy();
  });

  it('«Поделиться» тоже сначала скачивает', async () => {
    await show(row);
    await press(name('Поделиться'));
    await waitFor(() => expect(calls).toEqual(['download reg-leave', 'share reg-leave']));
  });

  it('сохранённый открывается без загрузки и без сети; «Скачать заново» только скачивает', async () => {
    onPhone.add('reg-leave');
    site = 'OFFLINE';
    await show(row);
    expect(screen.getByText('Сохранён на телефоне')).toBeTruthy();
    await press(name('Открыть'));
    await waitFor(() => expect(calls).toEqual(['open reg-leave']));
    site = 'OK';
    await press(name('Скачать заново'));
    await waitFor(() => expect(calls).toEqual(['open reg-leave', 'download reg-leave']));
  });

  it.each([
    ['OFFLINE', false, 'Нужен интернет, чтобы скачать в первый раз.'],
    ['BROKEN', false, 'Не получилось скачать документ. Попробуйте позже.'],
    ['OFFLINE', true, 'Нет соединения. Прежняя копия сохранена.'],
    ['BROKEN', true, 'Не получилось скачать документ. Прежняя копия сохранена.'],
    ['SLOW', false, 'Сайт отвечает слишком долго. Попробуйте позже.'],
    ['SLOW', true, 'Сайт отвечает слишком долго. Прежняя копия сохранена.'],
  ] as const)('сайт: %s, копия есть: %s', async (answer, had, message) => {
    if (had) onPhone.add('reg-leave');
    site = answer;
    await show(row);
    await press(name(had ? 'Скачать заново' : 'Открыть'));
    await said(message);
    expect(calls).toEqual(['download reg-leave']);
  });

  it('пока идёт загрузка, об этом сказано и кнопки недоступны', async () => {
    let finish = () => undefined as void;
    gate = new Promise<void>((resolve) => (finish = resolve));
    await show(row);
    await press(name('Открыть'));
    expect(screen.getByText('Скачиваю…')).toBeTruthy();
    expect(button(name('Открыть')).props.accessibilityState.disabled).toBe(true);
    expect(button(name('Поделиться')).props.accessibilityState.disabled).toBe(true);
    await act(async () => finish());
    await said('Сохранён на телефоне');
  });

  it('«Отмена» есть только пока идёт загрузка; после неё всё как до нажатия, без сообщения об ошибке', async () => {
    let finish = () => undefined as void;
    gate = new Promise<void>((resolve) => (finish = resolve));
    await show(row);
    expect(screen.queryByRole('button', { name: name('Отменить скачивание') })).toBeNull();
    await press(name('Открыть'));
    await press(name('Отменить скачивание'));
    await act(async () => finish());
    await said('Скачается с vsuet.ru: 0,3 МБ');
    expect(calls).toEqual(['download reg-leave', 'cancel reg-leave']);
    expect(screen.queryByRole('button', { name: name('Отменить скачивание') })).toBeNull();
    expect(screen.queryByText(/Не получилось|Нужен интернет|слишком долго/)).toBeNull();
    expect(button(name('Открыть')).props.accessibilityState.disabled).toBe(false);
  });

  it('ушли с экрана во время загрузки: программа просмотра не выскакивает, а копия сохраняется', async () => {
    let finish = () => undefined as void;
    gate = new Promise<void>((resolve) => (finish = resolve));
    const view = await show(row);
    await press(name('Открыть'));
    await view.unmount();
    await act(async () => finish());
    expect(calls).toEqual(['download reg-leave']);
    expect(onPhone.has('reg-leave')).toBe(true);
  });

  it('переключились на другой экран во время загрузки: тоже не открывается; по возвращении видно, что документ на телефоне', async () => {
    let focused = true;
    let back = () => undefined as void;
    const navigation = { isFocused: () => focused, addListener: (_event: string, listener: () => void) => ((back = listener), () => undefined) };
    let finish = () => undefined as void;
    gate = new Promise<void>((resolve) => (finish = resolve));
    await show(<NavigationContext.Provider value={navigation as never}>{row}</NavigationContext.Provider>);
    await press(name('Открыть'));
    focused = false;
    await act(async () => finish());
    expect(calls).toEqual(['download reg-leave']);
    await act(async () => back());
    expect(screen.getByText('Сохранён на телефоне')).toBeTruthy();
  });

  it('у бланка из приложения ни размера, ни повторной загрузки', async () => {
    await show(<FormsScreen />);
    expect(screen.queryByText(/vsuet\.ru|на телефоне/)).toBeNull();
    expect(screen.queryAllByRole('button', { name: /Скачать заново/ })).toEqual([]);
  });

  it('ситуация показывает свои приказы; на главном экране есть «Положения и приказы»', async () => {
    const view = await show(<SituationScreen situationId="social" onOpen={onOpen} />);
    expect(screen.getByText('Приказ о выплатах')).toBeTruthy();
    expect(screen.getByText('Скачается с vsuet.ru: 7,1 МБ')).toBeTruthy();
    await view.unmount();
    await render(
      <StoreProvider store={store} services={services}>
        <DocumentsScreen onOpen={onOpen} />
      </StoreProvider>,
    );
    await press('Положения и приказы');
    expect(onOpen).toHaveBeenLastCalledWith({ name: 'Library' });
  });

  it('«Положения и приказы»: три группы', async () => {
    await show(<LibraryScreen />);
    for (const text of ['Положения', 'Приказы и цены', 'График учебного процесса', 'Положение об отпусках', 'Приказ о выплатах', 'График учёбы']) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText('Заявление на отпуск')).toBeNull();
  });
});


// В браузере файл вуза открывается прямо по адресу: Safari не даёт открыть окно после ожидания загрузки (это не нажатие),
// поэтому «Открыть» не должно скачивать файл перед открытием.
describe('документ с сайта в браузере', () => {
  const inBrowser = { ...files, needsDownloadToOpen: false as const };
  const remote = () => pack.documents.find((d) => d.id === 'reg-leave')!;
  const row = () => <DocumentRow doc={remote()} />;

  it('«Открыть» открывает сразу, без скачивания', async () => {
    await show(row(), true, pack, inBrowser);
    await press(`Открыть: ${remote().title}`);
    expect(calls).toEqual(['open reg-leave']);
  });

  it('«Поделиться» тоже не скачивает файл заранее', async () => {
    await show(row(), true, pack, inBrowser);
    await press(`Поделиться: ${remote().title}`);
    expect(calls).toEqual(['share reg-leave']);
  });

  it('пока копии нет, говорится, что файл откроется с сайта, а сохранить на телефон можно отдельной кнопкой', async () => {
    await show(row(), true, pack, inBrowser);
    expect(screen.getByText(/^Откроется с сайта вуза: /)).toBeTruthy();
    expect(screen.queryByText(/Скачается/)).toBeNull();
    await press(`Сохранить на телефон: ${remote().title}`);
    expect(calls).toEqual(['download reg-leave']);
    await waitFor(() => expect(screen.getByText('Сохранён на телефоне')).toBeTruthy());
    expect(screen.queryByRole('button', { name: `Сохранить на телефон: ${remote().title}` })).toBeNull();
    expect(button(`Скачать заново: ${remote().title}`)).toBeTruthy();
  });

  it('без интернета и без копии сказано, что нужен интернет', async () => {
    const offline = { ...inBrowser, async open() { throw new OfflineError('нет сети'); } } as unknown as typeof files;
    await show(row(), true, pack, offline);
    await press(`Открыть: ${remote().title}`);
    await waitFor(() => expect(screen.getByText('Нужен интернет, чтобы открыть этот документ: на устройстве его копии нет.')).toBeTruthy());
  });

  it('на телефоне всё по-прежнему: сначала скачивается, потом открывается', async () => {
    await show(row());
    await press(`Открыть: ${remote().title}`);
    await waitFor(() => expect(calls).toEqual(['download reg-leave', 'open reg-leave']));
    expect(screen.queryByText(/Сохранить на телефон/)).toBeNull();
  });
});
