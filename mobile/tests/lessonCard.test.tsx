import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { LessonCard } from '../src/features/common/LessonCard';
import { PlanContext } from '../src/features/common/PlanContext';
import { ACTIVE_PLAN } from '../src/plan/activePlan';
import { themes, ThemeProvider } from '../src/features/common/theme';
import { DEFAULT_APPEARANCE } from '../src/domain/appearance';
import type { DayLesson } from '../src/domain/schedule';
import type { EntryRow } from '../src/storage/datasetRepo';

const lesson = (over: Partial<EntryRow> = {}): DayLesson => ({
  weekUncertain: false,
  entry: {
    id: 'x', groupId: 'uits/У-251', subject: 'Теоретическая механика', lessonType: 'LECTURE', rawLessonType: 'л.', teacher: 'Давыдов О.Ю.', classroom: '329',
    dayOfWeek: 2, specificDate: null, startTime: '11:50', endTime: '13:25', weekType: 'EVERY_WEEK', subgroupNumber: null, sourceId: 'uits', originalText: null,
    ...over,
  },
});
const show = (over: Partial<EntryRow> = {}) => render(<LessonCard lesson={lesson(over)} showSubgroup />);
const styleOf = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

/** Контраст двух цветов «#RRGGBB» по WCAG. */
function contrast(a: string, b: string): number {
  const luminance = (c: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('карточка занятия: полоса и тип цветом, без плашек', () => {
  it.each([
    ['LECTURE', 'Лекция'],
    ['PRACTICE', 'Практика'],
    ['LAB', 'Лабораторная'],
    ['EXAM', 'Экзамен'],
    ['CREDIT', 'Зачёт'],
  ] as const)('%s: полоса слева и подпись типа одного рода цвета', async (lessonType, label) => {
    await show({ lessonType });
    expect(styleOf(screen.getByTestId('type-bar')).backgroundColor).toBe(themes.light.kinds[lessonType].bar);
    const style = styleOf(screen.getByText(label));
    expect(style.color).toBe(themes.light.kinds[lessonType].ink);
    expect(style.fontWeight).toBe('700');
    expect(style.backgroundColor).toBeUndefined();
    expect(style.borderWidth).toBeUndefined();
  });

  it('у разных типов разные полосы; без типа полоса серая и подписи нет', async () => {
    const bars = Object.values(themes.light.kinds).map((k) => k.bar);
    expect(new Set(bars).size).toBe(bars.length);
    await show({ lessonType: 'OTHER', rawLessonType: null });
    expect(styleOf(screen.getByTestId('type-bar')).backgroundColor).toBe(themes.light.kinds.OTHER.bar);
    expect(screen.queryByTestId('lesson-meta')).toBeNull();
  });

  it('неделя и подгруппа идут за типом простым текстом, подгруппа не разрывается', async () => {
    await show({ weekType: 'NUMERATOR', subgroupNumber: 1 });
    expect(screen.getByTestId('lesson-meta')).toHaveTextContent('Лекция · только по числителю · 1 подгруппа', { normalizer: (s: string) => s });
  });

  it('занятие только по знаменателю сказано словами', async () => {
    await show({ weekType: 'DENOMINATOR' });
    expect(screen.getByText(/только по знаменателю/)).toBeTruthy();
  });

  it('без кабинета так и написано', async () => {
    await show({ classroom: null });
    expect(screen.getByText('аудитория не указана · Давыдов О.Ю.')).toBeTruthy();
  });

  it('без кабинета и преподавателя остаётся только пометка о кабинете', async () => {
    await show({ classroom: null, teacher: null });
    expect(screen.getByText('аудитория не указана')).toBeTruthy();
  });

  it('название стоит выше типа, время окончания темнее обычного серого', async () => {
    await show();
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('Теоретическая механика')).toBeLessThan(tree.indexOf('Лекция'));
    expect(styleOf(screen.getByText('13:25')).color).toBe(themes.light.secondary);
    expect(contrast(themes.light.secondary, themes.light.card)).toBeGreaterThan(contrast(themes.light.muted, themes.light.card));
  });

  it('подписи типов читаются в светлой и тёмной теме (контраст не ниже 4,5)', () => {
    for (const theme of Object.values(themes)) {
      for (const kind of Object.values(theme.kinds)) expect(contrast(kind.ink, theme.card)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.secondary, theme.card)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('название рядом с карандашом', () => {
  // отступ на самом тексте давал пустую строку под названием при крупном шрифте
  it('отступ у обёртки, а не у текста', async () => {
    await render(<LessonCard lesson={{ entry: { id: 'x', groupId: 'uits/У-251', subject: 'Философия', lessonType: 'PRACTICE', rawLessonType: 'пр.', teacher: null, classroom: null, dayOfWeek: 1, specificDate: null, startTime: '09:45', endTime: '11:20', weekType: 'EVERY_WEEK', subgroupNumber: null, sourceId: 'uits', originalText: null }, weekUncertain: false }} showSubgroup note={{ text: '', onPress: () => undefined }} />);
    expect((StyleSheet.flatten(screen.getByText('Философия').props.style) as { paddingRight?: number }).paddingRight).toBeUndefined();
    expect((StyleSheet.flatten(screen.getByTestId('lesson-subject').props.style) as { paddingRight?: number }).paddingRight).toBe(36);
  });
});

describe('прошедшая пара', () => {
  const opacity = () => (StyleSheet.flatten(screen.getByTestId('lesson-card').props.style) as { opacity?: number }).opacity;

  // в тёмных темах приглушённый текст читался с трудом
  it.each([['light', 0.55], ['dark', 0.75]] as const)('вид %s: приглушена на %s', async (mode, value) => {
    await render(
      <ThemeProvider appearance={{ ...DEFAULT_APPEARANCE, mode }} fontsReady>
        <LessonCard lesson={lesson()} phase="PAST" showSubgroup />
      </ThemeProvider>,
    );
    expect(opacity()).toBe(value);
  });

  it('предмет колледжа показан обычными буквами', async () => {
    await render(<LessonCard lesson={lesson({ groupId: 'fspo/ИСП-256', subject: 'ЭЛЕМЕНТЫ ВЫСШЕЙ МАТЕМАТИКИ' })} showSubgroup />);
    expect(screen.getByText('Элементы высшей математики')).toBeTruthy();
  });
});

describe('аудитория, которой нет на плане', () => {
  const known = ACTIVE_PLAN.buildings[0].floors.flatMap((f) => f.rooms).find((r) => /^\d{3}$/.test(r.ref))!.ref;
  const card = (classroom: string | null, groupId = 'uits/У-251', opener = true) =>
    render(
      <PlanContext.Provider value={opener ? { openPlan: () => undefined } : null}>
        <LessonCard lesson={lesson({ classroom, groupId })} showSubgroup />
      </PlanContext.Provider>,
    );
  const unknown = () => screen.queryByText('Расположение неизвестно') !== null;
  const mapButton = () => screen.queryByRole('button', { name: 'Показать на карте' }) !== null;

  // «6-31», «5-25»: кнопки не было совсем, и студент не понимал почему
  it.each(['6-31', '999', '5-25, 6-13а'])('%s: кнопки нет, сказано, что расположение неизвестно', async (classroom) => {
    await card(classroom);
    expect([unknown(), mapButton()]).toEqual([true, false]);
  });

  it('если на плане есть хоть одна из аудиторий пары, остаётся только кнопка', async () => {
    await card(`999, ${known}`);
    expect([unknown(), mapButton()]).toEqual([false, true]);
  });

  it.each([[null, 'uits/У-251'], ['спорт.зал', 'uits/У-251'], ['Общ. 2', 'fspo/ИСП-256']])('%s (%s): это не номер аудитории корпуса, приписки нет', async (classroom, groupId) => {
    await card(classroom, groupId);
    expect(unknown()).toBe(false);
  });

  it('без плана (расписание вне приложения) приписки нет', async () => {
    await card('999', 'uits/У-251', false);
    expect(unknown()).toBe(false);
  });
});
