# User

> **07.12.2026 — обязательное решение владельца для каждого нового чата:** [BUSINESS_ARCHITECTURE.md — актуальная граница Core/Professional и порядок продолжения](https://github.com/co-va/core/blob/staging/BUSINESS_ARCHITECTURE.md). Прикладная бизнес-логика Professional, в том числе склад и себестоимость, переносится в Professional; Core — общая платформа и хранение фактов. Старые указания об обратном исторические. Не выпускать в main до отдельного решения владельца. Не начинать заново.


Independent User application frontend.

Backend/API remains in `co-va/core` and is consumed over HTTPS.

Source extraction baseline: `co-va/core` staging.

[Текущий интерфейс User в staging](PROJECT_STATE.md#18122026--текущий-интерфейс-user-в-staging): экраны, нижняя навигация и просмотр записи. Общие правила компонентов не задают одинаковую компоновку User и Professional.
