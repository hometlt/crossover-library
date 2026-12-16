# Production600 и лимиты производства

13.12.2026. Владелец crossover-library. [Сводка по парам с хешами каждого входа](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster/summary.json>) и [проверка журналов](sim/production-checkpoints.mjs). Один прогон моделирует 600 секунд с исходными рабочими и банком. В 240 с сценарий подаёт сигнал, одинаковый по стоимости, с разным типом угрозы. Движение войск, реальная разведка, потери и победа в матче не моделируются. Выбрана одна доступная ветка исследований, проверяются оплата и завершение по таймеру. Эффект улучшения в бою не проверялся.

## Пары

Показано число готовых бойцов и сколько из них имеют возможность атаковать воздух по каталогу. Для зачёта после сигнала должны вырасти и число, и доля таких бойцов. Зачёт относится к составу, он не доказывает урон или успешное отражение налёта. У отдельных юнитов, в частности Buoy и AcolyteLU, расчёт прямого урона ещё неполон.

| Фракция | Земля, всего / ПВО | Воздух, всего / ПВО | Завершение исследования, с | Пара |
|---|---|---|---|---|
| [Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-timing/study-Nod.json>) | 33 / 15 | 33 / 21 | 465 / 465 | зачёт |
| [GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-timing/study-GDI.json>) | 27 / 10 | 24 / 16 | 385 / 385 | зачёт |
| [Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-timing/study-Scrin.json>) | 18 / 8 | 18 / 12 | 540 / 540 | зачёт |
| [UPLL](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-general/final-UPLL.json>) | 50 / 27 | 57 / 39 | 496 / 470 | зачёт |
| [Human](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster/cap-Human.json>) | 28 / 28 | 28 / 28 | 418 / 418 | открыта |
| [BWPr](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster/first-BWPr.json>) | 41 / 19 | 41 / 21 | 445 / 445 | зачёт |
| [Gen](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster/first-Gen.json>) | 38 / 19 | 40 / 36 | 386 / 386 | зачёт |
| [PrTD](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster/first-PrTD.json>) | 44 / 5 | 52 / 17 | 455 / 480 | зачёт |
| [TerU](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster/first-TerU.json>) | 33 / 25 | 33 / 33 | 526 / 456 | зачёт |
| [Luxoria](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster/direct-Luxoria.json>) | 37 / 16 | 46 / 41 | 440 / 535 | зачёт |
| [Synd](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster/direct-Synd.json>) | 89 / 89 | 89 / 89 | 386 / 386 | открыта |
| [ZHBR](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster/direct-ZHBR.json>) | 28 / 14 | 30 / 26 | 533 / 533 | зачёт |
| [Xayi](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster/expanded-Xayi.json>) | 46 / 24 | 49 / 47 | 450 / 450 | зачёт |

11 из 13 пар прошли. У Human и Synd доля ПВО уже 100% в наземном контроле, оба результата открыты. Сводная команда ожидаемо возвращает код 1. Из 21 ещё остаются UED, Dragon, Keir, BWTe, BWZe, NightElf, Orc и Undead.

В сводку входят [предыдущие прогоны Tiberium](VISE_TIMING.md) и [UPL](PRODUCTION_WORKERS.md). Версии runner различаются. По каждой паре отдельно сопоставлены начальные условия, действия до сигнала, производство по минутам, доступные ресурсы, количество и источник заказа до появления каждого бойца. В сводке нет подмены пропущенных сценариев зачётом из другого теста.

## Hyperwar

В [таблице мода](<C:/Apps/StarCraft II/Mods/crossover-warcraft/mods/Hyperwar-Versus-Vise-Data.SC2Mod/Base.SC2Data/GameData/UserData.xml:18>) лимит по умолчанию равен одному. Предел для HERO равен трём. [Применение через TechTreeSetProduceCap](<C:/Apps/StarCraft II/Mods/crossover-warcraft/mods/Hyperwar-Versus-Vise-Data.SC2Mod/Base.SC2Data/Lib05CD674A.galaxy:270>) и [вызов инициализатора](<C:/Apps/StarCraft II/Mods/crossover-warcraft/mods/Hyperwar-Versus-Vise-Data.SC2Mod/Base.SC2Data/LibCFF4924D.galaxy:307>) установлены по исходникам. Вызов в конкретном матче пока не подтверждён.

