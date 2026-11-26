// Config plugin Expo: запрещает системе самой «перекрашивать» приложение в тёмной теме (android:forceDarkAllowed=false).
//
// Зачем: у приложения есть своя тёмная тема, а план корпуса намеренно светлый. Некоторые оболочки Android (замечено на Xiaomi, MIUI)
// принудительно инвертируют цвета, причём при движении карты то включают, то выключают инверсию, и план мигает.
const { withAndroidStyles } = require('@expo/config-plugins');

module.exports = function withNoForceDark(config) {
  return withAndroidStyles(config, (cfg) => {
    const theme = cfg.modResults.resources.style.find((s) => s.$.name === 'AppTheme');
    if (theme === undefined) throw new Error('withNoForceDark: стиль AppTheme не найден');
    theme.item = [...(theme.item ?? []).filter((i) => i.$.name !== 'android:forceDarkAllowed'), { $: { name: 'android:forceDarkAllowed' }, _: 'false' }];
    return cfg;
  });
};
