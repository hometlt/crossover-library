# Газ для ПВО и проверка разменов, 14.12.2026

Владелец crossover-library. [Предыдущий контроль](STUDY_CADENCE.md) · [Манифест air-gas-release](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/air-gas-release/manifest.json>) · [213 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/checks.log>). SHA-256 пакетов ede577479378dd4fb3021600666474028d20cb2face7632bd443fef3e3b7adbd. Сборка из 74 входов воспроизвела 59 файлов пакетов и оба отчёта партий. SC2 не запускался.

## UPLL

[Контроль](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/review/UPLL.json>) · [Новая логика](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/air/UPLL.json>). В воздушной ветке при шаге исследований 3 с и двух построенных экстракторах суммарная добыча газа на 360 и 420 с оставалась равной 736. Банк упал с 486 до 186. После избытка газа на экстракторы назначалось меньше рабочих. Доступный наземный InfantryHeavy за 75 минералов не давал сработать правилу для состава, полностью зависящего от газа. UPLSpecOps и UPLScout стоят 50/25.

Первые два варианта для всего состава армии проверены на UPLL, UED, Keir. При активном спросе и превышении запаса минералов над газом первый вариант восстанавливал сбор газа при остатке меньше 500. Второй дополнительно требовал падения запаса. В обоих случаях UPLL на земле терял три бойца. В первом варианте Keir на земле терял пять, во втором UED против воздуха терял два бойца ПВО. Данные demand-*.json и draw-*.json в папке отчёта.

В Army.galaxy при каждом выборе состава сбрасывается EcoAirGas. Он выставляется для выбранного ответа с готовым рецептом и ценой в газе, когда обнаруженная авиация составляет хотя бы половину известной стоимости противника. В Economy.galaxy при падении запаса за десять секунд, остатке меньше 500 и превышении минералов над газом отрицательная поправка к числу газовых рабочих уменьшается на единицу. Это не добавляет новых добывающих зданий. Фракционных идентификаторов в условии нет.

| UPLL против воздуха | Контроль | air-gas |
|---|---:|---:|
| Добыто газа на 420 с | 736 | 904 |
| Добыто газа на 600 с | 1344 | 1608 |
| Готовые бойцы, из них ПВО | 54 / 34 | 59 / 45 |
| Секунды пустой очереди по всем производителям | 403 | 261 |
| Без первой секунды каждого простоя | 337 | 191 |
| Секунды полного снабжения | 5 | 12 |
| Использовано / доступно на 360, 480, 600 с | 41/46, 65/70, 100/110 | 41/46, 66/70, 105/118 |
| Готово исследование, с | 489 | 489 |

Участок 511–516 с при лимите 78 требует отдельной проверки снабжения. Новый состав включает UPLSeekerDrone, заказ на 484 с через UPLAirstripTrain,Train5. UPLManufacturingFacility к 600 с в этой ветке не готова. На земле 52 бойца, из них 27 с ПВО, как в контроле.

## Бои с зергами

[Сводка разменов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/swarm.json>) · [Доступность боевых данных](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/runtime.json>) · [Глоссарий WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/glossary.json>). 24 набора по 24 боя. Две команды движения, четыре дистанции, три зерна, две ориентации. Все бои завершены и повторены из снимка. Бюджеты равны по минералам и пересчитанному газу с учётом целых партий. Применена приближённая модель наземного движения Runtime. Активные способности, апгрейды, ранения выживших и альтернативная стоимость личинки не оценены.

| Юнит | Выгодно против Hydralisk | Выгодно против Roach |
|---|---:|---:|
| NodAwakened | 96/96 | 44/96 |
| GDIZoneTrooper | 96/96 | 96/96 |
| ScrinDisintegrator | 63/96 | 96/96 |

В sim/matchup-coverage.mjs поле netResources даёт минимум и максимум разницы стоимости погибших отдельно по минералам и газу. Положительное значение в пользу первой стороны. directTrade показывает устойчивый знак при двустороннем уроне. exchangeCandidate дополнительно требует закрытых пробелов и отсутствия расходуемого производителя. У GDIZoneTrooper против Roach в трёх боях на дистанции 12 тараканы не нанесли урона. У Hydralisk открыт NeedleSpinesLaunchMissileTargetFilters, у Roach открыт RoachLMTargetFilters. Для Marauder остановка при обработке PunisherGrenadesLM. Это вопросы к данным и Runtime. Вывод о дисбалансе и добавление XML-ссылок пока преждевременны. Существующие 13 247 обращений к глоссарию на 361 типе совпали с прежними строками. Из 325 кастомных типов у 117 заполнены оба списка.

