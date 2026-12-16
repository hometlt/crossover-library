# Общая очередь рабочих и армии, 13.12.2026

Владелец crossover-library. Под WASM проверены два старта с одинаковой экономикой до 240 с. Дальше в первом мире сигнал о наземной армии, во втором об авиации. Сравниваются интервалы между соседними принятыми боевыми приказами за 600 с, без начального ожидания первого приказа и хвоста после последнего. Число готовых бойцов считается отдельно.

| Вариант Keir | Макс. пауза, с, земля / воздух | Готово, земля / воздух | С ПВО, земля / воздух |
|---|---|---|---|
| [Исходная проверка](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-idle/trace-Keir.json>) | 39 / 72 | 35 / 35 | 24 / 32 |
| [Исправленная проверка команды](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-idle/quote-Keir.json>) | 40 / 52 | 35 / 36 | 23 / 33 |
| [Новая очередь Galaxy](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-idle/lane-Keir.json>) | 23 / 22 | 35 / 35 | 23 / 32 |

Стенд теперь проверяет заряд независимо от занятости, как EnginePortSC2. При оформлении заказа очередь по-прежнему должна освободиться. Одно это уточнение дало зачёт Keir. При прежнем ИИ в момент 500 и 510 с в обеих очередях шли Converter при доступном Volt и нулевом резерве технологии. Сравнивать изменение ИИ следует по двум последним строкам. У них одинаковые хеши ядра WASM, каталога и сценария.

В ArmyDispatch при двух уже заказанных рабочих, избытке минералов и доступном боевом рецепте с положительным весом отмечается один общий производитель. EcoTrain даёт ему одну возможность выпустить бойца. Отметка истекает через две секунды. Восстановление первого рабочего сохраняет приоритет. В воздушной ветке к 600 с добыто 10460/824 против 10510/824, остаток 3010/49 против 3510/124. В составе появился Crux. Очередь стала равномернее, общее число бойцов снизилось на один. Избыточный банк остаётся открытым.

[Контроль BWZe](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-idle/lane-BWZe.json>) совпал по всем приказам, событиям и контрольным точкам с [предыдущим прогоном](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-tech/gated-BWZe.json>) в обеих ветках.

## Сборка для Runtime

[Манифест](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-idle/runtime/manifest.json>) · [пакеты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-idle/runtime/packages>) · [61 входной файл](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-idle/runtime/source>) · [выдача партий](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-idle/runtime/completion.json>) · [контроль открытий](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-idle/runtime/opening.json>).

В комплекте зафиксирована очередь Keir до последующего изменения резерва газа. Сборки совпали по 59 файлам. SHA-256 набора `853c9debb1d4754b1c377e52d34f9c5cd24d2f83e9373a21a2b7b88377afabf6`. В сравнении с комплектом vise-s168 изменены Army.galaxy, Economy.galaxy, EnginePortSC2.galaxy. Передан путь агенту Runtime для отдельной интеграции после его текущего контроля. Сравнение с историческими журналами Amphion не подтверждает новый матч. Снимок Git имеет локальные изменения, для восстановления брать файлы по inputHashes из source. Для повторной проверки выполнить [рецепт S168](VISE_RUNTIME_S168.md) до этапа оператора, подставив в verify-runtime-inputs.mjs как второй аргумент путь к независимой повторной сборке этих же пакетов и оставив исходный каталог vise-s168. SC2 не запускать.

## Dragons

[До обработки перехода](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-idle/lane-Dragon.json>) в плане только Flamespitter и DragonHunter. Условие HaveLesserDeepOne проверяет завершённую форму LesserDeepOneNoFootprint. В [AbilData](<C:/Apps/StarCraft II/Mods/crossover-allraces/mods/Dragons-Data.SC2Mod/Base.SC2Data/GameData/AbilData.xml>) автоматический DragonBuilding задаёт InfoArray через подстановку имени. Стенд использует готовую форму для однозначного автоматического перехода без требований, известных задержек, доплат и валидаторов при совпадении цены, снабжения и производственных команд. Он не моделирует изменение коллизий. Отдельное условие AugmentationPit на конкретном производителе остаётся закрытым.

