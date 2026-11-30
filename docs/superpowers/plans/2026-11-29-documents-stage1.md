# Вкладка «Документы», этап 1. План

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (исполняется в этой же сессии: владелец ответил «Да, строим» на
> запись дизайна). Шаги отмечаются галочками.

**Goal:** вкладка «Документы» без интернета (ситуации, поиск, матпомощь, бланки, сроки) и «Настройки» за шестерёнкой.

**Architecture:** инструмент `tools/documents/import.py` переносит пакет с поправками в негитовые каталоги и собирает модуль с данными;
экраны получают пакет и работу с файлами через `Services.documents`, поэтому проверки идут на выдуманном пакете.

**Tech Stack:** React Native (Expo), TypeScript, React Navigation, `expo-sharing`, `expo-intent-launcher`, Jest, Python 3 (инструмент).

**Spec:** `docs/superpowers/specs/2026-11-29-documents-design.md`, этап 1.

## Global Constraints

- Пакет, поправки и всё собранное из них не входят в git: `mobile/assets/documents/`, `mobile/src/documents/generated/`,
  `mobile/tools/documents/corrections.json`. Проверять `git check-ignore`.
- Новые пакеты только `expo-sharing` и `expo-intent-launcher` (58.0.x). Сети на этом этапе нет.
- Действия это небольшие настоящие кнопки; весь текст через `features/common/text.tsx`; все темы действуют.
- Без коммитов, без APK на рабочий стол.

## Review Focus

1. Срок суммы истёк: предупреждение сверху и зачёркнутая строка (задача 3).
2. В новом пакете изменилась исправляемая строка: инструмент останавливается с сообщением, а не молча пропускает (задача 1).
3. На телефоне нечем открыть PDF или файл не отдался: сообщение (задача 3).
4. Сборка без пакета или пустой раздел: вкладка не падает и объясняет (задача 3).
5. Крупный шрифт телефона: подписи вкладок не обрезаны (задача 5, эмулятор).

---

### Task 1: пакеты и перенос данных

**Files:** Create `mobile/tools/documents/import.py`, `test_import.py`, `README.md`, `corrections.json` (не в git); Modify `.gitignore` (mobile).

**Interfaces (Produces):** `python3 tools/documents/import.py <пакет.zip|папка> [--corrections F] [--assets DIR] [--module F]`.
Пишет `<assets>/files/…` только для типов `form`, `reference`, `sample` и модуль `src/documents/generated/pack.ts`:
`export const PACK_DATA: unknown` (манифест с поправками, плюс `verified`, `featured`) и `export const PACK_FILES: Record<string, number>`
(`require` по пути `file`). Поправка: `{ situation, field: 'summary' | 'notes' | 'deadlines', match, replace }`, где `replace` строка
(для `summary`) или список `{ text, validUntil?, source? }`.

- [x] Тесты (`python3 tools/documents/test_import.py`): переносятся только три типа; поправка заменяет строку и сохраняет соседей;
  не найденная `match` и неизвестная ситуация: выход с кодом 1 и названием ситуации, ничего не записано; несовпавший хэш файла: выход 1;
  путь файла с `..`: выход 1.
- [x] Увидеть падение; реализовать; увидеть проход.
- [x] `npx expo install expo-sharing expo-intent-launcher`; в `package.json` добавились только они. Перенести настоящий пакет;
  `git check-ignore` на трёх путях.

### Task 2: разбор, поиск, сроки

**Files:** Create `mobile/src/domain/documents.ts`; Test `mobile/tests/documents.test.ts`, `mobile/tests/support/documents.ts` (выдуманный пакет).

**Interfaces (Produces):** `DocumentType`, `PackDocument { id; type; title; file; sizeBytes; note? }`, `Line { text; validUntil?; source? }`,
`Situation { id; categoryId; title; summary; submitTo: string | null; formIds; attachments: string[]; steps: string[]; deadlines: Line[]; notes: Line[]; relatedDocumentIds; sourceRef; keywords }`,
`AidRow { category; who; documents: string[] }`, `DocumentPack { verified; featured; categories; situations; documents; aidRows; aidFormId }`;
`parsePack(raw: unknown): DocumentPack`, `bundledDocuments(pack, ids?): PackDocument[]`,
`searchPack(pack, query): { situations; documents }`, `expiredUntil(situation, today): string | null`,
`yearEnd(pack): string` (`verified` с сентября: 31.08 следующего года, иначе этого), `studyYear(pack): string` («2026–2027»),
`findAid(rows, query, category: 'I' | 'II' | 'III' | null): AidRow[]`.

