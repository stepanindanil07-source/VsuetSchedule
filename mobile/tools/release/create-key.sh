#!/bin/bash
# Создаёт ключ подписи приложения и записывает путь и пароль в ~/.gradle/gradle.properties.
# Запускать один раз и самому: пароль вводится вручную и на экране не виден.
set -euo pipefail

DIR="$HOME/VsuetKeys"
KEY="$DIR/vsuet-release.p12"
PROPS="$HOME/.gradle/gradle.properties"

stop() { echo "$1" >&2; exit 1; }

[ ! -e "$KEY" ] || stop "Ключ уже есть: $KEY. Ничего не меняю: с новым ключом обновления перестанут ставиться."
! grep -qs '^VSUET_KEYSTORE' "$PROPS" || stop "В $PROPS уже есть настройки ключа. Ничего не меняю."

echo "Придумайте пароль ключа: не короче 8 знаков, латинские буквы, цифры и знаки без пробелов и \\."
IFS= read -r -s -p "Пароль: " FIRST; echo
IFS= read -r -s -p "Ещё раз: " SECOND; echo
[ "$FIRST" = "$SECOND" ] || stop "Пароли не совпали. Запустите ещё раз."
[ "${#FIRST}" -ge 8 ] || stop "Пароль короче 8 знаков. Запустите ещё раз."
if printf '%s' "$FIRST" | LC_ALL=C grep -q '[^!-~]' || [[ "$FIRST" == *\\* ]]; then
  stop "Только латиница, цифры и знаки, без пробелов и обратной черты. Запустите ещё раз."
fi

mkdir -p "$DIR" "$HOME/.gradle"
chmod 700 "$DIR"
VSUET_PASSWORD="$FIRST" keytool -genkeypair -keystore "$KEY" -storetype PKCS12 -alias vsuet -keyalg RSA -keysize 4096 \
  -validity 10000 -dname "CN=VSUET Pocket" -storepass:env VSUET_PASSWORD -keypass:env VSUET_PASSWORD
chmod 600 "$KEY"

touch "$PROPS"
chmod 600 "$PROPS"
# пустая строка спереди: чтобы не приклеиться к последней строке файла без перевода строки
printf '\nVSUET_KEYSTORE=%s\nVSUET_KEYSTORE_PASSWORD=%s\n' "$KEY" "$FIRST" >> "$PROPS"

echo "Готово. Ключ: $KEY"
echo "Сохраните копию этого файла и пароль в надёжном месте: без них новые версии не установятся поверх старых."
