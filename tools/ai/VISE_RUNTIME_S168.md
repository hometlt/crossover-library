# Передача UV Runtime после S168

15.12.2026. [Сборка после изменения Army.galaxy](<C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-capacity-host/hashes.json>) сохранила оба UVP и наблюдатель. [Входы поставки](<C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-capacity-host/manifest.json>). В проекции ещё нет длительного цикла расширения производства.

**15.12.2026 · [Расход ресурсов и проверка стенда](PRODUCTION_CAPACITY.md)**

Установлен проверенный Army.galaxy. В обеих ветках BWZe к 840 с стало на 40 и 44 бойца больше, у Keir на земле на 5 больше. [Повторы четырёх фракций и контрольного Zerg](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/affected.json>) прошли 95 проверок состава. У Zerg с авиацией 6085 минералов на 840 с и 21 боец, как до правки. [Amphion A и B](<C:/Projects/ModKit/multiverse/runtime/reports/runtime-migration-2026-12-01.md>) проверены на предшествующей сборке Economy21. Полная очередь исследований на карте и игровой допуск остаются открытыми.

15.12.2026. [Оба открытия на актуальном пакете](<C:/Projects/ModKit/multiverse/runtime/reports/runtime-migration-2026-12-01.md>) прошли до 5778 и 6082. У Xayid построена лаборатория, исследование ещё не запущено. [19 команд A](<C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-economy21-host/pair.json>) · [19 команд B](<C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-economy21-host/pair-b.json>).

**15.12.2026 · [Устройство и запуск](../../mods/ViseAI.README.md) · [Аудит и команды](UNIVERSALITY.md)**

[Проверка поставки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/release-audit.json>) прошла без замечаний по выборке 21 фракции и трёх контролей. Профили Nod, GDI, Scrin, UED и Dragon читаются из модов владельцев. Для этих пяти прошёл [Economy600](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/owned-eco.json>). Остальные 16 в этом повторе не запускались. [Nod под WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/nod-production.json>) прошёл оба сценария выпуска и исследований, с авиацией первый заказ ПВО на 241 с вместо 324 с.

[Контроль Terran-A и Xayid](<C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-study-host/pair.json>) завершён на цикле 5778, 19 команд. MutagenChamber начата рабочим №2 на 3350, состояния 0, 7 и 11 на 3350, 3424 и 4144. Выпуск Xayidling завершился на 3350 до размещения в том же цикле. Наблюдатель проверяет свободную очередь и наличие бойца вместо требования ждать ещё один цикл. Marine появился на 5763. Заказ самого исследования, списание за улучшение и эффект брони остаются открытыми. [Команды Runtime](<C:/Projects/ModKit/multiverse/runtime/reports/runtime-migration-2026-12-01.md>) используют armor-study. Для новой поставки пересоберите граф и сверяйте хеши. SC2 не запускался, допуска к игровому тесту нет.

15.12.2026. [Amphion под UV Runtime, команды воспроизведения](<C:/Projects/ModKit/multiverse/runtime/reports/runtime-migration-2026-12-01.md:5>) · [сверка](<C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-3730/verified.json>). На пакетах S168 и [armor-study](ARMOR_STUDY.md) устранена остановка на 3730. Xayidling готов на 3350, Marine на 5763 в A, Reaper на 6080 в B. В обоих открытиях совпали 18 платных команд, очереди и расходы с S167. Строгая сверка UID не прошла для SCV №17 у второй Barracks (38 → 40). Отдельная проверка по игроку и номеру рабочего прошла с регистрацией этого различия. [Повтор с пакетом armor-study](<C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-armor-host/verified.json>) дал идентичные исправленному S168 результаты, включая UID в обеих партиях. Следующая задача — подключить реальную очередь исследований в Host с оплатой из самостоятельно добытых ресурсов. До полного автономного матча и допуска к SC2 остаются отдельные проверки. SC2 не запускался.

14.12.2026. [Два модуля UVB, исследование и броня](SPLIT_STUDY.md). Xayid 77/77, Zerg 80/80 проверок, все 15 получателей. На такте завершения боя применяется прежняя броня, со следующего новая. Изолированный повтор Nod, GDI и Scrin 92/98 пар, остаются шесть целей со щитами. Далее подключить очередь в полном хосте карты, устранить отказ S173 и сверить с S168. SC2 не запускался.

