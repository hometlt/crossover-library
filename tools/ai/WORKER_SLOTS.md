# Производство через личинок и общие очереди, 13.12.2026

Владелец crossover-library. [Контроль до правки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/worker-slots/before.json>) · [Параллельное строительство без проверки дохода](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/worker-slots/overlap.json>) · [Итоговый вариант](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/worker-slots/guard.json>) · [Повтор на семи фракциях](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/worker-slots/verified/panel.json>) · [Стоимость и очереди на прежнем составе 21 фракции](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/worker-slots/values.json>).

## Результаты

В Army.galaxy при двух и более добывающих базах разрешена параллельная стройка зданий, которые порождают производителя по каталогу. Если уже есть стройка, нужны свободные минералы сверх ARMY_Surplus после резерва технологий и недавнее поступление газа при EcoGasNeed. Использован прежний интервал ArmyGasRecentUntil в 20 с. Сохранены проверка свободных производителей и лимит двух зданий на добывающую базу. Одновременно строится не больше одного на базу по общему числу, без привязки каждого к отдельному месту. Из экспортированных типов баз источники личинок обнаружены у BWZe и Zerg. Имена фракций в условии отсутствуют.

| BWZe к 600 с | До | После |
|---|---:|---:|
| Бойцы против земли | 49 | 52 |
| Бойцы против воздуха | 41 | 45 |
| Из них с возможностью атаки воздуха в воздушной ветке | 35 | 39 |
| Оценка состава по каталогу против земли, минералы / газ | 2675 / 725 | 2900 / 800 |
| Оценка состава по каталогу против воздуха, минералы / газ | 2775 / 875 | 3075 / 975 |
| Остаток минералов, земля / воздух | 2405 / 2230 | 2010 / 1810 |
| Готовность четвёртой HatcherySCBW, с | 518 | 456 |

Исследование завершилось на 365 с в обеих ветках до и после. Самый длинный разрыв между поступлениями бойцов остался 69 с. На 420 с 8 вместо 9 бойцов в обеих ветках. Нужна проверка уязвимости в этот период. Зачёт по 19 целям сохранён. Это оценка состава, без боя. Уменьшение порога первого дополнительного здания до ARMY_Spare давало 58 бойцов против земли, но при отдельном применении исчезал рост ПВО в абсолютных числах. Сохранён порог ARMY_Surplus.

У штатных Zerg до проверки дохода количество бойцов снижалось с 22/25 до 20/22. После проверки обе записи rows совпали с контролем. С 360 с суммарная добыча газа у них остаётся 580, с 420 с газовых мест 0, к 600 с банк газа 305/330. Недавний доход служит консервативным ограничением дополнительной стройки, он может отсутствовать и при достаточном запасе. Отдельно проверить остановку добычи, в том числе при исчерпании узла.

## Undead

[23 варианта с контролем](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/worker-slots/undead.json>) · [Исходный запуск](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/worker-slots/control-Undead.json>) · [Проба priority](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/worker-slots/priority-Undead.json>) · [Патч только для воспроизведения на outpost-confirm-release](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/worker-slots/priority.patch>). Каталог с исправлениями владельцев на копиях из [предыдущей серии](OUTPOST_CONFIRM.md). Ни одна экспериментальная правка газа или оплаты второй Crypt не принята.

В воздушной ветке в двух Crypt 249 с занимают добытчики Ghoul, 150 с прочие заказы, 53 с очереди пусты. Из 23 пар 8 прошли первичные условия, включая контроль. В priority отдельные рабочие газа постепенно нанимались после заполнения половины мест минералов. Первый боец вышел на 284 вместо 324 с. Минутные проверки роста пройдены. Против воздуха стало 4 бойца ПВО вместо 3, но к 600 с готов лишь один герой вместо трёх. Оценка готовой армии снизилась с 1300/500 до 900/400. Против земли разрыв выпуска вырос с 54 до 84 с, вторая база появилась на 581 вместо 513 с. Следующий эксперимент должен учитывать цену и время заказа героя в отдельной очереди.

В production-checkpoints добавлены readyUnitValue на 360, 480, 600 с и sharedQueues с секундами добытчиков, прочих продуктов, пустой очереди и ожидания. Учитывается цена готовых юнитов по каталогу без дополнительных комиссий, возвратов и незаконченных заказов. Время общей очереди суммируется по производителям, в том числе одноразовым. Прочие продукты могут быть снабжением. Стоимость сама по себе не доказывает боевое преимущество.

## Передача

[Сборка и хеши](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/worker-slots-release/manifest.json>) · [Завершения партий](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/worker-slots-release/completion.json>) · [208 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/worker-slots/tests.log>) · [Проверка газа WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/worker-slots/gas.log>). Исправлена изолированная проверка runtime-gas-balance.mts, в которой отсутствовали объявления состояния газового баланса и модели двора. Добавлены проверки на разных уровнях заполнения рабочих мест и для двух баз. Сборка worker-slots-release воспроизведена из 74 исходников. Из 59 файлов пакетов относительно outpost-confirm-release изменён только Army.galaxy. SHA-256 набора 3e7628fe8da98d0ae2776ea54e689a57b3822027be17510f611c368d00f68df7.

В повторе 7/7 пар Production600 и по 19 оценок целей на пару. У Zerg, Undead, Keir, Nod, GDI, Scrin все rows совпали с контролем. [Проверка второй базы к 720 с](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/worker-slots/verified/expansion.json>) прошла у всех шести веток Тибериума. Полный запуск 21 фракции на этой сборке ещё не выполнен. SC2 не запускался.

## Повтор

Использовать окружение [JOINT_AIR](JOINT_AIR.md) и свободный каталог вывода. Для соответствия сравниваемым версиям использован один экспорт supply-roster. Зависимости XML отдельных копий Synd и Hyperwar не установлены. Перед новым полным прогоном обновить графы по пакетам worker-slots-release.

```powershell
$ai="$pr/worker-slots-release/source"
Set-Location $ai
$facts="C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-roster/facts.json"
$w="C:/Temp/crossover-library/worker-slots/replay"
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TEMP=$env:TMP=$w
& $tsx sim/runtime-gas-balance.mts
$phase='BWZe,Zerg,Undead,Keir,Nod,GDI,Scrin'.Split(',')
$env:VISE_TRACE_PRODUCTION='1';$env:VISE_TRACE_EXPANSION='1'
$phase |ForEach-Object -Parallel {
 Set-Location $using:ai;$d=$using:w;$r=$_
 & $using:tsx sim/runtime-map.ts --production-campaign $using:facts "$d/$r.json" "--race=$r" *> "$d/$r.log"
 if(!(Test-Path "$d/$r.json")){Get-Content "$d/$r.log" -Tail 8;throw $r}
 "$r $LASTEXITCODE"
} -ThrottleLimit 4
$targets=@('--target=GDIOrca') + @(node -e 'let a=require(process.argv[1]);for(let r of ["Terr","Zerg","Prot"])for(let t of a[r].types)if(t.combat?.flies&&t.battle&&!t.structure)console.log("--target="+r+"/"+t.id)' "$facts")
$files=@($phase | ForEach-Object {"$w/$_.json"})
node sim/production-checkpoints.mjs "$w/panel.json" "--catalog=$facts" "--roster=$($phase -join ',')" @targets @files
```
