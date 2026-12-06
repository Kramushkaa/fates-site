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
│   ├── meta.json         # Метаданные сборки (языки, релизы, ротация)
│   └── releases.json     # История релизов и изменений
├── assets/
│   ├── illu/ld/         # Иллюстрации для сетки (WebP, ~78 quality)
│   ├── illu/md/         # Иллюстрации для карточки (WebP, ~84 quality)
│   ├── illu/hd/         # HD-оригиналы (PNG) — см. ROADMAP: будут вынесены
│   ├── frames/          # Рамки карт (PNG)
│   ├── masks/           # Маски для обрезки
│   ├── icons/           # Иконки фракций, школ, редкости
│   └── fonts/           # Шрифты (TTF)
├── card/                # Статические страницы отдельных карт (477 файлов)
└── .nojekyll            # GitHub Pages: не обрабатывать как Jekyll
```

## Как обновить

```bash
cd ../fates-data
python pipeline.py site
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