[Порт игры](EnginePortSC2.galaxy#L1989) запрашивает у игрока положительные лимиты типа и технических псевдонимов до выбора рецепта и перед приказом. Запреты и достаточность места для всей партии окончательно проверяет игра. В симуляторе [лимиты четырёх фракций](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster/limits.json>) берутся из таблицы и TechAliasArray. Состояние включает живые единицы и очередь. Проверка для уровня расы, слотов по эпохам, гибели и воскрешения ещё нужна.

[Контроль четырёх алтарей и два автономных мира](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster/cap-Human.json>). В обособленной пробе с достаточным банком и снабжением заказы Hamg, Hmkg и Hpal приняты, повторный Hamg и четвёртый герой Hblm отклонены без списания. В обоих автономных мирах три разных героя, по 25 hrif и улучшение Rhra на 418 с. В прежнем отчёте три Hamg были ошибкой модели ограничений. Нет оснований менять баланс мода.

[Бюджет пяти команд](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster/budget.json>) проверен в 22 случаях. Та же команда тестирует взятый из игрового Galaxy код проверки положительных лимитов с подставленными значениями нативных функций. Статическая проверка собранного пакета охватила 42 файла с 114 библиотеками, замечаний нет. Прошли 154 теста Node. Нативная игра не запускалась, установленный пакет не менялся.

## Расширение стенда

У Synoid главный дом размещает удалённые постройки и газ через обычный путь строительства. Пристройки с нулевой дальностью сюда не попадают. Для автоматически порождённых производителей проверяется родитель, после расходования завершённый заказ остаётся в истории, время простоя больше не накапливается. В таких сценариях выделено 256 идентификаторов вместо 192. Первый повтор Xayid достиг прежнего предела.

## Повтор в PowerShell из tools/ai

Входы [общей очереди](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster/catalog.json>) и Hyperwar сохранены отдельно. Первый экспорт был до изменения экспорта лимитов. Для воспроизведения точных входных хешей взять сохранённые файлы. Следующие команды используют свободный рабочий каталог. Отчёт с кодом 1 может содержать полный незачтённый результат. Проверять наличие файла и статус каждой пары.

```powershell
$dev='C:/MKTEMP/viseai-mcv-21'
$res='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-timing'
$pr=$p='C:/Temp/crossover-library/production-roster/repeat'
New-Item -ItemType Directory $p
$env:TEMP=$env:TMP=$p
$env:MULTIVERSE_KERNEL_WASM='C:/Projects/ModKit/multiverse/runtime/provider/dist/kernel.wasm'
$tsx='C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD'
$phase='UED','UPLL','TerU','PrTD','ZHBR','Dragon','Keir','Gen','Xayi','Synd','BWTe','BWPr','BWZe','Luxoria','Human','NightElf','Orc','Undead','Nod','GDI','Scrin'
$scope=$phase | ForEach-Object { '--race='+$_ }
node game/build-tech-targets.mjs "$dev/catalog-source.json" "$pr/catalog.json" '--casc=C:/Apps/StarCraft II' --battle-facts --trace-requirements @scope
node game/build-tech-targets.mjs "$dev/catalog-source.json" "$pr/limits.json" '--casc=C:/Apps/StarCraft II' --battle-facts --trace-requirements --race=Human --race=NightElf --race=Orc --race=Undead
& $tsx sim/runtime-army-mix.mts "$res/catalog.json" "$pr/budget.json" --batch-contract
$env:MODKIT_ROOT='C:/Projects/ModKit';$env:MODKITX_SC2_ROOT='C:/Apps/StarCraft II'
node mods/make-ai-switch.mjs --vise-data "$p/packages"
if($LASTEXITCODE){exit $LASTEXITCODE}
node mods/make-ai-switch.mjs --vise "$p/packages"
if($LASTEXITCODE){exit $LASTEXITCODE}
& $tsx sim/check-game-build.ts "--vise=$p/packages/ViseAI.SC2Mod/Base.SC2Data/TriggerLibs/Vise" *> "$p/galaxy.log";$rc=$LASTEXITCODE;Get-Content "$p/galaxy.log" -Tail 7;exit $rc
& $tsx sim/runtime-map.ts --production-campaign "$pr/limits.json" "$pr/cap-Human.json" --race=Human
foreach ($race in 'TerU','BWPr','Gen','PrTD','Xayi','Synd','Luxoria','ZHBR') {
    & $tsx sim/runtime-map.ts --production-campaign "$pr/catalog.json" "$pr/first-$race.json" "--race=$race"
}
$trials=@("$res/study-Nod.json","$res/study-GDI.json","$res/study-Scrin.json","$res/../production-general/final-UPLL.json","$pr/cap-Human.json")+(Get-ChildItem "$pr/first-*.json").FullName
node sim/production-checkpoints.mjs "$pr/summary.json" @trials
```
