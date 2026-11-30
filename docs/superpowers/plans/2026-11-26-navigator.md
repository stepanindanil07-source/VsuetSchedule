# Пошаговый навигатор: план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (выполняет автор плана в этой сессии: владелец проекта поручил
> решения исполнителю). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** вкладка «Карта», где маршрут между любыми двумя местами корпуса проходится по этапам через лестницы.

**Architecture:** общий поиск по сеткам всех этажей с переходами по лестницам (`plan/routing.ts` + `plan/navigate.ts`), отдельный поиск мест
по тексту (`plan/search.ts`), экран `features/map` поверх вынесенного из прежнего экрана холста плана.

**Tech Stack:** React Native (Expo), TypeScript, react-native-svg, Jest + RNTL.

**Spec:** `docs/superpowers/specs/2026-11-26-navigator-design.md`

## Global Constraints

- Тексты: вкладка «Карта»; поля «Откуда», «Куда»; «Показать на карте», «Построить маршрут», «Выполнено», «Я на месте»;
  «Дойдите до лестницы и поднимитесь на N этаж» / «…спуститесь на N этаж».
- Всё без сети. Данные планов только в `mobile/src/plan/{generated,etalon}/` (в git не попадают).
- Цена перехода: 60 за лестницу и 120 за каждый этаж (единицы плана). Все лестницы открыты.

## Review Focus

- Начало и цель одно и то же место: сообщение «Вы уже здесь», без шагов (Task 2, Task 4).
- Пути нет совсем: объяснение вместо пустой карты (Task 2, Task 4).
- «ауд. 108a», «301 аудитория», латинская буква: находится (Task 3).
- Номер на нескольких этажах: каждый вариант отдельно, с этажом (Task 3).
- «Показать на карте», когда уже идёт маршрут: прежний маршрут сбрасывается (Task 4).

---

### Task 1: Поиск пути по нескольким этажам

**Files:** Modify `mobile/src/plan/routing.ts`, `mobile/src/plan/grid.ts`, `mobile/src/plan/types.ts`; Test `mobile/tests/routing.test.ts`.

**Interfaces (produces):**
- `types.ts`: `interface Stair { id: string; stops: ReadonlyArray<{ level: number; at: Point }> }`, `PlanBuilding.stairs?: readonly Stair[]`.
- `grid.ts`: `nearestCell(grid: Grid, at: Point, radius = 24): number` (−1, если рядом нет пола).
- `routing.ts`: `search(grids, starts: Port[], goals: Port[], jumps: Jump[]): Found | null`, где
  `Port = { layer: number; node: number; heading: number | null; stub: number; tag: number }`,
  `Jump = { from: {layer, node}; to: {layer, node}; cost: number; tag: number }`,
  `Found = { start: Port; goal: Port; pieces: Array<{ layer: number; cells: number[]; jump: number | null }> }`.

- [ ] Тесты `routeBetween` остаются зелёными после перевода на `search` (поведение этажа не меняется): `npx jest tests/routing.test.ts`.

### Task 2: Маршрут по этапам

**Files:** Create `mobile/src/plan/navigate.ts`; Test `mobile/tests/navigate.test.ts`, `mobile/tests/support/building.ts`.

**Interfaces (produces):**
- `type Endpoint = { floor: PlanFloor; room: PlanRoom } | { floor: PlanFloor; entrance: Point }`
- `type Leg = { floor: PlanFloor; points: Point[]; end: { kind: 'stair'; stair: Stair; to: PlanFloor } | { kind: 'arrive'; target: Endpoint } }`
- `interface Trip { start: Endpoint; target: Endpoint; legs: Leg[] }`
- `planTrip(building: PlanBuilding, from: readonly Endpoint[], to: readonly Endpoint[]): Trip | null`
- `instruction(leg: Leg): string`

- [ ] Тесты: один этаж (1 этап, `arrive`); два этажа (2 этапа, первый `stair` на 2 этаж); из двух лестниц берётся дающая короткий путь
  целиком; лестница 1→3 даёт один переход; лестница без остановки на этаже его не предлагает; части одного этажа соединяются через
  другой этаж (3 этапа); из нескольких целей ближайшая; нет пути → `null`; то же место → `legs: []`; тексты «поднимитесь на 3 этаж»,
  «спуститесь на −1 этаж», «Дойдите до аудитории 301», «Дойдите до: Библиотека», «Дойдите до выхода».
- [ ] Увидеть падение, реализовать, увидеть прохождение.

### Task 3: Поиск мест

**Files:** Create `mobile/src/plan/search.ts`; Test `mobile/tests/search.test.ts`.

**Interfaces (produces):**
- `interface SearchEntry { key: string; label: string; detail: string; places: Endpoint[] }`
- `buildIndex(building: PlanBuilding): SearchEntry[]`
- `searchPlaces(index: SearchEntry[], query: string, limit = 8): SearchEntry[]`
- `entryForPlace(index: SearchEntry[], place: Endpoint): SearchEntry`
- `entryForRef(index: SearchEntry[], plan: PlanData, ref: string): SearchEntry | null`

- [ ] Тесты: «деканат уитс» и «уитс деканат»; «ауд. 108a» → 108а; «301 аудитория»; «7» даёт по записи на этаж; «туалет» начинается с
  «Ближайший: …» с несколькими местами; «выход» → «Ближайший выход» и входы; «туалет 2 этаж»; «баз»; пустой запрос начинается со входов;
  ничего не найдено → `[]`.

### Task 4: Вкладка «Карта»

**Files:** Create `mobile/src/features/map/MapScreen.tsx`, `mobile/src/features/map/PlaceField.tsx`, `mobile/src/features/map/PlanCanvas.tsx`;
Modify `mobile/src/app/AppRoot.tsx`, `mobile/src/features/common/LessonCard.tsx`; Delete `mobile/src/features/plan/FloorPlanScreen.tsx`,
`mobile/src/plan/trip.ts` (нужное переезжает); Test `mobile/tests/mapScreen.test.tsx` (заменяет `planScreen.test.tsx`, `trip.test.ts`).

**Interfaces:**
- `MapScreen({ plan = ACTIVE_PLAN, request }: { plan?: PlanData; request?: { roomRef: string; nonce: number } })`
- `PlanCanvas({ building, floor, targets, start, startEntrance, route, focus, onPick })`, `focus: { points: Point[]; key: string } | null`

- [ ] Тесты: пустое состояние с полями; ввод и выбор из подсказок строит маршрут; из расписания: «Аудитория 201», «Построить маршрут»,
  выбор «Откуда» → «Шаг 1 из 2» → «Выполнено» → «Шаг 2 из 2» → «Я на месте» → пустое состояние; «Предыдущий шаг»; «Отменить маршрут»;
  «Вы уже здесь»; нет пути; новый запрос из расписания сбрасывает маршрут; не найденная аудитория; номер на нескольких этажах;
  кнопка в карточке «Показать на карте».

### Task 5: Лестницы в данных и проверка на настоящих планах

**Files:** Modify `mobile/tools/plan-extract/to_app.py` (`--stairs stairs.json`); локально `generated/source/unify/stairs.py`;
Test `mobile/tests/etalonPlan.test.ts`.

- [ ] Тесты: каждый значок лестницы входит ровно в одну остановку и рядом есть пол; от входа достижимы все названные помещения (выборка)
  и обязательно «Библиотека», «Читательный зал», «Столовая», музей, 5 этаж; этапы не заходят в помещения и не пересекают стены.
- [ ] `npx tsc --noEmit -p .` и `npx jest` целиком; замер времени построения без JIT; APK, эмулятор, копия на рабочий стол.
