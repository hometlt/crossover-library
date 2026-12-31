# TacAI — общий тактический ИИ способностей

`mods/TacAI.SC2Mod` — мод-зависимость с общими правилами тактического ИИ юнитов для crossover-модов.
Зависит только от `Void.SC2Mod` (как `VoidGhostCleanup`). Подключается зависимостью
`file:Mods/crossover-library/mods/TacAI.SC2Mod` (DocumentInfo и двоичный DocumentHeader).

## Состав (этап 1, 31.12.2026)

| Файл | Что |
| --- | --- |
| `Base.SC2Data/TriggerLibs/tac/TacCore.galaxy` | Общие правила, перенесённые из `crossover-tiberium` `TactCncAI.galaxy` без изменений (`CNCT_*` → `Tac_*`): `Tac_Single`, `Tac_Area`, `Tac_Instant`, `Tac_Heal`, `Tac_Super`, `Tac_BuffArmy`, приказы `Tac_MakeOrder`/`Tac_TryCast`, оборонительные здания из валидатора `isDefense` (RTSShared), флаг стенда `tac_scriptedOrder`. Новое: `Tac_Data` (вызов данных юнита, как у стокового AIThinkHighTemplar). |

Только нативы; стоковый `TriggerLibs/Tactical/TacticalAI` не подключается (дубли символов, см. TactCncAI).

## Как подключить

1. По умолчанию — данными, без Galaxy: `CTacticalOrder`/`CTacticalSet` с `Abil`, `TargetFind`
   (`CTargetFindBestPoint` для ударов по площади), `Validator`. Юниту — `TacticalAI` = id набора и
   пустой `TacticalAIThink`: тогда игра сама выполняет данные (как стоковые Marine, Stalker, Banshee и
   юниты All Races Custodes/Riddler). Для невидимости и закапывания есть стоковые шаблоны с `unitLink`:
   `TacticalCloakSharedOn/Off`, `TacticalCloakThreatSearch(Empty)`, `UnitThreatens`.
2. Galaxy — только где нужен порог, который данные не выражают. Мод добавляет зависимость от TacAI,
   в своей Galaxy-библиотеке пишет `include "TriggerLibs/tac/TacCore"` и называет свою функцию
   `AIThink*` в `TacticalAIThink` юнита; функция сначала вызывает `Tac_Data(aiUnit)`, затем правила `Tac_*`.

## Кто использует

- `crossover-tiberium` `tib-data.SC2Mod`: `TactCncAI.galaxy` включает `TacCore`; правила фракций (`CNCT_Think*`) и диспетчер `AIThinkCNCTactical` остались в Tiberium.
- `crossover-allraces`: юниты Synoid, UED, Tal'Darim, Umojan, Hybrids со стоковыми обработчиками Blizzard переведены на данные (без зависимости от TacAI), см. `crossover-allraces/reports/TAC_TACTICAL_2026-12-31.md`.

План по всем модам: Claude Doc «Тактический ИИ способностей для crossover-модов».
