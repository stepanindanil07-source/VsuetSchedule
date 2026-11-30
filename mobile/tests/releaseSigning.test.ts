// eslint-disable-next-line @typescript-eslint/no-require-imports
const { addReleaseSigning } = require('../plugins/withReleaseSigning') as { addReleaseSigning: (gradle: string) => string };

/** Нужный кусок app/build.gradle, каким его создаёт prebuild. */
const TEMPLATE = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            signingConfig signingConfigs.debug
            minifyEnabled false
        }
    }
}
`;

describe('подпись сборки для раздачи', () => {
  const result = addReleaseSigning(TEMPLATE);

  it('release подписывается своим ключом, когда он настроен, иначе отладочным', () => {
    expect(result).toContain("signingConfig findProperty('VSUET_KEYSTORE') ? signingConfigs.release : signingConfigs.debug");
    expect(result).toContain("if (findProperty('VSUET_KEYSTORE')) {\n            release {");
    expect(result).toContain("storeFile file(findProperty('VSUET_KEYSTORE'))");
    expect(result).toContain("keyAlias 'vsuet'");
  });

  it('отладочная сборка не меняется, паролей в проекте нет', () => {
    expect(result).toContain('        debug {\n            signingConfig signingConfigs.debug\n        }');
    expect(result.match(/Password (?!findProperty)/g)).toBeNull();
  });

  it('повторный запуск ничего не добавляет', () => {
    expect(addReleaseSigning(result)).toBe(result);
  });

  it('незнакомый build.gradle это ошибка, а не молчаливая отладочная подпись', () => {
    expect(() => addReleaseSigning('android {}')).toThrow(/withReleaseSigning/);
    expect(() => addReleaseSigning(TEMPLATE.replace(/release \{[\s\S]*?minifyEnabled false\n {8}\}\n/, ''))).toThrow(/withReleaseSigning/);
  });
});
