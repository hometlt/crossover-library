# XTacAI — общий тактический ИИ способностей

`mods/XTacAI.SC2Mod` — мод-зависимость с общими правилами тактического ИИ юнитов для crossover-модов.
Зависит только от `Void.SC2Mod` (как `VoidGhostCleanup`). Подключается зависимостью
`file:Mods/crossover-library/mods/XTacAI.SC2Mod` (DocumentInfo и двоичный DocumentHeader).

## Состав (этап 1, 31.12.2026)

| Файл | Что |
| --- | --- |
| `Base.SC2Data/TriggerLibs/xtac/XTacCore.galaxy` | Общие правила, перенесённые из `crossover-tiberium` `TactCncAI.galaxy` без изменений (`CNCT_*` → `XTac_*`): `XTac_Single`, `XTac_Area`, `XTac_Instant`, `XTac_Heal`, `XTac_Super`, `XTac_BuffArmy`, приказы `XTac_MakeOrder`/`XTac_TryCast`, оборонительные здания из валидатора `isDefense` (RTSShared), флаг стенда `xtac_scriptedOrder`. Новое: `XTac_Data` (вызов данных юнита, как у стокового AIThinkHighTemplar). |

Только нативы; стоковый `TriggerLibs/Tactical/TacticalAI` не подключается (дубли символов, см. TactCncAI).

## Как подключить

1. По умолчанию — данными, без Galaxy: `CTacticalOrder`/`CTacticalSet` с `Abil`, `TargetFind`
   (`CTargetFindBestPoint` для ударов по площади), `Validator`. Юниту — `TacticalAI` = id набора и
   пустой `TacticalAIThink`: тогда игра сама выполняет данные (как стоковые Marine, Stalker, Banshee и
   юниты All Races Custodes/Riddler). Для невидимости и закапывания есть стоковые шаблоны с `unitLink`:
   `TacticalCloakSharedOn/Off`, `TacticalCloakThreatSearch(Empty)`, `UnitThreatens`.
2. Galaxy — только где нужен порог, который данные не выражают. Мод добавляет зависимость от XTacAI,
   в своей Galaxy-библиотеке пишет `include "TriggerLibs/xtac/XTacCore"` и называет свою функцию
   `AIThink*` в `TacticalAIThink` юнита; функция сначала вызывает `XTac_Data(aiUnit)`, затем правила `XTac_*`.

## Кто использует

- `crossover-tiberium` `tib-data.SC2Mod`: `TactCncAI.galaxy` включает `XTacCore`; правила фракций (`CNCT_Think*`) и диспетчер `AIThinkCNCTactical` остались в Tiberium.
- `crossover-allraces`: юниты Synoid, UED, Tal'Darim, Umojan, Hybrids со стоковыми обработчиками Blizzard переведены на данные (без зависимости от XTacAI), см. `crossover-allraces/reports/XTAC_TACTICAL_2026-12-31.md`.

План по всем модам: Claude Doc «Тактический ИИ способностей для crossover-модов».
