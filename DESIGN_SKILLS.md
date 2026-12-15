# Design workflow
15 декабря 2026. Исходные каталоги загружены локально в игнорируемый .tools. Регистрация плагинов в runtime не выполнялась. Каталог плагинов предлагает интерактивную установку. Взяты полные sparse-каталоги с инструкциями, без выполнения шаблонного bootstrap для Sites. Использован Next.js согласно ТЗ.

| Навык | Источник и путь | Применение |
|---|---|---|
| skill-installer, skill-creator | встроенные ~/.codex/skills/.system, версия не указана | already available. Проверены help и quick_validate, создан валидный [.agents skill](.agents/skills/habitlink-reference-fidelity/SKILL.md) |
| index, get-context, user-context, image-to-code | [OpenAI plugins](https://github.com/openai/plugins/tree/b81fd9eb0c96f5cfa06cab4479560bdec4c52592/plugins/product-design) .tools/plugins/plugins/product-design/skills | manual. Preflight без сохранённого контекста. Измерения, тёмная мобильная компоновка [DESIGN.md](DESIGN.md). Одноимённый локальный image-to-code для генерации заменён официальным по ТЗ |
| design-qa | тот же источник и путь | manual. Парные сравнения и коррекции в [design-qa.md](design-qa.md) |
| frontend-testing-debugging | тот же SHA, .tools/plugins/plugins/build-web-apps/skills | manual. Browser plugin not available. Проверены DOM, ошибки, переходы, responsive через Playwright Test по ТЗ |
| frontend-design | [Anthropic](https://github.com/anthropics/skills/tree/main/skills/frontend-design), ~/.codex/skills/frontend-design, SHA локальной версии неизвестен | already available. Иерархия, короткие тексты, состояния, фокус |
| ui-ux-pro-max | [NextLevelBuilder](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill), ~/.codex/skills/ui-ux-pro-max, SHA неизвестен | already available. search.py touch target mobile, pro-rules, ширины в tests/visual.spec.ts |
| playwright | [OpenAI skills](https://github.com/openai/skills/tree/49f948faa9258a0c61caceaf225e179651397431/skills/.curated/playwright) .tools/skills/playwright | installed locally, manual. Apache 2.0. npx доступен, проверен wrapper. Навигация и снимки через Playwright Test по прямому требованию ТЗ |
| playwright-interactive | тот же SHA | blocked. Требуется другой режим js_repl без sandbox, не включался |
| figma-implement-design, screenshot | OpenAI skills | not applicable. Нет Figma и необходимости системного снимка |

В sparse-наборе plugins отдельной лицензии на перераспространение не найдено. Использованы как локальные инструкции, без включения их файлов в поставку. Для тестовых лиц используются [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji), MIT в public/fluent-license.txt. Иконки Lucide, шрифт Inter через Fontsource. Референсы не включены в клиент.
