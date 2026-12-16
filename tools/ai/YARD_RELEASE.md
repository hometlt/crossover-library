# Автоматический выпуск строителя и вторая база, 13.12.2026

Владелец crossover-library. [Каталог 21 фракции и трёх штатных рас](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/profiles.json>) · [Инвентаризация](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/profiles-inventory.json>) · [Исходники и пакеты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/arrival-release/manifest.json>) · [Тесты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/arrival-tests.log>).

## Уточнение прежних результатов

В [контрольном экспорте](PROFILE_CONTACT.md) у двора были кнопки выпуска с временем 0. Стенд их отбрасывал, после чего модель могла выбрать расширение без выездного строителя. Это объясняет, почему прежние две базы не доказывали развёртывание. Известное ограничение относится к стенду. Ошибка в данных мода или клиенте этим не доказана.

Теперь данные ConstructionData связывают abilityBuildAdvanced и abilityTrain с одним двором. В обеих цепочках подготовка Specialize20 стоит 50 минералов. Заряд Train1 длится 21 с, завершение направляет приказ TrainIO на команду с индексом 19. У Train20 нулевое время и поправка −50 к цене бойца 50. Стенд использует одну занятую очередь и одно списание. В сыром каталоге сохранены исходные время и требование Release. Только в автономном сценарии для доказанной связки эти этапы объединены по времени заряда, как при оценке MakeTime в EnginePortSC2. Стенд не воспроизводит покадровую работу движка эффектов SC2. Период проверки поведения 1/16 с и параллельная работа первичной и вспомогательной очередей отдельно не проверялись.

В [сравнении](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/before.json>) проверены прежние правила расходов уже с новой подготовкой. Отдельно испытаны [полный резерв в пути](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/reserve-check.json>) и [половина резерва в пути](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/travel-check.json>), оба с половиной цены во время выпуска. При полном резерве все шесть баз завершились к 656 с, у Nod пропало преимущество по подтверждённым ответам на GDIOrca. При половинном в наземной ветке Scrin к 720 с вторая база не готова.

## Выбранный вариант

При [резерве с выезда](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/depart-check.json>) у Nod в обеих ветках получилось по 14 подтверждённых прямых ответов на Orca. В [итоговом варианте](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/arrival-check.json>) двор учитывает подготовку и удерживаемый заряд при проверке повторного заказа. В пути деньги доступны армии. Во время развёртывания на месте ИИ резервирует средства на базу. Отдельной проверки ID фракции в Galaxy нет.

| Сценарий | Снабжение 6, 8, 10 мин | Армия / ПВО в 600 с | Банк М / Г | Исследование, с | Вторая база, с |
|---|---|---:|---:|---:|---:|
| [Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/arrival-Nod.json>), земля | 44/56, 61/80, 79/96 | 35 / 16 | 130 / 343 | 455 | 658 |
| Nod, воздух | 44/56, 63/72, 85/88 | 39 / 21 | 65 / 493 | 455 | 627 |
| [GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/arrival-GDI.json>), земля | 41/56, 62/72, 76/88 | 28 / 8 | 220 / 65 | 435 | 645 |
| GDI, воздух | 42/56, 58/72, 74/96 | 29 / 17 | 50 / 315 | 440 | 665 |
| [Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/arrival-Scrin.json>), земля | 37/50, 49/62, 67/74 | 24 / 1 | 370 / 180 | 540 | 686 |
| Scrin, воздух | 37/50, 52/62, 68/86 | 22 / 7 | 115 / 258 | нет к 600 | 674 |

ПВО в таблице считается по маске атаки. Отдельная проверка прямого ответа на GDIOrca прошла у трёх фракций. Это оценка состава по каталогу, боёв с Orca здесь нет. Production600 прошли 5/6. Наблюдение до 720 с продолжает ту же симуляцию без пересмотра оценки за 600 с. По две базы у всех шести. У Scrin выпуск Explorer обычный, в обеих ветках снабжение на пределе с 48 по 67 с. Дальше проверить конкуренцию за минералы при подготовке StasisChamber. Для остальных 18 фракций в этой серии проверен экспорт. Матчи SC2 не запускались.

## Воспроизведение

Из tools/ai. Для повторного экспорта сначала восстановить временные ссылки на пакеты и очередь по [описанию](PROFILE_CONTACT.md). Сценарии можно повторить сразу по сохранённому profiles.json. Код статуса 1 в итоговом отчёте означает наличие открытой ветки. Проверять строки, не считать один exit code доказательством.

```powershell
$pr='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release'
$ct=Join-Path (Split-Path $pr) contact
$cp='C:/Temp/crossover-library/contact'
$p='C:/Temp/crossover-library/yard-release/repeat'
New-Item -ItemType Directory $p -ErrorAction Stop
$env:TMP=$env:TEMP=$p
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MODKITX_SC2_ROOT='C:/Apps/StarCraft II'
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/multiverse/runtime/provider/dist/kernel.wasm"
$tsx="$env:MODKIT_ROOT/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD"
$phase='UED,UPLL,TerU,PrTD,ZHBR,Dragon,Keir,Gen,Xayi,Synd,BWTe,BWPr,BWZe,Luxoria,Human,NightElf,Orc,Undead,Nod,GDI,Scrin'.Split(',')
$scope=@($phase|ForEach-Object {"--race=$_"})
node game/build-tech-targets.mjs "$cp/current.json" "$p/profiles.json" '--casc=C:/Apps/StarCraft II' --battle-facts --trace-requirements --race=Terr --race=Prot --race=Zerg @scope --profile-fixture=UED --profile-fixture=Dragon --profile-fixture=Nod --profile-fixture=GDI --profile-fixture=Scrin *> "$p/profiles.log"
Get-Content "$p/profiles.log" -Tail 10
if($LASTEXITCODE){exit $LASTEXITCODE}
node sim/matchup-inventory.mjs "$p/profiles.json" "$p/profiles-inventory.json"
$env:VISE_TRACE_PRODUCTION='1'
$env:VISE_TRACE_EXPANSION='1'
foreach($race in 'Nod','GDI','Scrin'){
  & $tsx sim/runtime-map.ts --production-campaign "$pr/profiles.json" "$p/$race.json" "--race=$race"
}
node sim/production-checkpoints.mjs "$p/check.json" "--catalog=$pr/profiles.json" --target=GDIOrca "$p/Nod.json" "$p/GDI.json" "$p/Scrin.json" --uniform
$env:VISE_YARD_RELEASE=$pr
$env:VISE_PROFILE_COMPARISON=$env:VISE_CONTACT=$ct
$env:VISE_GLOSSARY_NOD=$env:VISE_GLOSSARY_TIB=Join-Path (Split-Path $pr) yard-start/readback.json
$env:VISE_GLOSSARY_INVENTORY="$pr/profiles-inventory.json"
$tests=(Get-ChildItem .,game,sim -File -Filter 'test-*.mjs').FullName
node --test --test-concurrency=2 @tests
```