14.12.2026. [Выбор исследований в такте WASM](SUPPLY_FORECAST.md#автоматический-выбор-исследований-в-такте-runtime-14122026). Xayid 59/59, Zerg 60/60, в Chrome совпали 32 835 вызовов. TechSpend при потере здания переключается со второго уровня атаки на броню. Готовые лаборатории, три кандидата. Следующий шаг — очередь в melee и чтение исследований из combat полного хоста Amphion.

14.12.2026. [Оплаченная броня в UV Runtime, команды и отчёты](PAID_ARMOR.md). Nod 27/32, GDI 29/37, Scrin 17/29 пар «улучшение и получатель». Шесть команд по 100/100, +1 с такта 2560. В Chrome совпали 17 418 вызовов. Исключены 20 целей без боевых данных в выборке и пять со щитами. Далее подключить исследования Galaxy к очереди полного хоста Amphion. SC2 не запускался.

14.12.2026. [Итог повторного прогона и входы Runtime](ARMOR_STUDY.md). На едином ядре 21/21 пары RankedProduction600, 63/63 сравнения ПВО, 6/6 вторых баз Nod, GDI и Scrin. Скопированы и сверены 59 файлов пакетов. В Runtime пройден синтетический контроль урона и брони с повтором Chrome. В боевом Host Amphion передача эффектов оплаченной технологии остаётся открытой. Hyperwar по-прежнему на отдельной копии.

14.12.2026. [Следующая сборка для проверки в Runtime, SHA-256 и команды](ARMOR_STUDY.md#вход-для-uv-runtime). При сравнении на Amphion учитывать отдельную копию данных Hyperwar и временные профили. Ниже сохранён исходный контроль S168.

12.12.2026. Владелец crossover-library/tools/ai. [Пакеты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-s168/packages>) · [манифест](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-s168/manifest.json>) · [снимок исходников](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-s168/source>) · [профили карт](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-s168/profiles>).

База Git crossover-library `8fb24700424166842fed8ec313f4824c99f87674`. 38 из 61 входного файла отличаются от HEAD или не отслеживаются. Воспроизводить по снимку и inputHashes. Runtime на момент сверки `43b1cc4`. Снимок контрольных пакетов S168 сохранён в каталоге controls из манифеста. Его файлы проверены по исходному evidence.json. Установленные пакеты не изменялись.

| Вход | SHA-256 |
|---|---|
| manifest.json | `7216ceb32acf3b0ea011b4781b2b38776642fd935432c945f09187f25172e651` |
| packageSet, JSON.stringify отсортированного объекта packages | `7243602ba0543c84bb2de1a168548da999ee3efc57c0b354548542d0c79eef52` |
| Сгенерированный Army.galaxy | `238332676829f3457ff965d60462d4a9cb40423127b70ed86b52ebf305a8119a` |
| UniversalAI.xml | `44c4167faa0cb6dc67f474ea5b60b0cc2e8cf2c31112341162b9b7af8ee54ee7` |
| Каталог рецептов | `e9638817d1708f2bd49905099d005c34231623c734064d0e8183d14cd14a4509` |

Штатный сборщик [make-ai-switch.mjs](mods/make-ai-switch.mjs#L263) берёт BUILD из game/build-port-check-map.mjs. Он формирует RaceConfig из RaceProfile.galaxy и race-config.json для трёх штатных рас, меняет libCCAI_ на libVISE_, удаляет комментарии и добавляет ViseDriver. build.py генерирует другую библиотеку. У обоих вариантов Terran одна сборка и одинаковая схема UniversalAI с 24 строками. В сравнении с архивом отличаются 49 файлов Galaxy. При переносе нельзя считать каждый байтовый сдвиг изменением поведения.

## Повтор без запуска игры

Из tools/ai. Для повторения взять свободный подкаталог. Версия Node и инструменты ModKit должны поддерживать используемые модули. Каталог уже сохранён. Первая команда сборки вызывается из снимка, последняя проверка использует рабочий Git и требует совпадения его исходников с inputHashes исходного манифеста.

```powershell
$ai = (Get-Location).Path
$ev = 'C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-s168'
$w = 'C:/Temp/crossover-library/vise-s168/reproduce'
New-Item -ItemType Directory -Path $w -ErrorAction Stop
$env:TEMP = $env:TMP = $w
$env:MODKIT_ROOT = 'C:/Projects/ModKit'
$env:MODKITX_SC2_ROOT = 'C:/Apps/StarCraft II'
$env:MULTIVERSE_KERNEL_WASM = "$env:MODKIT_ROOT/multiverse/runtime/provider/dist/kernel.wasm"
$tsx = "$env:MODKIT_ROOT/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD"
Set-Location "$ev/source"
node mods/make-ai-switch.mjs --vise-data "$w/packages"
node mods/make-ai-switch.mjs --vise "$w/packages"
& $tsx sim/runtime-army-mix.mts "$ev/catalog.json" "$w/batches.json" --batch-contract
& $tsx sim/runtime-map.ts --batch-replay "$ev/catalog.json" "$w/batches.json" "$w/completion.json"
Set-Location $ai
& $tsx sim/check-game-build.ts "--vise=$w/packages/ViseAI.SC2Mod/Base.SC2Data/TriggerLibs/Vise" *> "$w/galaxy-check.log"
if ($LASTEXITCODE) { throw 'Galaxy check failed' }
node game/verify-runtime-inputs.mjs $w "$ev/packages" "$ev/catalog.json" "$env:MODKIT_ROOT/.temp/ModKit/amphion-s59"
```

Повторены две сборки из дерева и одна из снимка. Совпали 59 файлов и оба журнала WASM. Проверка 42 файлов против 114 библиотек дала 0 замечаний. [Статика](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-s168/galaxy-check.log>) · [Node 148](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-s168/node.log>) · [Python 24](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-s168/python.log>).

## Первый разрыв с Runtime

В [amphion-vise-reinforcement.mjs](<C:/Projects/ModKit/multiverse/runtime/tools/amphion-vise-reinforcement.mjs#L36>) поиск ветки по двум строкам ArmyProduce зависит от старого расчёта за одну единицу. В новом [ArmyDispatch](Army.galaxy#L2788) оплата относится к команде целиком. Владелец проекции Runtime должен подключить следующие функции из одного пакета. Сохранить старый S168 для сравнения и исключить повторную оплату внешним контроллером.

1. [ReadTrainBatch](EnginePortSC2.galaxy#L503) читает InfoArray.Unit[], Resource, IgnoreUnitCost, CostResource и Food. Цена складывается из платы за команду и разрешённых затрат каждого продукта. Снабжение округляется вверх один раз после сложения положительных потребностей. Смешанный выпуск может иметь разные продукты.
2. [TrainBatch](EnginePortSC2.galaxy#L1926) использует текущую форму производителя, ReadMakes, MakeAt, MakeFind, MakeKindOf, MakeProductOf, MakeBatchSize и ветку FindWarpCommand. Ноль означает одиночную цену. Положительное значение — индекс рецепта плюс один внутри текущего мира. В трёх независимых пробах это 401 при количестве 2. Не сохранять 401 как ID или размер.
3. TrainBatchCost и TrainBatchSupply читают MakeCostAOf/BOf и MakeBatchSupply. TrainBatchCount считает совпадающие ссылки по MakeAbil, MakeCommand и ProductionInfo. [ArmyBudgetBlock](Army.galaxy#L2302) возвращает 4 при нехватке минералов, 5 для газа, 6 для снабжения. Занятую линию проверять отдельно. При отказе банк и очередь остаются прежними.
4. В [парном драйвере](<C:/Projects/ModKit/multiverse/runtime/tools/amphion-vise-pair.mjs#L622>) пока исключены EcoStep и ArmyStep. При подключении каждой ветки передать цель и выбор исполнителя Vise, оставить проверку законности, платёж и течение очереди Host. Отключить прежнюю выдачу для той же команды. В ручном слоте S168 вызов Start запрещён сценарием.

[22 проверки цен и занятой линии](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-s168/batches.json>) используют функции порта и ArmyDispatch под WASM с имитацией нативных вызовов. Проверены точный бюджет, нехватка одной единицы каждого применимого ресурса и занятая линия при восстановленном банке. [Независимое завершение](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-s168/completion.json>) воспроизводит принятые заказы с готовыми технологиями в SimEconomy. Контроль до последнего такта и после него. Отсутствует двойное списание. Используются однородные партии без дополнительной платы. Этот второй тест не охватывает смешанные партии.

| Команда | Минералы | Газ | Снабжение | Готово | Такты от заказа |
|---|---:|---:|---:|---:|---:|
| BarracksTrain,0 Marine | 50 | 0 | 1 | 1 | 400 |
| BarracksTrain,1 Reaper | 50 | 50 | 1 | 1 | 720 |
| NodHandTrain,0 Militant | 50 | 0 | 1 | 2 | 240 |
| GDIBarracksTrain,1 Missile Trooper | 100 | 0 | 2 | 2 | 480 |
| ScrinPortalTrain,2 Shock Trooper | 120 | 30 | 2 | 2 | 480 |

## Контроль Amphion

[Журнал выбора целей и прежних платежей](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-s168/opening.json>). Проверены SHA карт, InitMap, вызов MeleeInitAI, порядок зависимостей, идентичность XML кроме OpeningUnit[9]. Реальные карты Terran-A и B зависят от Void, ViseAIData, ViseAI в таком порядке. У Xayid после Void дополнительно scion-data. Использовать пути maps в manifest.json. Имя каталога Terran-B само по себе ненадёжно. Архив CSP3HG/Terran-B содержит след Marine. Нужный Reaper найден в HDOAoA/Terran-B.

Скомпилированный для игры текст bo_Load и bo_Step исполнялся как отдельные функции в Node VM. На входе один Command Center, 12 SCV, 50/0, 12/15 из начального снимка. После запроса цель добавлялась в список готовых. Совпали все 12 целей с журналами каждой версии. Различается только последний выбор, Marine или Reaper. Экспорт для цен содержит старт с 6 SCV. Его нельзя подставлять вместо старта VoidMulti. Игровые функции выбора площадки и платежа в этом тесте не выполнялись.

Архив SC2 5.0.17.98310, seed 19371, VeryHard, первый игрок Terran под Vise, 16 тактов на игровую секунду. Первая оплата SCV на 229, склад на 773, казарма на 1845, последний заказ на 5349. Первые наблюдения Marine на 5748 и Reaper на 6065. В [S156](<C:/Projects/ModKit/multiverse/runtime/reports/s156-amphion-terran-a.json>) первое расхождение платежей по остатку на втором SCV, по времени на третьем заказе, склад позже на 16 тактов. В [S167](<C:/Projects/ModKit/multiverse/runtime/reports/s167-amphion-uvb-minerals.json>) Reaper занимает 717 тактов, в нашей очереди 720. [Повтор с контролем слоя данных](VISE_TIMING.md) показал исходные 45 с в Void и 44,8 с в VoidMulti. Прежняя версия объяснения про округление не учитывала разные входы. При сверке использовать точное время из каталога Host. Показатели архивных сессий не приписывать новому пакету.

## ЗАПРОС НА ТЕСТ

Только после интеграции в Host и согласования игрового допуска. Команды ниже для оператора. Нужна изолированная установка SC2 с проверенными по manifest.json копиями обоих пакетов в Mods/crossover-library/mods. Не использовать штатную установку с прежними пакетами. Для каждого варианта своя выходная папка и одна рабочая Amphion. Параметры берутся из двух сохранённых состояний этой карты. Сначала A, после проверки B.

```powershell
$env:MODKITX_SC2_ROOT = 'C:/Temp/crossover-library/vise-s168/isolated-game'
$ev = 'C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-s168'
$m = Get-Content "$ev/manifest.json" -Raw | ConvertFrom-Json
foreach ($item in $m.packages.PSObject.Properties) {
    $actual = Get-FileHash -LiteralPath "$env:MODKITX_SC2_ROOT/Mods/crossover-library/mods/$($item.Name)"
    if ($actual.Hash -ne $item.Value) { throw $item.Name }
}
$arm = 'Terran-A'
$base = ($m.maps | Where-Object name -eq $arm).file
node game/vise-smoke.mjs "C:/Temp/crossover-library/vise-s168/native-$arm" Terran Terran --no-mod "--base=$base" --seed=19371 --difficulty=VeryHard --seconds=360 --port=9768 --package-evidence --opening-snapshot
```

360 секунд наблюдения на вариант. Сохранить журнал VISE OPEN до начала второго запуска. Зачёт требует загрузки 10 строк профиля, 12 оплаченных заказов в правильной последовательности, подтверждения появления целевого бойца без двойной оплаты и отсутствия вмешательства во второго игрока. Сроки, позиции и выбор рабочих фиксировать как наблюдения. Любое отклонение от архива приложить с первым отличающимся событием. Это технический контроль открытия, в приёмку сложности не входит.