- [x] Тесты: строки и объекты в `notes`; поиск без регистра и «ё/е», все слова запроса в любом порядке, по ключевым словам; в документах
  только внутри приложения; `expiredUntil` в день окончания ещё нет, на следующий да; `yearEnd`; матпомощь по тексту и категории
  («I, II, III» входит в каждую); настоящий пакет, если он перенесён: «академ», «общага», «бюджет», «сессия» находят ситуации, ссылки
  на документы существуют, `featured` существуют.
- [x] Увидеть падение; реализовать; увидеть проход.

### Task 3: состояние и экраны

**Files:** Create `mobile/src/storage/documentFiles.ts`, `mobile/src/features/documents/{DocumentsScreen,CategoryScreen,SituationScreen,FormsScreen,AidScreen,DocumentRow}.tsx`;
Modify `state/store.ts`; Test `mobile/tests/documentScreens.test.tsx`.

**Interfaces:** `DocumentFiles { open(doc): Promise<'OPENED' | 'NO_VIEWER'>; share(doc): Promise<void> }`;
`Services.documents?: { pack: DocumentPack; files: DocumentFiles }`; store `docChecks: Record<string, string[]>`,
`toggleStep(situationId, step)` (ключ настроек `docChecks`);
`type DocRoute = { name: 'Category' | 'Situation'; id: string } | { name: 'Forms' | 'Aid' }`; экраны получают `onOpen(route: DocRoute)`.

**Тексты:** «Что нужно сделать?», «Частое», «Разделы», «Все бланки», «Куда идти», «Что сделать», «Что приложить», «Сроки», «Важно»,
«Бланк», «Образцы и перечни», «Открыть», «Поделиться», «Найти свою категорию», «Проверено 28.11.2026 · …»,
«Справочная информация, требования уточняйте в деканате.», «Срок действия истёк», «Часть сведений действовала до 31.12.2026. Уточните в деканате.»,
«Данные 2026–2027 учебного года. Суммы и сроки могли измениться.», «действует до 31.12.2026», «Ничего не нашлось»,
«На телефоне нет программы для PDF.», «Не получилось открыть файл. Попробуйте ещё раз.», «Документы не добавлены в эту сборку.»

- [x] Тесты: главный экран (частое, разделы с числом, поиск, пусто); раздел; ситуация (пустые части не показаны, отметка шага
  сохраняется и переживает перезапуск, предупреждение у документа, подвал); сроки (до и после даты; общий баннер после конца года);
  «Открыть» и «Поделиться» вызывают службу, `NO_VIEWER` и ошибка дают сообщения; матпомощь: поиск, категории, документы выбранной
  строки; без пакета сообщение.
- [x] Увидеть падение; реализовать; увидеть проход.

### Task 4: вкладки и шестерёнка

**Files:** Create `mobile/src/features/common/GearButton.tsx`; Modify `app/AppRoot.tsx`; Test `tests/appRoot.test.tsx`.

**Interfaces:** корневой стек: `Tabs`, `GroupPicker`, `Settings`, `DocCategory`, `Situation`, `Forms`, `Aid`; вкладки `Today`,
`Schedule`, `Map`, `Documents`; у каждой в заголовке справа кнопка с `accessibilityLabel` «Настройки»; подписи вкладок с
`maxFontSizeMultiplier={1.15}` в одну строку.

- [x] Тесты: вкладки «День», «Неделя», «Карта», «Документы», вкладки «Настройки» нет; шестерёнка открывает настройки; с «Документов»
  открываются раздел и ситуация; у подписей вкладок ограничен рост шрифта.
- [x] Увидеть падение; реализовать; увидеть проход.

### Task 5: файлы на телефоне и проверка

**Files:** Create `mobile/src/storage/expoDocuments.ts`; Modify `app/createServices.ts`, `mobile/README.md`.

- [x] `expoDocuments(files: Record<string, number>): DocumentFiles`: файл из сборки копируется в кэш под названием документа; «Открыть»
  через `ACTION_VIEW` с `content://` и правом чтения; «Поделиться» через `expo-sharing`.
- [x] `npx tsc --noEmit`, все тесты. `expo prebuild`, release, эмулятор: все экраны, открытие и отправка бланка, перезапуск сохраняет
  отметки, крупный шрифт (потом вернуть), одна особая тема, разрешения приложения не изменились.
- [x] `README.md`, статус spec, память проекта.

## Отклонения от плана

- `expo install` не прошёл из-за сети: пакеты поставлены `npm` с версиями из `expo/bundledNativeModules.json`; заодно обновился
  служебный `@expo/config-plugins`.
- Запуск программы просмотра ждётся не дольше 0,7 с: полный ответ приходит только после её закрытия.
- Черта активной вкладки в «Тетради» стала рамкой: подчёркивание текста Android обрезал при крупном шрифте.
- Строки матпомощи различаются самой строкой, а не текстом: в пакете есть две одинаковые формулировки из разных категорий.
- Без коммитов и без отдельного рецензента (нельзя без просьбы владельца): самопроверка.
