# Снабжение при расширении и очередь рабочих, 13.12.2026

Владелец crossover-library. [Каталог](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/profiles.json>) · [Пакеты Runtime](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/limit-release/manifest.json>) · [196 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/limit-tests.log>) · [Проверка Galaxy](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/limit-release/galaxy-check.log>) · [Предыдущая серия](AIR_SHARE.md).

## Прогноз для общего двора

В предыдущей серии у Nod против авиации двор с 526 до 601 с готовил вторую базу. С 572 с все 80 единиц снабжения заняты. Прогноз в EcoSupplyFor учитывал время электростанции и ближайшую партию, но не время недоступности двора. Проверены следующие варианты.

* [Полное время базы при любом накоплении](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/horizon-Nod.json>) убрало поздний лимит. В наземной ветке заказы пяти электростанций с 476 по 564 с оставили Nod без второй базы к 720 с.
* [Ограничение по свободным местам](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/bounded-check.json>) вернуло все шесть баз. У Scrin против авиации вторая база отложена с 652 до 703 с.
* [Учёт ближайшей партии и длительности стройки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/headroom-check.json>) восстановил срок Scrin. У GDI на земле база готова на 37 с позже, а против воздуха к 720 с всего 34 бойца вместо 37.
* [Измеренный рост](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/measured-check.json>) сохранил сроки GDI и Scrin. При активном резерве после отправки строителя проверяются общий производитель, длительность базы, доступная добыча, отсутствие уже заказанного снабжения и запас мест после ближайшей партии. Прогноз продлевается, только если при текущем росте занятых мест лимит будет исчерпан за время подготовки базы и до её полной оплаты ещё не хватает как минимум цены источника снабжения. Все величины берутся из общей модели экономики.

В воздушной ветке Nod электростанция оплачена на 513 с. Поздний лимит исчез, вторая база готова на 611 с вместо 603 с. У армии 32 бойца на 600 с и 42 вместо 41 на 720 с. Пустые очереди боевых производителей суммарно занимали 237 секунд вместо 243 к десятой минуте. Остальные пять веток сохранили прежние сроки второй базы. Результат на 720 с не влияет на зачёт на 600 с.

## Что измеряется

fullSupply считает секунды с занятым лимитом на конец шага. Новое поле economy.workerSupplyBlocked читает накопленный Sim_EcoLostSeconds(true) из Economy600. После действий экономики и армии счётчик проверяет нехватку снабжения на следующего рабочего, наличие минералов, свободного производителя и потребность в рабочих с учётом очереди. Это оценка потенциальной задержки рабочего. Она не измеряет простой армии и не доказывает доступность каждого условия команды. В отчёте production.workerSupplyBlocked записаны значения на 6, 8 и 10 минутах. Скрипт проверяет целые значения, монотонность и предел в 60 с за минуту.

## Результат на всём составе

[Сводка 21 пары](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/limit-roster.json>) · [Сравнение с предыдущим прогоном](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/limit-comparison.json>) · [Только здания снабжения Hyperwar](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/limit-conditional.json>).

При сравнении с [AIR_SHARE](AIR_SHARE.md) убрано только новое поле счётчика. Остальные данные 41 из 42 симуляций совпали, изменилась воздушная ветка Nod. Сохранены 17/21 по маскам и 16/21 с подтверждением прямого ответа на Orca. У 15 фракций на срезе 600 с по два здания базы в обеих ветках. У трёх фракций Тибериума вторые базы готовы к 686 с. В Hyperwar у NightElf, Orc и Undead на 600 с по одной базе. Подсчёт зданий не подтверждает насыщение второй точки рабочими.

| Фракция | Секунды задержки рабочих к 600 с, земля / воздух |
|---|---:|
| NightElf | 547 / 547 |
| Orc | 545 / 545 |
| UED | 18 / 6 |
| UPLL | 1 / 8 |
| Dragon | 1 / 4 |
| Luxoria | 2 / 2 |
| Остальные 15 | 0 / 0 |

У Scrin лимит занят 20 с, у Undead 507 с. Нулевая задержка по этой метрике у Undead не оправдывает бездействие. В исходной модели отсутствует доступный выпуск требуемого добытчика. Если в отдельной копии разрешить только emow, otrb или uzig, первое здание снабжения готово на 51, 51 или 79 с соответственно. У NightElf и Orc задержка становится нулевой, снабжение 27/39. У Undead 37/47, из них 24 обученных uaco. Во всех шести условных ветках боевых юнитов по-прежнему ноль. Файлы модов не менялись.

