# TacAI — общий тактический ИИ способностей

`mods/TacAI.SC2Mod` — мод-зависимость с общими правилами тактического ИИ юнитов для crossover-модов.
Зависит только от `Void.SC2Mod` (как `VoidGhostCleanup`). Подключается зависимостью
`file:Mods/crossover-library/mods/TacAI.SC2Mod` (DocumentInfo и двоичный DocumentHeader).

## Состав (этап 1, 31.12.2026)

| Файл | Что |
| --- | --- |
| `Base.SC2Data/TriggerLibs/tac/TacCore.galaxy` | Общие правила, перенесённые из `crossover-tiberium` `TactCncAI.galaxy` без изменений (`CNCT_*` → `Tac_*`): `Tac_Single`, `Tac_Area`, `Tac_Instant`, `Tac_Heal`, `Tac_Super`, `Tac_BuffArmy`, приказы `Tac_MakeOrder`/`Tac_TryCast`, оборонительные здания из валидатора `isDefense` (RTSShared), флаг стенда `tac_scriptedOrder`. Новое: `Tac_Data` (вызов данных юнита, как у стокового AIThinkHighTemplar). |

Только нативы; стоковый `TriggerLibs/Tactical/TacticalAI` не подключается (дубли символов, см. TactCncAI).

## Общие валидаторы (этап 2, 31.12.2026)

`Base.SC2Data/GameData/TacValidatorData.xml`, родители стоковые (`HostileSearch`, `HostileSearchEmpty`
из liberty, `CasterNotForcedToMove`, `CasterLifeLT50Percent` из core):

| ID | Истина, когда |
| --- | --- |
| `TacEnemyNear{R}N{C}` | не меньше C видимых врагов (не рабочих) в радиусе R от юнита; R = 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18; C = 1–4 |
| `TacNoEnemyNear{R}` | в радиусе R таких врагов нет |
| `TacDeploy{R}` | юниту не приказано двигаться и враг ближе R |
| `TacTargetHurt` | у цели меньше 75% жизни (для `TargetValidator` лечения) |
| `TacTargetInCombat` | цель в бою по оценке ИИ (для усиления союзника) |
| `TacRetreat` | у юнита меньше 50% жизни и враг ближе 8 |

## Генератор данных

`tools/tac/tacgen.py` читает данные мода, `crossover-library` и стоковые данные Blizzard
([Talv/sc2-data](https://github.com/Talv/sc2-data)) и для каждой способности боевого юнита без тактики
выбирает правило по классу способности и её эффектам: цель-враг (`CTargetFindEnumArea` по `Abil`),
площадь (поиск и `CTargetFindBestPoint` по `CursorEffect`), лечение, усиление союзника, мгновенная в бою или по
числу врагов, переключатель, невидимость, развёртывание и свёртывание, закапывание. Перемещения в точку,
превращения между землёй и воздухом, стойки, два режима оружия и служебные способности он не трогает и
пишет причину в `plan.json`. `tools/tac/tacapply.py` вносит правки юнитов, `tools/tac/tacreport.py`
делает сводку для отчёта. Повторный прогон после правок должен дать 0 новых способностей.

## Ошибки, проверенные в игре (02.01.2027)

| Нельзя | Почему | Как надо |
| --- | --- | --- |
| `CTargetFindBestPoint` как единственная цель правила | не срабатывает никогда | `CTargetFindSet` `Sequential`: `CTargetFindEffect` с тем же эффектом, затем `BestPoint` с `DamageBase` (как `EMP`, `PsiStormNormal`) |
| `BestPoint` у способности с дальностью больше ~250 | точка не находится (250 работает, 300 нет) | `CTargetFindEnumArea` по юниту-врагу и валидатор «рядом с целью не меньше N врагов» (`WhichLocation TargetUnit`) |
| `AICasterInCombat` у юнита без оружия | всегда ложь | `TacEnemyNear8N1` или `TacEnemyNear12N1` |
| `CasterIdleOrAttacking` у юнита со своей способностью атаки | проверяет только стоковый `attack` | `AICasterInCombat` |
| способность на всю карту у неподвижного здания без `Arc 360` | здание не может повернуться к цели | `Arc 360` |
| новый `TacticalAI` юниту, у которого есть набор с его именем | старый набор перестаёт работать | перенести его правила в новый набор |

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
- `crossover-tiberium` `tib-data.SC2Mod`: `GameData/TacTacticalData.xml` (данные из генератора), отчёт `reports/TAC_TACTICAL_2026-12-31.md`.
- `crossover-allraces`: девять мод-данных зависят от TacAI, у каждого `GameData/TacTacticalData.xml`; юниты со стоковыми обработчиками Blizzard переведены на данные. Отчёт `reports/TAC_TACTICAL_2026-12-31.md`.

План по всем модам: Claude Doc «Тактический ИИ способностей для crossover-модов».
