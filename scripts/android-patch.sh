#!/bin/bash
# Патч сгенерированного Capacitor Android-проекта: имя, иконка, заставка, альбомная ориентация,
# версия и подпись релизного APK. Запускается в CI после `npx cap add android`.
#   VERSION_NAME  — например 5.0.0 (по умолчанию из package.json)
#   VERSION_CODE  — целое число (по умолчанию номер сборки GitHub)
set -euo pipefail

APP="android/app"
MANIFEST="$APP/src/main/AndroidManifest.xml"
GRADLE="$APP/build.gradle"
RES="$APP/src/main/res"
VERSION_NAME="${VERSION_NAME:-$(node -p "require('./package.json').version")}"
VERSION_CODE="${VERSION_CODE:-${GITHUB_RUN_NUMBER:-1}}"

[ -f "$MANIFEST" ] || { echo "❌ нет $MANIFEST — cap add android не отработал"; exit 1; }
echo "▶ Android-проект: v$VERSION_NAME ($VERSION_CODE)"

# ---------- Имя ----------
sed -i 's#<string name="app_name">.*</string>#<string name="app_name">Breach Point</string>#; s#<string name="title_activity_main">.*</string>#<string name="title_activity_main">Breach Point</string>#' \
  "$RES/values/strings.xml"

# ---------- Иконка: обычная PNG во всех плотностях ----------
rm -rf "$RES/mipmap-anydpi-v26"
for d in "$RES"/mipmap-*; do
  for n in ic_launcher ic_launcher_round ic_launcher_foreground; do
    [ -f "$d/$n.png" ] && cp icons/icon-192.png "$d/$n.png"
  done
done
echo "✓ иконка"

# ---------- Заставка ----------
find "$RES" -name 'splash.png' -exec cp assets/splash-2732x2732.png {} \;
echo "✓ заставка"

# ---------- Только альбомная ориентация (шутер) ----------
grep -q 'screenOrientation' "$MANIFEST" || \
  sed -i 's#<activity#<activity android:screenOrientation="sensorLandscape"#' "$MANIFEST"
echo "✓ альбомная ориентация"

# ---------- compileSdk 35 (нужно плагину автообновления) ----------
sed -i -E 's/compileSdkVersion = [0-9]+/compileSdkVersion = 35/; s/minSdkVersion = [0-9]+/minSdkVersion = 23/' android/variables.gradle
grep -q suppressUnsupportedCompileSdk android/gradle.properties || \
  echo 'android.suppressUnsupportedCompileSdk=35' >> android/gradle.properties
grep -E 'compileSdkVersion|minSdkVersion' android/variables.gradle

# ---------- Версия ----------
sed -i -E "s/versionCode [0-9]+/versionCode $VERSION_CODE/; s/versionName \"[^\"]*\"/versionName \"$VERSION_NAME\"/" "$GRADLE"
grep -E 'versionCode|versionName' "$GRADLE"

# ---------- Подпись релиза (ключ из переменных окружения) ----------
if [ -n "${ANDROID_KEYSTORE_FILE:-}" ] && [ -f "$ANDROID_KEYSTORE_FILE" ]; then
  python3 - "$GRADLE" <<'PY'
import sys, re
p = sys.argv[1]
s = open(p).read()
block = '''
    signingConfigs {
        release {
            storeFile file(System.getenv("ANDROID_KEYSTORE_FILE"))
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }
    }
'''
if 'signingConfigs' not in s:
    s = s.replace('android {', 'android {' + block, 1)
    s = re.sub(r'(buildTypes\s*\{\s*release\s*\{)', r'\1\n            signingConfig signingConfigs.release', s, count=1)
open(p, 'w').write(s)
PY
  echo "✓ подпись релиза настроена"
else
  echo "⚠ ключ подписи не задан — будет только debug-APK"
fi

# ---------- Без lint в релизе: lintVital тянет лишние jar с Maven Central (там бывает 429) ----------
cat >> "$GRADLE" <<'GR'

android {
    lint {
        checkReleaseBuilds false
        abortOnError false
    }
}
GR
echo "✓ lint в релизной сборке отключён"
