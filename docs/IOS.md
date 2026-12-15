# 📲 Breach Point на iPhone

Есть три пути. Первый работает **прямо сейчас и бесплатно**, второй — настоящая публикация в App Store.

---

## Вариант A — установка как приложение (PWA), 1 минута ⭐

Игра уже готова к установке: манифест, иконки, сплэш-экраны и офлайн-кэш на месте.

1. Открой Breach Point в **Safari на iPhone** по HTTPS-адресу игры.
2. Нажми **«Поделиться» ⤴️**.
3. Выбери **«На экран „Домой“»** → «Добавить».
4. На домашнем экране появится иконка 🎯 **Breach Point**. Запуск — на весь экран, без адресной строки, с заставкой.

Что это даёт:
- приложение в доке/на домашнем экране, свой сплэш и иконка;
- **одиночный режим работает без интернета** (service worker кэширует игру);
- сетевой режим — если доступен сервер.

> Важно: PWA устанавливается только по **HTTPS** (или `localhost`). Деплой на Railway/Render/Fly.io — самый простой способ получить HTTPS.

---

## Вариант B — GitHub Actions: готовый `.ipa` без Mac ⭐⭐

Workflow `.github/workflows/release.yml` собирает Breach Point для Android и iOS при обновлении ветки.

1. Открой вкладку **Actions → Release (Android + iOS) → последний запуск**.
2. Внизу в разделе **Artifacts** скачай IPA для iPhone; опубликованный релиз содержит `BreachPoint-unsigned-X.Y.Z.ipa` и инструкцию.
3. Подпиши своим Apple ID и установи:

| Способ | Что делать |
|---|---|
| **Sideloadly** (Windows/Mac) | Перетащи `.ipa`, введи Apple ID, Start. Приложение появится на iPhone. |
| **AltStore / SideStore** | Установка по Wi-Fi, подпись тем же Apple ID. |
| **Xcode** (Mac) | Devices → перетащи `.ipa` на iPhone (нужен твой Team в Signing). |
| **Apple Configurator 2** (Mac) | Add → Apps. |

4. На iPhone: **Настройки → Основные → VPN и управление устройством → Доверять разработчику**.

> Бесплатный Apple ID: подпись живёт 7 дней, потом приложение нужно переподписать (Sideloadly делает это в один клик). Платный аккаунт разработчика — 1 год.

### Подписанная сборка прямо в Actions (секреты)

Добавь в **Settings → Secrets and variables → Actions**:

| Секрет | Что это |
|---|---|
| `BUILD_CERTIFICATE_BASE64` | твой сертификат `.p12` в base64: `base64 -i cert.p12 \| pbcopy` |
| `P12_PASSWORD` | пароль от `.p12` |
| `PROVISIONING_PROFILE_BASE64` | профиль `.mobileprovision` в base64: `base64 -i profile.mobileprovision \| pbcopy` |
| `TEAM_ID` | Team ID из Apple Developer (10 символов) |
| `PROVISIONING_PROFILE_NAME` | имя профиля (как в Xcode → Signing) |
| `BUNDLE_ID` | `com.robrun.mobile` (по умолчанию) |
| `EXPORT_METHOD` | `development` / `ad-hoc` / `app-store` (по умолчанию `development`) |
| `KEYCHAIN_PASSWORD` | любой пароль для временного keychain |

После этого появится job **«Сборка подписанного IPA»**, а в артефактах — готовый `.ipa` для установки (development/ad-hoc) или для Transporter → App Store Connect (app-store).

> Если секретов нет — workflow соберёт только неподписанный `.ipa` и не упадёт.

---

## Вариант C — App Store / TestFlight (нативная сборка, Capacitor)

Нужно: **Mac**, **Xcode 15+**, аккаунт **Apple Developer Program** (99 $/год). Собрать и подписать `.ipa` можно только с ними — из этой среды подпись невозможна.

```bash
# 1. Зависимости
npm install
npm install -D @capacitor/cli
npm install @capacitor/core @capacitor/ios @capacitor/splash-screen

# 2. Собрать веб-ассеты в www/
npm run build:web

# 3. Добавить iOS-проект (создаст папку ios/)
npx cap add ios
npx cap sync ios

# 4. Открыть в Xcode
npx cap open ios
```

В Xcode:

1. **App target → Signing & Capabilities**: выбери Team, Bundle Identifier `com.robrun.mobile`, включи *Automatically manage signing*.
2. **General → Display Name**: `Breach Point`; **Version** `6.1.1`; Build задаётся CI.
3. **App Icons**: перетащи `icons/icon-1024.png` в `AppIcon` (iOS сама сгенерирует размеры).
4. **Launch Screen**: фон `#050817`; картинку можно взять из `assets/splash-1170x2532.png` (или оставить стандартный).
5. **Info.plist**: *Status Bar Style* → `UIStatusBarStyleLightContent`, *Requires full screen* → `YES`, включи **Landscape Left/Right**.
6. **Privacy**: в App Store Connect заполни «App Privacy» — игра не собирает персональные данные, чат передаётся только через твой сервер.

Отправка:

```bash
npx cap sync ios            # после любых изменений в index.html
# Xcode → Product → Archive → Distribute App → App Store Connect → Upload
```
Дальше — TestFlight (внутренние тестеры) и ревью в App Store.

### Сетевой режим в нативной сборке

Адрес сервера выбран заранее: `breach-point-rob-run-mobile.onrender.com`. Вводить его в игре или в ссылке не нужно. После публикации сервера веб-версия и iOS-приложение подключаются автоматически.

Сам сервер разворачивается из `render.yaml` на Render. Если домен Render при создании сервиса отличается, измени `DEFAULT_SERVER` в `js/game.js` и пересобери приложение.

---

## Вариант D — PWABuilder (быстрый `.ipa` без Xcode)

1. Задеплой игру на HTTPS-хостинг.
2. Открой [pwabuilder.com](https://www.pwabuilder.com), вставь адрес игры.
3. Пакет **iOS** → скачай `.ipa` → загрузи в App Store Connect (нужен Apple Developer).

---

## Чек-лист Breach Point

- [x] Альбомная ориентация и мобильный FPS-контроль.
- [x] 5×5, три карты, закупка, оружие, заряд и разминирование.
- [x] Автоматический выбор общего онлайн-сервера без ввода адреса.
- [x] `capacitor.config.json` и сборка web/iOS/Android через Capacitor.
- [x] GitHub Actions собирает Android APK и iOS IPA.
- [ ] Для публикации в App Store требуется подпись Apple Developer.
