# Листок

Личная доска записок: мысли, планы и небольшие открытия в спокойном интерфейсе. Проект `note-traker-ansekolesnikov` — React + TypeScript, FastAPI и PostgreSQL.

![Доска записок](docs/screenshots/board-desktop.png)

## Быстрый запуск

Нужны Docker Desktop с Compose и Python для генерации локальной конфигурации. Все сервисы запускаются контейнерами; Node.js и uv для этого не нужны.

```powershell
python scripts/configure.py
docker compose up -d --build --wait
```

Откройте **http://localhost:8080** и создайте аккаунт. API: **http://localhost:8001/docs**. Скрипт конфигурации создаёт случайные пароли и JWT-ключ в игнорируемом `.env`, не выводит их и не перезаписывает существующий файл.

Демонстрационная доска: `demo@listok.local`; пароль — значение `DEMO_PASSWORD` в вашем локальном `.env`. Это отдельный аккаунт с 20 записками. Новая регистрация всегда открывает пустую личную доску.

```powershell
docker compose down
# Повторный запуск сохраняет записки:
docker compose up -d --wait
```

Том `ansekolesnikov-notebook_notebook-data` хранит данные отдельно от контейнеров. Команда `down -v` удаляет данные, для обычной остановки она не нужна. Порты можно изменить в `.env`; после изменения `DB_PORT` обновите также локальные строки `DATABASE_URL` и `TEST_DATABASE_URL`. При изменении `API_PORT` обновите прокси Vite, а для браузерных тестов с другим `WEB_PORT` задайте `E2E_BASE_URL`.

## Что умеет приложение

- Регистрация, вход, выход и восстановление сессии после перезагрузки страницы.
- Личные записки; обращение к чужому ID возвращает 404.
- Создание, просмотр полного текста, частичная правка и удаление с подтверждением.
- Нормализация тегов, фильтр с логикой «любой из выбранных», пустые состояния.
- Перестановка мышью, касанием, клавиатурой и кнопками ↑/↓. На ручке: пробел → стрелки → пробел; Escape отменяет жест.
- Защита черновика при закрытии, смене записки, выходе и перезагрузке. Введённый, но ещё не подтверждённый тег тоже считается изменением.
- Адаптивная доска и редактор на ширине от 375 px. Запросы показывают загрузку, ошибки и возможность повтора.

## Локальная разработка

Требуются Python 3.12+, uv и Node.js 24 LTS. Версии зависимостей закреплены в `backend/uv.lock` и `frontend/package-lock.json`.

```powershell
python scripts/configure.py
docker compose up -d --wait db
cd backend
uv sync --frozen
uv run python -m notebook.bootstrap
uv run uvicorn notebook.main:create_app --factory --port 8001 --reload
```

В другом терминале:

```powershell
cd frontend
npm ci
npm run dev
```

Vite: http://localhost:5173. Прокси `/api` направлен на порт 8001, поэтому отдельная настройка CORS не требуется. Не запускайте контейнер `api` и локальный API одновременно на одном порту.

## Проверки

```powershell
python scripts/verify.py
# После запуска всего Compose и установки браузера:
cd frontend
npx playwright install chromium
cd ..
python scripts/verify.py --e2e
```

Бэкенд тестируется на **настоящем PostgreSQL**, в отдельной базе `notebook_test`, с откатом транзакции каждого теста. Проверка миграций создаёт временную схему внутри тестовой базы. Рабочая база тестами не очищается. Проверка свежести OpenAPI и типов читает файлы и сравнивает результат, не переписывая их.

Дополнительная проверка реальной остановки сервисов, сохранности и прав reader: из backend выполните `uv run python ../scripts/smoke.py --restart`.

Для намеренного обновления контракта:

```powershell
cd backend
uv run python export_api.py
cd ../frontend
npm run gen:api
```

Сквозные тесты создают отдельные аккаунты с адресами `alice-*`, `bob-*`, `reader-*` и проверяют приложение в Chromium. Предусмотрен CI для запуска тех же проверок на чистом окружении.

## Устройство

```text
backend/notebook/   конфигурация, HTTP, авторизация, схемы и операции с записками
backend/migrations/ две последовательные миграции, включая перенос старых данных
backend/tests/     API, изоляция, транзакции, конкуренция и миграции PostgreSQL
frontend/src/api/  HTTP-клиент, сгенерированные типы и запросы TanStack Query
frontend/src/auth/ сессия, выход и обработка истёкшего токена
frontend/src/domain/ чистые правила формы, фильтра и порядка
frontend/src/ui/   доска, редактор, карточки и страницы входа
docs/              требования, контракт, решения и проверка приёмки
scripts/           настройка окружения и единая проверка
AGENTS.md          правила работы Codex/ChatGPT; уточнения во frontend/ и backend/
```

Обоснования решений — в [docs/decisions](docs/decisions/), описание API — в [docs/contract.md](docs/contract.md), проверяемые требования — в [docs/acceptance.md](docs/acceptance.md).

## Работа через ChatGPT / Codex

Правила проекта находятся в `AGENTS.md`, `frontend/AGENTS.md` и `backend/AGENTS.md`. Проектных skills и дополнительных конфигураций ИИ нет. Для проверок используется обычный скрипт `python scripts/verify.py`; он запускается явной командой или описанным CI.

## Архив исходников

`python scripts/package_source.py` создаёт `releases/note-traker-ansekolesnikov.zip`. В него входят код, lock-файлы, документация и скриншоты; секреты, установленные зависимости и кэши исключены. На другой машине начните с быстрого запуска: локальная конфигурация генерируется заново.
