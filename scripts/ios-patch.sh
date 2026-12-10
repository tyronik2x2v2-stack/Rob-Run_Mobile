#!/bin/bash
# Патч сгенерированного Capacitor iOS-проекта: иконка, заставка, название, ориентация.
# Запускается в CI после `npx cap add ios`.
set -euo pipefail

APP_DIR="ios/App/App"
PLIST="$APP_DIR/Info.plist"
APPICON="$APP_DIR/Assets.xcassets/AppIcon.appiconset"
SPLASH="$APP_DIR/Assets.xcassets/Splash.imageset"

echo "▶ Правлю iOS-проект в $APP_DIR"

[ -f "$PLIST" ] || { echo "❌ Info.plist не найден — cap add ios не отработал"; exit 1; }

# ---------- Иконка (1024x1024, без альфы) ----------
if [ -d "$APPICON" ]; then
  cp icons/appstore-1024.png "$APPICON/AppIcon-512@2x.png"
  echo "✓ иконка установлена"
else
  echo "⚠ нет AppIcon.appiconset — пропускаю"
fi

# ---------- Заставка ----------
if [ -d "$SPLASH" ]; then
  for f in "$SPLASH"/*.png; do
    [ -e "$f" ] && cp assets/splash-2732x2732.png "$f"
  done
  echo "✓ заставка установлена"
fi

pb_set() { # pb_set KEY TYPE VALUE
  local key="$1" type="$2" value="$3"
  /usr/libexec/PlistBuddy -c "Set :$key $value" "$PLIST" 2>/dev/null \
    || /usr/libexec/PlistBuddy -c "Add :$key $type $value" "$PLIST"
}

# ---------- Название на домашнем экране ----------
pb_set CFBundleDisplayName string "Sunset City RP"
pb_set CFBundleName string "SunsetCityRP"

# ---------- Статус-бар и полноэкранный режим ----------
pb_set UIStatusBarStyle string "UIStatusBarStyleLightContent"
pb_set UIViewControllerBasedStatusBarAppearance bool "false"
pb_set UIRequiresFullScreen bool "true"

# ---------- Только портрет ----------
set_portrait() {
  local key="$1"
  /usr/libexec/PlistBuddy -c "Delete :$key" "$PLIST" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c "Add :$key array" "$PLIST"
  /usr/libexec/PlistBuddy -c "Add :$key:0 string UIInterfaceOrientationPortrait" "$PLIST"
}
set_portrait "UISupportedInterfaceOrientations"
set_portrait "UISupportedInterfaceOrientations~ipad"

echo "✓ Info.plist: имя, портрет, статус-бар"
/usr/libexec/PlistBuddy -c "Print :CFBundleDisplayName" "$PLIST"