## Проверка 21 фракции

[Состав и ПВО](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/air/panel.json>) · [Вторые базы](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/air/yards.json>) · [Сравнение 42 веток](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/production.json>). На каталоге study-review все 21 пары прошли при шаге 3 с. 399 из 399 оценок улучшения состава по 19 целям, шесть из шести вторых баз. Это сравнение двух составов армии на фракцию. 41 из 42 веток совпала с контролем после исключения идентификатора графа. Отличается только UPLL против воздуха. На каталоге air-gas повторены UPLL, Nod, GDI, Scrin. Результаты восьми веток совпали с основным прогоном после исключения идентификатора графа. Остальные 17 на конечной выгрузке отдельно не прогонялись.

## Воспроизведение

Окружение PowerShell и полный список фракций из [STUDY_CADENCE](STUDY_CADENCE.md). Для повтора Production600 использовать source из air-gas-release с шагом 3 с и [каталогом study-review](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/facts.json>). [Сверка первой выгрузки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/identity.json>) · [Обновлённый каталог air-gas](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/updated/facts.json>) · [Сверка конечной выгрузки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/updated/identity.json>). Сравнены корни, остальные пакеты и данные 24 рас в 13 графах, включая требования. Копии Synd и Hyperwar остаются временными. Esch и LuxoriaCoop исключены. Файлы задачи в C:/Temp/crossover-library/review-graphs. Для повторения боёв из tools/ai с незанятой папкой вывода выполнить следующие команды. Экспорт отдельных юнитов возвращает ненулевой код из-за неполного покрытия. Перед боями проверить наличие всех шести входных пар и поддержку их участников в runtime.json.

```powershell
$ai=(Get-Location).Path
$w='C:/Temp/crossover-library/review-graphs/repeat'
$out="$w/results"
New-Item -ItemType Directory $out -ErrorAction Stop
$env:TEMP=$env:TMP=$w
Copy-Item "$base/review-graphs/facts.json" $out
& $tsx sim/matchup-inventory.mjs "$out/facts.json" "$out/inventory.json"
& $tsx sim/runtime-army-mix.mts "$out/facts.json" "$out/glossary.json" --glossary
$t='C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod'
$pairs=foreach($id in 'NodAwakened','GDIZoneTrooper','ScrinDisintegrator'){foreach($op in 'Hydralisk','Marauder','Roach'){"--pair=$id,$op"}}
& $tsx sim/matchup-runtime.mts "$out/inventory.json" $t "$w/pairs" "$out/runtime.json" Nod GDI Scrin Terr Zerg --ground @pairs
$cases='NodAwakened Hydralisk 4 2 1','NodAwakened Hydralisk 4 2 2','GDIZoneTrooper Hydralisk 4 4 1','GDIZoneTrooper Hydralisk 4 4 2','ScrinDisintegrator Hydralisk 10 2 1','ScrinDisintegrator Hydralisk 20 3 2','NodAwakened Roach 4 3 1','NodAwakened Roach 10 8 2','GDIZoneTrooper Roach 2 3 1','GDIZoneTrooper Roach 5 8 2','ScrinDisintegrator Roach 10 3 1','ScrinDisintegrator Roach 12 3 1.8'
$jobs=foreach($case in $cases){foreach($mode in 'advance','pursue'){"$case $mode"}}
$jobs|ForEach-Object -Parallel {
 Set-Location $using:ai
 $id,$enemy,$a,$b,$gas,$mode=$_.Split(' ')
 $name="$mode-$id-$enemy-$a-$gas"
 & $using:tsx sim/matchup-exchange.mjs "$using:out/facts.json" "$using:w/pairs/$id-$enemy.json" "$using:w/$name.json" $a $b $gas "--$mode" *> "$using:w/$name.log"
 "$name $LASTEXITCODE"
} -ThrottleLimit 3
$reports=(Get-ChildItem "$w/advance-*.json","$w/pursue-*.json").FullName
if($reports.Count -ne $jobs.Count){throw 'incomplete'}
node sim/matchup-coverage.mjs --compare-contact "$out/facts.json" "$w/pairs" "$out/swarm.json" @reports
```
