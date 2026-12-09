<div align="center">

# Remnanode Manager

**Чекер нод для панели [Remnawave](https://github.com/remnawave)**<br>
Нода упала — хост отключён. Нода поднялась — хост включён обратно.

[![Release](https://img.shields.io/github/v/release/prettyleaf/remnanode-manager?label=release)](https://github.com/prettyleaf/remnanode-manager/releases/latest)
[![Docker](https://img.shields.io/badge/ghcr.io-amd64%20%7C%20arm64-blue?logo=docker&logoColor=white)](https://github.com/prettyleaf/remnanode-manager/pkgs/container/remnanode-manager)
[![Remnawave](https://img.shields.io/badge/Remnawave-2.7%20–%203.x-8b5cf6)](https://github.com/remnawave)

[Быстрый старт](#быстрый-старт) · [Документация](https://github.com/prettyleaf/remnanode-manager/wiki) · [Релизы](https://github.com/prettyleaf/remnanode-manager/releases)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png">
  <img alt="Все ноды: отключённые менеджером хосты и таблица нод с онлайном и трафиком" src="docs/screenshots/overview-light.png">
</picture>

</div>

## Что умеет

- **Отключает хосты упавших нод** и включает их обратно, когда нода проработает заданное время. Хосты, отключённые администратором вручную, не трогает никогда.
- **Отключает хосты по трафику**, когда нода израсходовала заданную долю лимита, и включает после сброса.
- **Замечает блокировку**: нода на связи с панелью, а пользователи с неё пропали. Подозрение можно подтвердить проверкой изнутри России через [Latency Lab](https://latencylab.ru) и [bschekbot](https://bsbord.com).
- **Чистит шаблоны Mihomo / Stash / Clash** от отключённого хоста и возвращает его на место после включения.
- **Не навредит по ошибке**: тестовый режим, защита от массового отключения, исключения нод и хостов, ручное включение хоста уважается.
- **Уведомляет в Telegram** о каждом событии, со своими шаблонами, топиками и прокси.
- **Один бинарник** с SQLite и встроенным веб-интерфейсом, Docker-образ для `amd64` и `arm64`, без внешних CDN.

## Скриншоты

<table>
  <tr>
    <td width="50%"><img alt="Карточка ноды с проверками из РФ" src="docs/screenshots/node-dark.png"></td>
    <td width="50%"><img alt="Хосты и их состояния" src="docs/screenshots/hosts-dark.png"></td>
  </tr>
  <tr>
    <td align="center"><sub>Карточка ноды: онлайн, трафик, проверки из РФ</sub></td>
    <td align="center"><sub>Хосты: состояние, привязанные ноды, исключения</sub></td>
  </tr>
  <tr>
    <td width="50%"><img alt="Поиск по нодам, хостам и разделам по Ctrl+K" src="docs/screenshots/palette-dark.png"></td>
    <td width="50%"><img alt="Настройки блокировок" src="docs/screenshots/settings-dark.png"></td>
  </tr>
  <tr>
    <td align="center"><sub>Поиск по Ctrl+K: ноды, хосты, разделы, действия</sub></td>
    <td align="center"><sub>Настройки: панель, проверки, трафик, блокировки, Telegram</sub></td>
  </tr>
</table>

<p align="center">
  <img alt="Мобильная версия: плитки нод" src="docs/screenshots/mobile-dark.png" width="300"><br>
  <sub>На телефоне — плитки, проблемные ноды первыми</sub>
</p>

<sub>Скриншоты сняты на демо-данных.</sub>

## Быстрый старт

```bash
mkdir -p /opt/remnanode-manager && cd /opt/remnanode-manager
curl -o docker-compose.yml https://raw.githubusercontent.com/prettyleaf/remnanode-manager/main/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/prettyleaf/remnanode-manager/main/.env.example
docker compose up -d
```

1. Опубликуйте `127.0.0.1:3100` через reverse proxy с HTTPS и откройте в браузере: при первом входе будет предложено создать администратора.
2. В **Настройки → Панель** укажите адрес панели (в сети `remnawave-network` это `http://remnawave:3000`) и API-токен, нажмите «Проверить».
3. Посмотрите правила в **Настройки → Проверка** и, если нужно, включите тестовый режим на первое время.

Права токена, примеры для Caddy и nginx, переменные окружения — на странице [Установка](https://github.com/prettyleaf/remnanode-manager/wiki/Установка).

## Документация

Подробности живут в [вики](https://github.com/prettyleaf/remnanode-manager/wiki):

- [Как это работает](https://github.com/prettyleaf/remnanode-manager/wiki/Как-это-работает): когда нода считается упавшей и что происходит с хостами
- [Отключение по трафику](https://github.com/prettyleaf/remnanode-manager/wiki/Отключение-по-трафику)
- [Подозрение на блокировку и подтверждение из РФ](https://github.com/prettyleaf/remnanode-manager/wiki/Блокировки)
- [Очистка шаблонов Mihomo](https://github.com/prettyleaf/remnanode-manager/wiki/Шаблоны-Mihomo)
- [Уведомления в Telegram](https://github.com/prettyleaf/remnanode-manager/wiki/Уведомления-в-Telegram)
- [Сборка и разработка](https://github.com/prettyleaf/remnanode-manager/wiki/Сборка-и-разработка)

## Благодарности

Дизайн веб-интерфейса основан на [Beszel](https://github.com/henrygd/beszel) от [@henrygd](https://github.com/henrygd) (лицензия MIT): палитра светлой и тёмной тем, радиусы и размеры элементов, верхняя панель навигации, таблица с фильтром, меню вида и полосками-метрами, раскладка настроек и экрана входа. Стили части компонентов перенесены из исходников Beszel; логотип Beszel не используется.

Флаги стран — шрифт Twemoji Country Flags из [country-flag-emoji-polyfill](https://github.com/talkjs/country-flag-emoji-polyfill) на основе Twemoji Mozilla (графика по лицензии [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Шрифт — [Inter](https://rsms.me/inter/) (SIL OFL 1.1).
