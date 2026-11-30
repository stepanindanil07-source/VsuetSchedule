// Config plugin Expo: release-сборка подписывается своим ключом, а не отладочным.
//
// Путь к ключу и пароль берутся из свойств Gradle VSUET_KEYSTORE и VSUET_KEYSTORE_PASSWORD (файл ~/.gradle/gradle.properties,
// вне проекта). Ключ создаёт tools/release/create-key.sh. Пока свойств нет, сборка подписывается отладочным ключом,
// поэтому перед раздачей подпись APK надо проверить (README).
const { withAppBuildGradle } = require('@expo/config-plugins');

const OWN_KEY = `
        if (findProperty('VSUET_KEYSTORE')) {
            release {
                storeFile file(findProperty('VSUET_KEYSTORE'))
                storePassword findProperty('VSUET_KEYSTORE_PASSWORD')
                keyAlias 'vsuet'
                keyPassword findProperty('VSUET_KEYSTORE_PASSWORD')
            }
        }`;

function addReleaseSigning(gradle) {
  if (gradle.includes('VSUET_KEYSTORE')) return gradle;
  const buildTypes = gradle.indexOf('buildTypes {');
  const types = buildTypes < 0 ? '' : gradle.slice(buildTypes);
  // первое «signingConfig …debug» внутри блока release: до его конца других фигурных скобок нет
  const pattern = /(\brelease \{[^{}]*?)signingConfig signingConfigs\.debug/;
  if (!gradle.includes('signingConfigs {') || !pattern.test(types)) throw new Error('withReleaseSigning: не узнаю app/build.gradle');
  const signed = types.replace(pattern, "$1signingConfig findProperty('VSUET_KEYSTORE') ? signingConfigs.release : signingConfigs.debug");
  return (gradle.slice(0, buildTypes) + signed).replace('signingConfigs {', `signingConfigs {${OWN_KEY}`);
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    cfg.modResults.contents = addReleaseSigning(cfg.modResults.contents);
    return cfg;
  });
};
module.exports.addReleaseSigning = addReleaseSigning;
