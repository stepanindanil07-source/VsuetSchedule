# Заметки к парам. План

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (исполняется в этой же сессии: владелец ответил «Да, строим» на
> «составлю короткий план и начну»). Шаги отмечаются галочками.

**Goal:** заметка на конкретной паре, поставленная «на эту» или «на следующую».

**Architecture:** вся логика привязки это чистые функции (`domain/notes.ts`); список заметок лежит одной записью настроек `app.db` и
держится в store; экраны «День» и «Неделя» берут из общего хука `useLessonNotes` заметки дня и окно редактирования.

**Tech Stack:** React Native (Expo), TypeScript, Zustand, react-native-svg, Jest + Testing Library. Новых пакетов нет.

**Spec:** `docs/superpowers/specs/2026-11-29-notes-design.md`

## Global Constraints

- Заметки хранятся на телефоне (`user_settings`, ключ `notes`); версия схемы базы не меняется; в «Отправить отчёт» они не попадают.
- Действия это небольшие настоящие кнопки (`SmallButton`, зона нажатия не меньше 44 точек), не кликабельный текст.
- Весь текст через `features/common/text.tsx`; цвета из темы; контраст не ниже 4,5. План этажей не меняется.
- В расписании преподавателя заметок нет.
- Без коммитов, без APK на рабочий стол.

## Review Focus

1. После обновления расписания пара исчезла или переехала: заметка видна вверху того дня с «Пара изменилась в расписании» (задачи 1, 3).
2. Две пары одного предмета в одно время у разных преподавателей: заметка на своей (задача 1).
3. Запись в базу не удалась: сообщение, окно открыто, набранный текст на месте (задача 2).
4. «Следующая» с давно прошедшей или первой половины сдвоенной пары: не в прошлое и не в тот же день (задача 1).
5. Клавиатура на телефоне не закрывает поле и кнопки окна (задача 4, эмулятор).

---

### Task 1: привязка и хранение

**Files:** Create `src/domain/notes.ts`; Modify `src/state/store.ts`; Test `tests/notes.test.ts`.

**Interfaces (Produces):**
- `interface NoteTarget { groupId: string; date: string; subject: string; lessonType: string; rawLessonType: string | null; startTime: string; subgroup: number | null; teacher: string | null }`
- `interface LessonNote extends NoteTarget { id: string; text: string }`
- `parseNotes(raw: string | null): LessonNote[]`
- `targetOf(entry: EntryRow, date: string): NoteTarget`
- `notesForDay(notes, groupId: string, date: string, dayLessons: readonly DayLesson[]): { byEntry: Map<string, LessonNote[]>; changed: LessonNote[] }`
  (`dayLessons` без отбора по подгруппе)
- `joinedText(notes: readonly LessonNote[]): string` (тексты через перевод строки)
- `hasStarted(target: { date: string; startTime: string }, today: string, minutes: number): boolean`
- `nextSameLesson(entries, from: NoteTarget, context: { today: string; minutes: number; lastDay: string; term?: DateRange; subgroup: number | null; weekTypeOn(iso: string): PairedWeek | null }): { date: string; entry: EntryRow } | null`
- store: `notes: LessonNote[]`, `saveNote(note: NoteTarget & { text: string }, replace: readonly string[]): Promise<void>`,
  `removeNotes(ids: readonly string[]): Promise<void>`; сначала запись в базу, потом состояние (при ошибке состояние прежнее)

- [x] Тесты: разбор (пусто, мусор, испорченный элемент пропускается, остальные остаются); совпадение по предмету, виду (у `OTHER` ещё и
  исходное обозначение), времени начала и подгруппе; из двух кандидатов берётся преподаватель заметки; преподаватель сменился: всё равно
  на паре; две заметки на одну пару обе показаны; пары нет: `changed`; чужая группа и другая дата не учитываются; «Следующая»: тот же день
  не годится, ещё не начавшаяся пара сегодня годится, начавшаяся нет, с прошлой пары не в прошлое, подгруппа пары, затем выбранная,
  преподаватель, `null` после `lastDay`; store: сохранение, замена по `replace`, удаление, перезапуск, ошибка записи не меняет состояние.
