# Влияние дополнительных производителей на расход ресурсов ViseAI

15 декабря 2026 г. · [Экономика до этой правки](ECONOMY21.md) · [Руководство](../../mods/ViseAI.README.md)

## Изменение

В [Army.galaxy](Army.galaxy) скорректированы два ограничения. Ветка с производителями, которые расходуются при обучении бойцов, проверяет отсутствие свободных производителей и альтернатив. При свободном бюджете свыше двух порогов избытка она разрешает до трёх производящих баз на одну добывающую базу вместо двух. Для команд с общими зарядами число дополнительных источников зависит от избытка минералов и количества баз. Проверки наличия продукта в армии, доступного газа и нехватки зарядов сохранены. Решение не содержит идентификаторов фракций.

[Состав установки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/sha256.json>) · [Проверка на копии](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/candidate.log>) · [Проверка после установки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/installed.log>). С предыдущей поставкой различается только ViseAI.SC2Mod/Base.SC2Data/TriggerLibs/Vise/Army.galaxy. Владелец доказательств crossover-library.

## Измерения WASM

В каждой ячейке сначала контроль, затем результат с изменением. Сигнал об авиации подан на 241 с. Минералы измерены в конце 14-й минуты. Подсчёт бойцов не учитывает их индивидуальную боевую ценность.

| Сценарий | Бойцы на 600 с | Бойцы на 840 с | Минералы на 840 с | Завершено исследований на 840 с |
|---|---:|---:|---:|---:|
| Keir, земля | 50 → 50 | 116 → 121 | 710 → 370 | 6 → 6 |
| Keir, авиация | 49 → 49 | 95 → 95 | 270 → 270 | 5 → 5 |
| BWZe, земля | 55 → 55 | 134 → 174 | 3020 → 250 | 3 → 3 |
| BWZe, авиация | 44 → 44 | 124 → 168 | 2720 → 460 | 3 → 3 |

В воздушной ветке BWZe к 840 с остаётся 86 бойцов с ПВО в обоих случаях. Новые бойцы усилили наземную часть. У Keir прирост также виден позже 600 с. На 600 с в наземной ветке остаётся 2290 минералов. [Контроль BWZe](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/before/BWZe.json>) · [Контроль Keir](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/before/Keir.json>) · [Проверка пяти фракций](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/affected.json>) · [Архив результатов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/affected.zip>).

Штатный Zerg с воздушным сигналом накопил 6085 минералов при 21 бойце к 840 с. Все замеры по 840 с совпали со [старым Army.galaxy](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/before/Zerg.json>). На 595 с единственным включённым готовым вариантом с ПВО была Queen. В наборе вариантов стенда были также Zergling, Roach и Ultralisk. Тест проверяет сдвиг состава и наличие выпуска, а не оптимальность расхода. Следует проверить доступность остальных ветвей на полной карте. У Luxoria в контроле на 600 с осталось 1365 минералов и 70 газа, 80 из 90 наблюдений очередей между 480 и 595 с показывают занятость. [Трасса Luxoria](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/before/Luxoria.json>).

## Ограничения стенда

Офлайн-стенд сохраняет UID даже после расходования производителя. На 788 с BWZe достиг [лимита 384](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/evidence/bwze-capacity.log>). Повтор старого Army.galaxy с 512 слотами совпал с исходным по всем полям обеих веток. Расширение для любых автоматически создаваемых юнитов привело к [превышению лимита ячеек GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/evidence/gdi-state-cells.log>) из-за ремонтных дронов. В [runtime-map.ts](sim/runtime-map.ts) оставлено 512 слотов для длинного сценария с производителями, которые расходуются при обучении, у остальных 384. GDI повторил обе исходные ветки полностью. Проверка переполнения остаётся включённой.

Сценарии BWZe, Xayi, Keir, GDI и штатного Zerg повторены на окончательном стенде. Остальные участники проверяются отдельно на предыдущей версии распределения памяти с тем же Army.galaxy. В их каталогах нет автоматически создаваемых производителей, обе версии выделяют 384 слота. Хеши стендов различаются. Нельзя объединять их в отчёт с единым хешем.

## Повтор

Используйте команды [Economy21](ECONOMY21.md) с каталожными данными того же набора. Для пяти повторов задайте переменную $races перед циклом производства.

```powershell
$races='Keir','BWZe','GDI','Xayi','Zerg'
```

Для подробной трассы задайте VISE_TRACE_PRODUCTION=1 перед запуском. Для сравнения со старой версией в отдельной копии tools/ai используйте [предыдущий Army.galaxy](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/Army.galaxy>) и тот же стенд. Сверяйте checkpoints, research840.checkpoints и завершённые исследования. Для повторной проверки всей очереди возьмите game/phase-one.json. SC2 не запускался. Проверки Amphion с лабораторией относятся к версии до изменения Army.galaxy.

## Результаты от 13.12.2026

Владелец crossover-library. [Семь новых пар Production600](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/source-capacity/seven.json>) прошли контроль устойчивого выпуска, баланса, одного исследования, роста числа и доли новых бойцов ПВО против GDI Orca после сигнала на 240 с. Во всех 14 мирах одинаковы хеши Galaxy, ядра, программы запуска и зависимостей Runtime. [Смешанная сводка](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/source-capacity/mixed-21.json>) включает ещё 14 [предыдущих пар](PRODUCTION_DIRECT_EFFECTS.md). Строгий результат 17/21, открыты Synd, NightElf, Orc, Undead. Полноценного боя и проверки SC2 здесь нет.

