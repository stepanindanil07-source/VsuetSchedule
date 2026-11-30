# Темы «Зефир» и «Облачко»: план работ

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (в этой же сессии, без коммитов).

**Goal:** две новые особые темы по эскизу.

**Architecture:** тема остаётся набором значений в `theme.ts`; добавляются заголовочный шрифт, настоящий жирный, фон за всем приложением
(`common/Wallpaper.tsx`) и вкладка-«таблетка».

**Spec:** `docs/superpowers/specs/2026-11-29-cute-themes-design.md`

## Global Constraints

- Идентификаторы `zefir` и `cloud`, названия «Зефир» и «Облачко»; порядок: notebook, chalk, blueprint, zefir, cloud, fjord, road, own.
- Контраст текста не ниже 4,5, в том числе на самом тёмном участке фона.
- Прежние темы не меняются. Android не сбрасывает пропавшие свойства рамки и фона: задавать явно.
- Без коммитов и установочного файла на рабочий стол.

## Review Focus

- Смена милой темы на обычную: не остаются «таблетка», прозрачные фоны и рукописные заголовки.
- Шрифт не загрузился: тема та же, шрифт телефона, и в заголовке тоже.
- Крупный шрифт: подписи вкладок с «таблеткой» помещаются.
- Переход на внутренний экран с прозрачным фоном: прежний экран не просвечивает.

## Задачи

1. [ ] Шрифты: `npm install` трёх пакетов точными версиями (nunito 0.4.2, marck-script 0.4.1, comfortaa 0.4.2).
2. [ ] `domain/appearance.ts`, `theme.ts` (`backdrop: 'gingham' | 'clouds'`, `font.bold?`, `titleFont`, `tabMark: 'pill'`), `text.tsx`
       (жирное начертание вместо подделанного). Проверки: `themes.test.ts`, `themeScreens.test.tsx` (падают, потом проходят).
3. [ ] `common/Wallpaper.tsx`: `Wallpaper()` за всем приложением, `HeaderOrnament()` для шапок вкладок; `Screen`, `AppRoot`,
       плитки в `AppearanceCard`. Проверки в `themeScreens.test.tsx` и `appRoot.test.tsx`.
4. [ ] Все проверки и `tsc`.
5. [ ] Сборка (`prebuild` не нужен: модуль шрифтов уже есть), эмулятор: четыре вкладки, настройки, внутренний экран, шрифт 1.5.
6. [ ] `mobile/README.md`, память.
