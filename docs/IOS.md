# 📲 Релиз Rob Run Mobile на iPhone

Есть три пути. Первый работает **прямо сейчас и бесплатно**, второй — настоящая публикация в App Store.

---

## Вариант A — установка как приложение (PWA), 1 минута ⭐

Игра уже готова к установке: манифест, иконки, сплэш-экраны и офлайн-кэш на месте.

1. Открой игру в **Safari на iPhone** (адрес сервера или https-деплой).
2. Нажми **«Поделиться» ⤴️**.
3. Выбери **«На экран „Домой“»** → «Добавить».
4. На домашнем экране появится иконка 🏃 **Rob Run**. Запуск — на весь экран, без адресной строки, с заставкой.

Что это даёт:
- приложение в доке/на домашнем экране, свой сплэш и иконка;
- **одиночный режим работает без интернета** (service worker кэширует игру);
- сетевой режим — если доступен сервер.

> Важно: PWA устанавливается только по **HTTPS** (или `localhost`). Деплой на Railway/Render/Fly.io — самый простой способ получить HTTPS.

---

## Вариант B — App Store / TestFlight (нативная сборка, Capacitor)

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
2. **General → Display Name**: `Rob Run`; **Version** `1.0.0`, **Build** `1`.
3. **App Icons**: перетащи `icons/icon-1024.png` в `AppIcon` (iOS сама сгенерирует размеры).
4. **Launch Screen**: фон `#050817`; картинку можно взять из `assets/splash-1170x2532.png` (или оставить стандартный).
5. **Info.plist**: *Status Bar Style* → `UIStatusBarStyleLightContent`, *Requires full screen* → `YES`, ориентация — только **Portrait**.
6. **Privacy**: в App Store Connect заполни «App Privacy» — игра не собирает персональные данные, чат передаётся только через твой сервер.

Отправка:

```bash
npx cap sync ios            # после любых изменений в index.html
# Xcode → Product → Archive → Distribute App → App Store Connect → Upload
```
Дальше — TestFlight (внутренние тестеры) и ревью в App Store.

### Сетевой режим в нативной сборке

В нативном приложении нет `http://localhost`, поэтому укажи адрес своего сервера:

- либо в игре: меню → **⚙️ адрес сетевого сервера** → `rob-run.up.railway.app`;
- либо в коде `index.html` → `const DEFAULT_NET_SERVER = 'rob-run.up.railway.app';` перед сборкой;
- либо ссылкой `.../index.html?server=rob-run.up.railway.app`.

Сервер (`server.js`) нужно задеплоить на публичный хостинг Node.js. Он обслуживает и саму игру, и WebSocket `/ws`.

---

## Вариант C — PWABuilder (быстрый `.ipa` без Xcode)

1. Задеплой игру на HTTPS-хостинг.
2. Открой [pwabuilder.com](https://www.pwabuilder.com), вставь адрес игры.
3. Пакет **iOS** → скачай `.ipa` → загрузи в App Store Connect (нужен Apple Developer).

---

## Чек-лист релиза v1.0.0 ✅

- [x] `manifest.webmanifest` (имя, иконки, standalone, portrait)
- [x] Иконки 180/192/256/384/512 + maskable
- [x] Сплэш-экраны под все актуальные iPhone
- [x] `sw.js` — офлайн-режим, network-first для игры
- [x] `apple-mobile-web-app-capable`, safe-area (чёрная полоса статуса с прозрачностью)
- [x] Мобильное управление свайпами и кнопками, пауза при сворачивании
- [x] Чат и сетевой режим, одиночный режим для владельца
- [x] `capacitor.config.json` + `npm run build:web` для нативной сборки
- [ ] Аккаунт Apple Developer и подпись (нужны твои данные, Mac и Xcode)
