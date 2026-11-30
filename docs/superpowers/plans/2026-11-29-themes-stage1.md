# Темы, этап 1: основа, четыре цвета и «Тетрадь». План

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (исполняется в этой же сессии). Шаги отмечаются галочками.

**Goal:** выбор оформления в настройках: режим и один из четырёх цветов или особая тема «Тетрадь в клетку».

**Architecture:** выбор (`Appearance`) хранится в настройках приложения; из него и системной темы `buildTheme` делает один набор значений
`Theme`, который экраны получают через контекст (без контекста: обычная тема по телефону). Весь текст идёт через общий `Text`, фон экрана
через общий `Screen`.

**Tech Stack:** React Native (Expo), TypeScript, react-native-svg, expo-font, `@expo-google-fonts/*`, Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-29-themes-design.md`, этап 1.

## Global Constraints

- Внешний вид «Тетради» по `docs/superpowers/mockups/2026-11-29-themes.png` без изменений; шрифт Neucha.
- Контраст текста на карточках и кнопках не ниже 4,5 в каждой теме.
- Цвета типов занятий сохраняют смысл; план этажей (`plan/appearance.ts`, `FloorDrawing`) не меняется.
- Шрифт не загрузился: обычный шрифт телефона.
- Особая тема не стирает выбранные режим и цвет.
- Загрузки из npm только из списка spec. Без коммитов и без APK на рабочем столе.

## Review Focus

1. В настройках лежит испорченное или незнакомое значение (тема из будущей версии): обычное оформление, без падения (задача 1).
2. Шрифт не загрузился: приложение работает обычным шрифтом (задача 1).
3. Телефон переключил светлую и тёмную тему: «Как в телефоне» следует за ним, закреплённый режим нет (задача 1).
4. При особой теме нажали цвет или режим: обычное оформление с запомненными значениями (задача 3).
5. Крупный системный шрифт: плитки и кнопки выбора переносятся, а не обрезаются (задача 5, эмулятор).

---

### Task 1: выбор оформления и сборка темы

**Files:** Create `src/domain/appearance.ts`; Modify `src/features/common/theme.ts`, `src/state/store.ts`; Test `tests/themes.test.ts`.

**Interfaces (Produces):**
- `type Mode = 'system' | 'light' | 'dark'`, `type Accent = 'blue' | 'green' | 'violet' | 'orange'`, `type SpecialTheme = 'notebook'`
- `interface Appearance { mode: Mode; accent: Accent; special: SpecialTheme | null }`, `DEFAULT_APPEARANCE`, `parseAppearance(raw: string | null): Appearance`
- `Theme` получает `dark: boolean`, `font: { family: string; scale: number } | null`, `backdrop: 'plain' | 'grid'`, `gutter: number`,
  `radius: { card: number; button: number }`, `soft: { background: string; ink: string }` (небольшие кнопки), `outlined: boolean`
- `buildTheme(appearance, scheme: 'light' | 'dark', fontsReady: boolean): Theme`; `<ThemeProvider appearance fontsReady>`; `useTheme()`
- store: `appearance`, `setAppearance(change: Partial<Appearance>): Promise<void>`, ключ настроек `appearance` (JSON)

- [x] Тесты: разбор (пусто, мусор, незнакомые значения по каждому полю); `system` следует за телефоном, `dark` нет; четыре разных `primary`;
  «Тетрадь» одинакова при любых режиме и цвете; `fontsReady=false` даёт `font === null`; контраст во всех темах (text, muted, secondary,
  kinds.ink, primary на card; onPrimary на primary; soft.ink на soft.background); `boot` читает сохранённое, `setAppearance` сохраняет.
- [x] Увидеть падение; реализовать; увидеть проход.

### Task 2: текст, фон и форма из темы

**Files:** Create `src/features/common/text.tsx` (`Text`, `TextInput`), `src/features/common/Screen.tsx`; Modify `components.tsx` и все файлы с
`<Text`/`<TextInput` в `src/features`, `app/AppRoot.tsx`, `App.tsx` не трогать; Test `tests/themeScreens.test.tsx`.

**Interfaces:** Consumes `useTheme`. Produces `Text`, `TextInput` (добавляют `fontFamily`, умножают `fontSize` и `lineHeight` на `font.scale`);
`<Screen margin?: boolean style?>` (фон темы, для `grid` слой `testID="backdrop-grid"`, `margin` добавляет `theme.gutter` слева).

- [x] Тесты: `Text` в «Тетради» получает `Neucha_400Regular` и больший кегль, без шрифта ничего не добавляет; ни один файл `src/features` и
  `src/app`, кроме `text.tsx`, не берёт `Text`/`TextInput` из `react-native`; `Screen` рисует клетку только в «Тетради».
- [x] Увидеть падение; реализовать; увидеть проход. `Card`, `Button`, `SmallButton`, `Segmented` берут радиусы и вид из темы.
- [x] `AppRoot`: `ThemeProvider` из store, `useFonts`, тема навигации по `theme.dark` (не по цвету фона), заголовки, нижние вкладки
  (в «Тетради» подчёркнутая активная), `StatusBar`.

### Task 3: карточка «Оформление»

**Files:** Create `src/features/settings/AppearanceCard.tsx`; Modify `SettingsScreen.tsx` (после карточки группы); Test `tests/themeScreens.test.tsx`.

- [x] Тесты: «Оформление», «Как в телефоне», «Светлое», «Тёмное», кнопки цветов с подписями «Синий», «Зелёный», «Фиолетовый», «Оранжевый»,
  плитка «Тетрадь»; нажатия меняют `store.appearance` и сохраняются; при «Тетради» ни один режим и цвет не отмечен; нажатие цвета
  выключает «Тетрадь», режим помнится.
- [x] Увидеть падение; реализовать; увидеть проход.

### Task 4: пакеты

- [x] `npx expo install expo-font @expo-google-fonts/neucha@0.4.1 @expo-google-fonts/pangolin@0.4.1 @expo-google-fonts/pt-mono@0.4.1 @expo-google-fonts/rubik@0.4.2`
  (выполняется первым; в сборку этапа 1 попадает только Neucha). Проверить, что в `package.json` добавились только они.

### Task 5: проверка

- [x] `npx tsc --noEmit`, все тесты. Сборка (`expo prebuild`, release), эмулятор: все вкладки в четырёх цветах (выборочно), тёмный режим,
  «Тетрадь», выбор группы, перезапуск сохраняет тему, крупный шрифт телефона (потом вернуть), карта не изменилась.
- [x] `mobile/README.md`, статус spec.
