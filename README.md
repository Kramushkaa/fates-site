# Might & Magic Fates — Card Library Site

Статический сайт-каталог карт *Might & Magic Fates*. Публикуется через GitHub Pages.

> **Не правьте файлы этого репозитория вручную.** Всё содержимое (кроме
> `.github/` и этого README) генерируется скриптами из
> [fates-data](../fates-data). Ручные правки затираются следующей сборкой.

## Структура

```
fates-site/
├── index.html           # Каталог карт (точка входа)
├── timeline.html        # Таймлайн релизов и ротации
├── app.js               # Логика каталога, карточек, таймлайна
├── card-render.js       # Canvas-рендер карты на лету
├── card_layout.js       # Координаты элементов на макете карты
├── styles.css           # Стили
├── data/
│   ├── cards.json       # Индекс карт (все языки, мета)
│   ├── cards.<lang>.json # Тексты карт по языкам
│   ├── i18n.<lang>.json  # UI-строки по языкам
│   ├── meta.json         # Метаданные сборки (языки, релизы, hd_base_url)
│   └── releases.json     # История релизов и изменений
├── assets/
│   ├── illu/ld/         # Иллюстрации для сетки (WebP, ~78 quality)
│   ├── illu/md/         # Иллюстрации для карточки (WebP, ~84 quality)
│   ├── frames/          # Рамки карт (PNG)
│   ├── masks/           # Маски для обрезки
│   ├── icons/           # Иконки фракций, школ, редкости
│   └── fonts/           # Шрифты (TTF)
├── card/                # Статические страницы отдельных карт (477 файлов)
└── .nojekyll            # GitHub Pages: не обрабатывать как Jekyll
```

## Где лежат HD-оригиналы

Полноразмерные PNG в этом репозитории **не хранятся** — иначе сайт упёрся бы
в лимит GitHub Pages. Они опубликованы как ассеты релиза `hd-art`, а
`data/meta.json` содержит `hd_base_url`, из которого кнопка «Download PNG»
собирает ссылку. Файлы отдаются с `Content-Disposition: attachment`, поэтому
браузер сохраняет их напрямую (через `fetch()` их не прочитать — у релизов
нет CORS-заголовка).

## Как обновить

```bash
cd ../fates-data
python tools/upload_hds.py      # новые/изменённые HD-оригиналы -> Release
python pipeline.py site
cd ../fates-site
git add -A && git commit -m "site: build <build_name>" && git push
```

## Локальный просмотр

```bash
# Любой статический сервер, например:
python -m http.server 8080
# → http://localhost:8080
```

## Переменные окружения в URL

| Параметр | Значение | Описание |
|---|---|---|
| `?lang=<code>` | `ru`, `de`, `fr`, ... | Язык интерфейса и текстов |
| `?unreleased=1` | `1` | Показать ещё не выпущенные карты |

## Зависимости

Нет. Чистый HTML/CSS/JS, без сборщиков и npm.
