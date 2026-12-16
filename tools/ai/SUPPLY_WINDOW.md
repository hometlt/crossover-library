# Снабжение и контроль исследований, 14.12.2026

Владелец crossover-library. [Каталог](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/facts.json>) · [Глоссарий WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/glossary.json>) · [Инвентаризация](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/inventory.json>) · [Сравнение отдельных изменений](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/trials.json>).

Стенд [предыдущего прогона](CHARGE_ROSTER.md) с обновлёнными пакетами charge-release и тремя [подсказками](TANK_GLOSSARY.md). После экспорта в 24 наборах данных юнитов изменились только ссылки на мобильный SiegeTank у NodAwakened, GDIZoneTrooper и ScrinDisintegrator. Galaxy под WASM проверил все три. У 117 из 325 кастомных типов оба списка, у 9 один, у 199 ни одного. Для Synd и Hyperwar остались временные копии. Esch и LuxoriaCoop исключены. SC2 не запускался.

## Исследования

В tactics/Upgrades.galaxy инициализация выставляет TechManagedResearch. В прежнем Production600 этот флаг оставался выключен. Запасной TechSpend мог провести покупку до допуска через Sim_ProductionStudy. У Gen в контроле из trials.json исследование началось на 226 с, первый Spitfire готов на 236 с. У Orc эти времена 286 и 289 с. С флагом на прежнем каталоге начало сдвинулось на 370 и 300 с. У Scrin сроки не изменились. В воздухе лаборатория готова на 417 с, на 425 с свободно 85 минералов, на 430 с осталось 40, цена исследования 100/100. Покупка на 440 с, окончание ровно на 600 с.

В sim/ProductionAccess.galaxy флаг выставляется перед выполнением экономики. В sim/runtime-map.ts фиксируется ID лаборатории. sim/production-checkpoints.mjs сверяет рецепт с каталогом, готовность лаборатории, дату первого готового бойца и таймер в каждом срезе. Поле researchTiming.labReady показывает первое здание подходящего типа. Фактический производитель проверяется отдельно по studyLab. Стенд по-прежнему рассматривает одну отобранную технологию каждые пять секунд. В игре контроллер ранжирует несколько улучшений каждые три секунды. Зачёт исследования не доказывает полный охват технологий или эффект улучшения в бою.

## Снабжение

На прежнем каталоге сравнивались варианты с одной изменённой политикой. У UED раннее удержание денег после вызова строителя устранило первую задержку, но при полном удержании к 600 с в наземной ветке осталось 35 бойцов вместо 41. Добавление времени вызова к горизонту также не улучшило обе ветки. Вариант half оставил 6 с потерь рабочих вместо 18 в наземной ветке. У UPLL вариант one с резервом полной волны снизил воздушную ветку с 57 бойцов до 51. Для проверки на всём составе выбраны half для вызываемого строителя и burst для рабочих. У второго варианта минимум две базы, волна не меньше половины ёмкости одной постройки и шесть её цен свободно после резерва экспансии.

## Версия для сверки

[Манифест](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/supply-window-release/manifest.json>) · [Контроль партий](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/supply-window-release/completion.json>) · [210 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/tests.log>). Хеш набора пакетов c3bc31353399c4a4d298535135d246c3e81851b8827338816d8286d4f49ed633. Повторная сборка из 74 сохранённых входов подтвердила 59 файлов и две квитанции. Изменились Economy.galaxy и три файла стенда. До закрытия расхождений использовать как опытный набор. Вход для двух версий один, графы каталога привязаны к пакетам charge-release.

У Dragon воздушная ветка дала 605 с вместо 596 с. В 449 с сделан дополнительный заказ Fleshrender. На 495 с в бюджете исследования доступно 92 газа из 100. Здание готово на 483 с, старт на 500 с. Проверить отдельно влияние периода обзора и горизонта резерва газа. Для дожидания после прерывания проверить живые процессы через Get-CimInstance Win32_Process и сценарии resume.ps1, finish-panels.ps1, period3-run.ps1 и advance-run.ps1 в рабочей папке. Сохранённые версии исходников доступны в source рядом с манифестом у каждого набора.

## Две версии прогноза

[Контрольная панель](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/panel.json>) · [Первая проверка](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/review/panel.json>) · [Сравнение](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/comparison.json>) · [Экспансия](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/review/yards.json>). Обе версии прошли 399 проверок изменения состава против 19 целей. Это оценка двух веток на фракцию, без отдельных сражений против этих целей. В первой проверке supply-window-release прошли 20/21 пар, открыта Dragon против воздуха. Время на пределе снабжения после 240 с суммарно снизилось с 646 до 412 с. Накопленная задержка рабочих за все десять минут снизилась с 44 до 27 с.

В [study-window-release](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/study-window-release/manifest.json>) относительно supply-window-release изменён только Army.galaxy. В TechStudyPending обычный предел остаётся 35 с. При остатке от 36 до 40 с проверяем именно тот рецепт, который TechStudyPreview позволяет резервировать при подготовке лаборатории. Нужны открытый первый уровень, запас от двух третей цены в газе до неполной цены и достаточные минералы. Перед покупкой сохраняются проверки технологии и готовности. [210 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/recheck/tests.log>) включают проверку 40/41 с, ошибочного рецепта, нехватки ресурсов и закрытого уровня. [Повтор партий](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/study-window-release/completion.json>) и сборка из 74 исходников совпали. SHA-256 набора из 59 файлов 656150b78e9ea080151c5c0edd1905078e4c56fbdf018149c8c2afa796605e9e.

## Итоговый повтор