Контроль Runtime собран из 72 входов. Независимая пересборка из снимка совпала по 59 файлам пакетов, цене и завершению пяти партий. Данные прошлых запусков SC2 используются только как архив. Остаётся открытой диагностика бюджета Host на цикле 3730 в [S173](<C:/Projects/ModKit/multiverse/runtime/reports/runtime-migration-2026-12-01.md>).

## Повтор Undead после уточнения роли строителя

Серия limit выше относится к снимку до правки классификации. В [проверке 24 проекций](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/personnel-projection.json>) только у uaco из-за отбрасывания недоступных команд терялась роль вооружённого экономического строителя. Из 11 строительных команд в обычном сценарии оставалось шесть. ArmyOffer не видел связи с базой и добычей газа. При этом счётчик армии правильно исключал строителя по полному каталогу. Так возникли 24 лишних заказа в гипотезе с одним uzig. Теперь projectProduction использует тот же economyPersonnel при подготовке маски прямой атаки, если проекция потеряла экономическую роль. Сами команды, характеристики каталога и игровые пакеты не изменялись. Тест с боевым юнитом, который строит полевое сооружение, сохранил его маску.

В [основном повторе](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/personnel-check.json>) и [пробе только с uzig](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/personnel-only-check.json>) теперь нет ни бойцов, ни новых uaco. Случай с одним uzig больше не даёт готового Ziggurat. Без других доступных команд отдельный заказ строителя требует проверки. В [пробе с пятью требованиями](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/personnel-all-check.json>) получены две базы на 600 с в обеих ветках, 7 и 6 бойцов, исследование на 580 и 645 с соответственно. Зачёт Undead остаётся открытым.

Воспроизвести на копии limit-release/source, заменив только [sim/runtime-map.ts](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/personnel/sim/runtime-map.ts>) из сохранённого дополнения. [Регрессионный тест](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/personnel/sim/test-technology.mjs>) исполняется из tools/ai. [196 тестов после правки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/personnel-tests.log>). Для повтора использовать те же переменные окружения и файл profiles.json.

```powershell
& $tsx sim/runtime-map.ts --production-campaign "$pr/profiles.json" "$p/personnel-Undead.json" --race=Undead
& $tsx sim/runtime-map.ts --probe-production-requirements "$pr/profiles.json" "$p/personnel-only-Undead.json" Undead uzig
& $tsx sim/runtime-map.ts --probe-production-requirements "$pr/profiles.json" "$p/personnel-all-Undead.json" Undead usep uzig ugol unpl ugho
```

## Повтор

Использовать переменные из [YARD_RELEASE.md](YARD_RELEASE.md), исходники limit-release/source и чистую папку повтора. Запускать из tools/ai или снимка с MODKIT_ROOT и MODKITX_SC2_ROOT. Для тестов Node нужны исходники репозитория. Код 1 при открытых случаях ожидается, обязательны наличие и проверка отчётов.

```powershell
$env:VISE_TRACE_EXPANSION='1'
$env:VISE_TRACE_PRODUCTION='1'
foreach($r in $phase){
  & $tsx sim/runtime-map.ts --production-campaign "$pr/profiles.json" "$p/limit-$r.json" "--race=$r"
  if(!(Test-Path "$p/limit-$r.json")){throw $r}
}
$files=@($phase|ForEach-Object {"$p/limit-$_.json"})
node sim/production-checkpoints.mjs "$p/limit-roster.json" "--catalog=$pr/profiles.json" --target=GDIOrca @files
$reqs=@{NightElf='emow';Orc='otrb';Undead='uzig'}
foreach($r in $reqs.Keys){
  & $tsx sim/runtime-map.ts --probe-production-requirements "$pr/profiles.json" "$p/limit-only-$r.json" $r $reqs[$r]
}
$probes=@($reqs.Keys|ForEach-Object {"$p/limit-only-$_.json"})
node sim/production-checkpoints.mjs "$p/limit-conditional.json" "--catalog=$pr/profiles.json" --target=GDIOrca --conditional --uniform @probes
```