| Фракция и сигнал | Бойцы к 600 с, было → стало | Минералы, было → стало | Газ к 600 с | Снабжение на 6, 8, 10 мин | Исследование, с |
|---|---|---|---|---|---|
| [BWZe](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/source-capacity/final-BWZe.json>), земля | 35 → 49 | 4450 → 2405 | 735 | 36/52, 56/66, 83/96 | 365 |
| BWZe, воздух | 30 → 41 | 4350 → 2230 | 560 | 36/52, 56/66, 83/104 | 365 |
| [Keir](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/source-capacity/final-Keir.json>), земля | 35 → 45 | 3545 → 2405 | 260 | 40/72, 56/90, 88/108 | 459 |
| Keir, воздух | 35 → 47 | 3010 → 2190 | 138 | 40/72, 57/90, 89/108 | 456 |

В Army.galaxy выбор дополнительного производителя опирается на связь между главным зданием и создаваемым производителем. После освоения продукта на двух базах при избытке минералов можно поставить до одной дополнительной копии на добывающую базу. Economy.galaxy учитывает занятые площадки. У BWZe на 411 и 518 с завершены два дополнительных Hatchery, к концу у них 13 и 5 личинок за весь период. Добывающих баз осталось две. Для основной армии ПВО подтверждены 29 → 35 новых Hydralisk при смене сигнала. Сохраняется [ограничение формулы BW](PRODUCTION_DIRECT_EFFECTS.md).

У Keir четыре Edifice достигали предела. ИИ может добавить ещё до двух источников для освоенного и доступного по ресурсам продукта при нехватке зарядов. В воздушной ветке дополнительные здания на 380 и 395 с дали 11 зарядов, все израсходованы. Суммарное ожидание производителей сократилось с 349 до 293 секунд. Прямое ПВО при смене сигнала составило 31 → 43. Стенд теперь помнит дефицит по продукту и выбранному запасу до 30 с или успешного заказа, как EnginePortSC2. Сравнение включает исправление стенда и изменение Galaxy.

Первый вариант задерживал второй Xayid Den с 260 до 294 с и снижал наземный результат с 46 до 43. Дополнительная проверка свободного производителя ограничена главными зданиями. После правки у Xayi, Human, Nod, GDI и Scrin совпали все приказы, события и контрольные точки с [исходным контролем](PRODUCTION_21.md). Первая единица Worm разрешена в такт готовности Den по полю start. Проверка capacity учитывает предел по времени появления, интервал и лимит выдачи зарядов и допустимого потребителя. Для личинок granted отражает появление, spent ведётся только для зарядов.

Открыты расход остатка свыше 2000 минералов у обеих фракций, простои Human, проверка размещения у минеральной линии и доступности приказа блуждающей личинке в реальном движке. Решения владельцев по [ошибкам фракций](FACTION_BALANCE_FINDINGS.md) остаются отдельными.

## Передача Runtime

[Манифест](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/source-capacity/release/manifest.json>) с SHA-256 `1663828f6965547f447eef6b7f43ea9aa4328eb2e46cf35a0f809ff3874f583f`. packageSet `1eb5c887a0887518021a7f872ed565a60d68f8a9d923bf6c88676b9d84b2277b`. Идентичность проверять по манифесту, в рабочем дереве есть незакоммиченные файлы. [Исходники](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/source-capacity/release/source>) содержат 66 входов, включая файлы Production600. Из них повторены [59 файлов пакетов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/source-capacity/release/packages>), [оплата](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/source-capacity/release/batches.json>) и [выпуск](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/source-capacity/release/completion.json>) восьми бойцов по пяти командам. Хеши совпали. Из снимка запущены GDI и Scrin. [Статика](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/source-capacity/release/galaxy-check.log>) дала 0 замечаний, [171 тест](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/source-capacity/node.log>) прошёл. Снимок для интеграции, прежний контроль S173 сохранён. Проверка бюджета на цикле 3730 и полные матчи остаются у Runtime.

Для повторения сборки и партий использовать [рецепт S168](VISE_RUNTIME_S168.md) с release как $ev и значением catalog из manifest.json вместо $ev/catalog.json. Для семи пар из PowerShell использовать свободные имена выходов.

```powershell
$root='C:/Projects/ModKit/.temp/Owners/crossover-library/retained'
$pr="$root/source-capacity"
$direct="$root/direct-effects"
$prior="$root/production-study"
$p='C:/Temp/crossover-library/source-capacity'
New-Item -ItemType Directory -Force -Path $p
$env:TMP=$env:TEMP=$p
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MODKITX_SC2_ROOT='C:/Apps/StarCraft II'
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/multiverse/runtime/provider/dist/kernel.wasm"
$env:VISE_TRACE_PRODUCTION='1'
$tsx="$env:MODKIT_ROOT/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD"
Set-Location "$pr/release/source"
$group='BWZe','Keir','Xayi','Human','Nod','GDI','Scrin'
foreach($race in $group){
  $catalog="$prior/commands.json"
  if($race -in 'BWZe','Keir'){ $catalog="$direct/floor.json" }
  if($race -eq 'Xayi'){ $catalog="$prior/battle21.json" }
  & $tsx sim/runtime-map.ts --production-campaign $catalog "$p/final-$race.json" "--race=$race"
  if($LASTEXITCODE){throw $race}
}
$trials=@($group|ForEach-Object {"$p/final-$_.json"})
node sim/production-checkpoints.mjs "$p/seven.json" "--catalog=$direct/floor.json" "--catalog=$prior/commands.json" "--catalog=$prior/battle21.json" --target=GDIOrca @trials
```