- [x] Увидеть падение; реализовать; увидеть проход.

### Task 2: карандаш, полоска и окно

**Files:** Create `src/features/notes/NotePencil.tsx`, `src/features/notes/NoteEditor.tsx`; Modify `components.tsx` (`SmallButton`:
`disabled?`, `tone?: 'soft' | 'primary' | 'danger'`), `LessonCard.tsx`; Test `tests/noteScreens.test.tsx`.

**Interfaces:**
- `LessonCard` получает `note?: { text: string; onPress(): void }`; без него карандаша нет; пустой `text` значит «заметки нет».
  Карандаш: `accessibilityLabel` «Добавить заметку» или «Изменить заметку»; полоска `testID="note-strip"`.
- `interface NoteRequest { source: NoteTarget; current: LessonNote[]; next: { date: string; entry: EntryRow } | null; nextNotes: LessonNote[]; initial: 'this' | 'next'; changed: boolean }`
- `NoteEditor({ request, onClose }: { request: NoteRequest; onClose(): void })`, поле `testID="note-input"`.
- Тексты: «Заметка к паре», «Показать на паре», «Эта пара» (у изменившейся пары «Оставить здесь»), «Следующая», «нет в расписании»,
  «На этой паре уже есть заметка: «…». Новый текст добавится к ней.», «Удалить», «Точно удалить?», «Отмена», «Сохранить»,
  «Не получилось сохранить заметку. Попробуйте ещё раз.», «Не получилось удалить заметку. Попробуйте ещё раз.»

- [x] Тесты: карандаш и полоска; пустую не сохранить; «Эта пара» и «Следующая» пишут на нужную дату; перенос убирает со старой пары; к
  существующей на следующей паре добавляется; «Удалить» только у сохранённой и со второго нажатия; «Отмена» ничего не меняет; ошибка
  записи: сообщение, текст на месте; контраст `warningText` на `warningBg` во всех темах.
- [x] Увидеть падение; реализовать; увидеть проход.

### Task 3: «День», «Неделя», подсказка

**Files:** Create `src/features/notes/useLessonNotes.tsx`, `src/features/notes/ChangedNote.tsx`; Modify `TodayScreen.tsx`,
`WeekSchedule.tsx` (`withNotes?: boolean`), `ScheduleScreen.tsx`; Test `tests/noteScreens.test.tsx`.

**Interfaces:** `useLessonNotes(): { forDay(date: string): { text(entryId: string): string; edit(entry: EntryRow): void; changed: LessonNote[]; editChanged(note: LessonNote): void; any(visibleEntryIds: string[]): boolean }; editor: ReactNode }`.
Заранее выбрана «Следующая», когда заметки ещё нет, пара началась и следующая есть.

- [x] Тесты: на «Дне» и «Неделе» карандаш на каждой паре, в расписании преподавателя его нет; идущая пара: выбрана «Следующая», будущая:
  «Эта пара»; изменившаяся пара вверху дня, воскресенье с такой заметкой показано; скрытая подгруппой не считается изменившейся; другая
  группа: заметок не видно; подсказка «… · есть заметка».
- [x] Увидеть падение; реализовать; увидеть проход.

### Task 4: проверка

- [x] `npx tsc --noEmit`, все тесты. Release-сборка, эмулятор: добавить на идущую или будущую пару, «Следующая», изменить, удалить,
  перезапуск сохраняет, клавиатура не закрывает окно, крупный шрифт (потом вернуть), одна особая тема и тёмная.
- [x] `mobile/README.md`, статус spec, память проекта.

## Отклонения от плана (по ходу проверки на эмуляторе)

- `autoFocus` в окне на Android не открывал клавиатуру: курсор ставится после появления окна (`onShow`).
- В темах со сплошными кнопками (тетрадь, доска, чертёж) пустой карандаш и «Отмена» рисуются контуром (`quietFace`, тон `quiet`), иначе
  пустой карандаш был ярче заполненного, а «Отмена» не отличалась от «Сохранить».
- Сохранение заметки не меняет счётчик данных `revision`: расписание не перечитывается.
- Проверка ветки отдельным исполнителем и коммиты не делались: без просьбы владельца нельзя; сделана самопроверка.
