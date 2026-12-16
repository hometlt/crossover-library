# Снабжение и мобильная экспансия, 13.12.2026

Владелец crossover-library. [Каталог](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-roster/facts.json>) · [Общая проверка](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-roster/panel.json>) · [Двор до исправления](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-roster/expansion.json>) · [Подтверждение команды](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-roster/confirm.json>) · [Замеры и отклонённые варианты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-roster/comparison.json>) · [207 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-roster/tests.log>).

## Полный повтор

Пройдены 21/21 пар, 42/42 ветки с завершённым исследованием, ростом численности армии и сверенным расходом ресурсов. Пройдены 399 оценок против 19 целей по готовому составу. Это не матчи. С предыдущей серией совпадают сводные runs 20 фракций. У Dragon 51 и 55 бойцов вместо 49 и 53, в последние 120 с на лимите 94 и 1 с соответственно.

Скопированы два пакета [supply-rim-release](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/supply-rim-release/manifest.json>) в C:/Temp/crossover-library/supply-roster/runtime/Mods/crossover-library/mods. Обновлены 15 графов. Как в [предыдущей серии](JOINT_AIR.md), физические копии Synd и Hyperwar используют несогласованные патчи. Содержимое всех 24 выборок фракций после переэкспорта совпало с joint-air. Esch и LuxoriaCoop исключены. Установленные моды не менялись. Отдельно подтвердить результат на исходных модах. SC2 не запускался.

## Проверка двора до 720 с

Опция --require-yard-expansion предназначена для сценария с одной стартовой базой и двором, который разворачивается из стартового юнита. В течение первых 600 с этот двор должен выпустить строителя. Его развёртывание должно предшествовать оплате второй базы. Проверяются снимок подготовки, соответствие производителя и типа, длительность подготовки по каталогу, размещение, готовность и две базы на 720 с. Это проверка порядка событий по времени и ID. Для подтверждения точной позиции базы на карте нужен отдельный замер. Проверка Production600 заканчивается на 600 с независимо от продолжения.

| Фракция и сигнал | Выпуск | Развёртывание | До оплаты, с | Оплата | Размещение | Вторая база |
|---|---:|---:|---:|---:|---:|---:|
| Nod земля | 524 | 564 | 17 | 581 | 656 | 658 |
| Nod воздух | 472 | 512 | 22 | 534 | 609 | 611 |
| GDI земля | 495 | 546 | 22 | 568 | 643 | 645 |
| GDI воздух | 495 | 546 | 30 | 576 | 651 | 653 |
| Scrin земля | 524 | 575 | 69 | 644 | 684 | 686 |
| Scrin воздух | 513 | 564 | 46 | 610 | 650 | 652 |

## Что исправлено

У Scrin после истечения срока ожидания до окончания развёртывания оставался активный приказ. EcoExpandOutpost повторял OrderDeploy, и SimEco_BeginDeploy отказывал занятому юниту. В Economy.galaxy теперь используется существующий ContinueCarrierAt с точным ID и точкой. В WASM он узнаёт активное развёртывание по цели. В EnginePortSC2 дополнительно проверяет активную способность и точку. Проверки в клиенте пока нет.

VISE_TRACE_YARD_BUDGET=1 пишет каждые пять секунд состояние работников, дохода, резервов и причин отказа. В [контроле](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-roster/budget-Scrin.json>) замеры сохранили исходные rows. В наземной ветке при развёртывании на 555 с счётчик замечаний по базе равен 27, к 570 с вырос до 40 с причиной 3. При авиации к 560 с достиг 41. После исправления во всех этих срезах осталось 27. Массивы rows всех шести веток совпали с контролем, в том числе по расходам и выпуску. Это исправление повторных приказов. Дальнейшая задержка оплаты остаётся.

## Что отклонено

- lead учитывал время выпуска разведчика в прогнозе насыщения. У Scrin целое число работников за 42 с и за 42 + 21 с одинаково при цикле 34 с. Оба отчёта по веткам совпали с контролем.
- float снимал ограничение прогноза дохода половиной цены базы. В воздушной ветке строитель выпущен на секунду раньше. База готова в прежний срок.
- save резервировал средства после подтверждения затянувшегося развёртывания. Против воздуха у Scrin база готова на 617 с вместо 652 с, но бойцов к 600 с стало 13 вместо 15. Против земли база готова на 689 с вместо 686 с.
- saturation откладывал покупку избыточного рабочего при накоплении средств. Против воздуха у Scrin база готова на 624 с, против земли вторая база [не прошла проверку](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-roster/rejected.log>). У GDI против земли задержка с 645 до 672 с. Оба случая показывают риск оценки по одной только точке 600 с.

## Передача Runtime

[Манифест outpost-confirm-release](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/outpost-confirm-release/manifest.json>) · [Проверка игровой сборки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/outpost-confirm-release/galaxy-check.log>) · [Партии](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/outpost-confirm-release/batches.json>) · [Очереди](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/outpost-confirm-release/completion.json>). SHA-256 пакетов 4ec7094ad33393e6e03cde11528b6ed5b675a0cfa3662ee94e1cdad999f86279. По сравнению с supply-rim-release в пакетах изменён только Economy.galaxy. Повтор из 73 сохранённых исходников воспроизвёл 59 файлов пакетов и результаты пяти партий. На этой версии запускались отдельно Nod, GDI и Scrin с профилями из полного прогона supply-rim-release. Общую проверку всех фракций и сравнение с S168/S173 для новой версии выполнять отдельно.

## Повтор

Использовать окружение из [JOINT_AIR](JOINT_AIR.md), заменив joint-air на supply-roster и joint-release на supply-rim-release. Повтор из фактов использует тот же список из 21 фракции, скрипт --production-campaign и --roster. Для трёх пар двора со свежей версией выполнить в свободной подпапке задачи.

```powershell
$ai="$pr/outpost-confirm-release/source"
Set-Location $ai
$w="C:/Temp/crossover-library/supply-roster/replay-yard"
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TEMP=$env:TMP=$w
$env:VISE_TRACE_YARD_BUDGET='1'
$phase=@('Nod','GDI','Scrin')
$env:VISE_TRACE_PRODUCTION='1';$env:VISE_TRACE_EXPANSION='1'
$phase |ForEach-Object -Parallel {
 Set-Location $using:ai;$d=$using:w;$r=$_
 & $using:tsx sim/runtime-map.ts --production-campaign "$using:out/facts.json" "$d/$r.json" "--race=$r" *> "$d/$r.log"
 if(!(Test-Path "$d/$r.json")){Get-Content "$d/$r.log" -Tail 8;throw $r}
 "$r $LASTEXITCODE"
} -ThrottleLimit 7
$targets=@('--target=GDIOrca') + @(node -e 'let a=require(process.argv[1]);for(let r of ["Terr","Zerg","Prot"])for(let t of a[r].types)if(t.combat?.flies&&t.battle&&!t.structure)console.log("--target="+r+"/"+t.id)' "$out/facts.json")
$files=@($phase | ForEach-Object {"$w/$_.json"})
node sim/production-checkpoints.mjs "$w/repeat.json" --require-yard-expansion "--catalog=$out/facts.json" "--roster=$($phase -join ',')" @targets @files
```