[21 пара](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/recheck/panel.json>) · [Показатели до и после](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/recheck/comparison.json>) · [Проверка второй базы](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/recheck/yards.json>) · [Чувствительность к частоте](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/cadence.json>). На study-window-release прошли 21/21 пар, 399/399 оценок прямого ответа и 6/6 веток экспансии. В каждом из 42 миров к 600 с есть бойцы, указанные в списке действия выбранного исследования. Применение самого эффекта не проверялось.

В сравнении с charge-release сумма задержек рабочих снизилась с 44 до 27 с, суммарное время при заполненном лимите на отрезке 241–600 с сократилось с 646 до 420 с. У UED задержки 6/6 вместо 18/6, у UPLL 0/0 вместо 1/8. У TerU против воздуха появились 4 с задержки. В обеих ветках Dragon осталось 1/4 с, Luxoria 2/2 с и NightElf 1/1 с. У NightElf против земли стало на четыре бойца меньше, у PrTD на два меньше. У UPLL против воздуха на одного меньше. Общий счёт по готовым бойцам 1815 вместо 1811 не учитывает разную стоимость отрядов. На отдельных матчапах прирост не гарантирован.

Между двумя новыми вариантами в сводных показателях изменился только Dragon. Воздушная ветка стартовала с исследованием на 485 с и завершила на 590 с вместо 605 с. Для повтора диагностики взять отдельную копию source study-window-release и изменить только два выражения в sim/runtime-map.ts. В условии перед Sim_ProductionStudy заменить second % 5 на second % 3 и в проверке старта begin % 5 на begin % 3. Запустить команды ниже для Dragon и Scrin в свободные файлы и сопоставить rows напрямую. Стандартная панель проверяет шаг 5 с. Для этих двух проб сверены все остальные входы с манифестом, Galaxy, каталог, производитель и длительность.

При шаге 3 с вместо 5 с Dragon против воздуха на 410 с потратил 50 газа на DragonHunter вместо Flamespitter, лаборатория готова на 504 с вместо 483 с. Исследование начато сразу при готовности и заканчивается на 609 с. У Scrin против воздуха конец на 598 с вместо 600 с, по земле число бойцов сократилось с 24 до 21. Сверить доступность производителя и приоритет лаборатории на 390–445 с с полным tactics/Upgrades до игрового допуска. Сам интервал не моделирует полный контроллер.

## Повтор

Из tools/ai с окружением [JOINT_AIR](JOINT_AIR.md). Корень временных файлов C:/Temp/crossover-library/supply-window. Каталог экспортирован с двумя пакетами charge-release из подкаталога runtime. Вложенные журналы и файлы промежуточных вариантов остаются в папке задачи. Для повторного прогона использовать свободные пути назначения и тот же каталог.

```powershell
$base='C:/Projects/ModKit/.temp/Owners/crossover-library/retained'
$rel="$base/yard-release/charge-release"
$ai="$base/yard-release/study-window-release/source"
$facts="$base/supply-window/facts.json"
$w='C:/Temp/crossover-library/supply-window/repeat'
$out="$w/results"
New-Item -ItemType Directory "$out/review" -ErrorAction Stop
$env:TEMP=$env:TMP=$w
$phase='UED,UPLL,Gen,Orc,Scrin,Nod,GDI,Dragon,Keir,Undead,TerU,PrTD,ZHBR,Xayi,Synd,BWTe,BWPr,BWZe,Luxoria,Human,NightElf'.Split(',')
$env:VISE_TRACE_PRODUCTION='1';$env:VISE_TRACE_EXPANSION='1'
$jobs=foreach($name in $phase){foreach($kind in "review","control"){
$folder=if($kind -eq 'review'){"$out/review"}else{$out}
if(!(Test-Path "$folder/$name.json")){[pscustomobject]@{name=$name;kind=$kind;folder=$folder}}
}}
$jobs|ForEach-Object -Parallel {
 $r=$_.name;$kind=$_.kind;$folder=$_.folder;$d=$using:w
 if($kind -eq 'review'){Set-Location $using:ai}else{Set-Location "$using:rel/source"}
 $log="$d/resume-$kind-$r.log"
 if((Test-Path "$folder/$r.json") -or (Test-Path $log)){throw "$kind $r exists"}
 & $using:tsx sim/runtime-map.ts --production-campaign $using:facts "$folder/$r.json" "--race=$r" *> $log
 "$kind $r $LASTEXITCODE $(Get-Date -Format T)"
 if(!(Test-Path "$folder/$r.json")){Get-Content $log -Tail 8}
} -ThrottleLimit 6
$targets=@('--target=GDIOrca') + @(node -e 'let a=require(process.argv[1]);for(let r of ["Terr","Zerg","Prot"])for(let t of a[r].types)if(t.combat?.flies&&t.battle&&!t.structure)console.log("--target="+r+"/"+t.id)' $facts)
if($targets.Count -ne 19){throw "Unexpected target roster"}
foreach($kind in 'control','review'){
$folder=if($kind -eq 'review'){"$out/review"}else{$out}
if($kind -eq 'review'){Set-Location $ai}else{Set-Location "$rel/source"}
$files=@($phase|ForEach-Object {"$folder/$_.json"})
node sim/production-checkpoints.mjs "$folder/panel.json" "--catalog=$facts" "--roster=$($phase -join ',')" @targets @files
"$kind panel $LASTEXITCODE"
$yards=@('Nod','GDI','Scrin'|ForEach-Object {"$folder/$_.json"})
node sim/production-checkpoints.mjs "$folder/yards.json" "--catalog=$facts" --roster=Nod,GDI,Scrin --require-yard-expansion @targets @yards
"$kind yards $LASTEXITCODE"
}
```