[С переходом](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-idle/morph-Dragon.json>) доступных маршрутов 12 вместо 4. После сигнала выбран Fleshrender. На 240 с резерв 150/150, на 250 с 0/0, к 259 с потрачено 50 газа на DragonHunter. В воздушной ветке GreaterDeepOne готов лишь к 597 с. Проверка исходной логики не прошла.

[Первая попытка резервирования](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-idle/reserve-Dragon.json>) сохраняла цель при недавней добыче газа, но при обороне производство не вычитало её из бюджета. Первая заявка ПВО на 599 с, готовых бойцов ПВО нет.

[С учётом обороны](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-idle/defend-Dragon.json>) резерв действует при нехватке газа на первый недоступный производитель ПВО, поступлениях газа за последние 20 с и отсутствии готового ответа. В режиме обороны или ожидания ранней атаки исключение действует только при полностью воздушной известной угрозе. ToweringDeepOne готов на 354 с, Fleshrender заказан на 356 с и готов на 377 с. После сигнала 10 из 53 новых бойцов атакуют воздух против 0 из 48. На 600 с осталось 2075/104. Наземная ветка полностью совпала с прогоном после учёта формы. Проверка реакции прошла. Полная пара открыта, поскольку исследование в контроле рассчитано на 675 с и в воздушной ветке не начато. Далее проверить приоритет AugmentationPitLesser, запас на исследование и лишние копии LesserDeepOne.

[Общая сводка](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-idle/roster.json>) объединяет 21 пару разных ревизий. 15 зачётов. Открыты Human, Synd, NightElf, Orc, Undead и Dragon. Код возврата 1 ожидается при этих открытых строках. Пройдены 158 тестов Node, проверка 42 файлов сборки против 114 библиотечных файлов и отдельный сценарий общей очереди под WASM. Общий повтор всех 21 с последним резервом газа ещё не выполнен.

## Повтор из tools/ai

Для новой записи использовать свободную папку. Исходная и промежуточная версии представлены сохранёнными журналами. Текущая версия воспроизводит последний вариант. Диагностика включается переменной окружения и снимается после шага каждую десятую секунду. Поля ready и on означают доступность рецепта и его включение в план. Занятость проверять по makers.

```powershell
$pt='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-tech'
$p='C:/Temp/crossover-library/production-idle'
$env:TEMP=$env:TMP=$p
$env:MULTIVERSE_KERNEL_WASM='C:/Projects/ModKit/multiverse/runtime/provider/dist/kernel.wasm'
$tsx='C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD'
$out=Join-Path $p 'repeat'
New-Item -ItemType Directory -Path $out -ErrorAction Stop
& $tsx sim/runtime-army-mix.mts
node --test game/test-hall-recovery.mjs
$env:VISE_TRACE_PRODUCTION='1'
foreach($race in 'Keir','Dragon','BWZe'){
    $catalog=if($race -eq 'BWZe'){'catalog'}else{'direct'}
    $variant=if($race -eq 'Dragon'){'defend'}else{'lane'}
    & $tsx sim/runtime-map.ts --production-campaign "$pt/$catalog.json" "$out/$variant-$race.json" "--race=$race"
    if(!(Test-Path "$out/$variant-$race.json")){throw $race}
}
$trials=@((Get-Content "$pt/summary.json" -Raw|ConvertFrom-Json).rows|Where-Object {$_.race -notin 'Keir','Dragon','BWZe'}|ForEach-Object {$_.file})
node sim/production-checkpoints.mjs "$out/summary.json" @trials "$out/lane-Keir.json" "$out/defend-Dragon.json" "$out/lane-BWZe.json"
```
