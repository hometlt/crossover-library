# Производство и морфы Hyperwar, 14.12.2026

Владелец crossover-library. [Снимок данных и предыдущий контроль](ROSTER_REPAIRS.md). Файлы фракций в этом этапе не изменялись. Рабочие результаты в C:/Temp/crossover-library/retry-roster, [доказательства](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/undead-lanes>).

## Исправленный дефект

В сценарии с исследованиями и морфами генератор стенда вставлял проверку лаборатории перед проверкой готовности. Следующая подстановка искала уже изменённый текст. В результате SimEco_QueueRecipe принимал найм у занятого морфом здания. [Исходное падение](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/undead-lanes/blocked-morph.log>) возникло на воздушной ветке Undead при временном ограничении загрузки газа.

В sim/runtime-map.ts проверка морфа привязана к общему началу условия с проверкой единственности и расположения внутри SimEco_QueueRecipe. Условие исследования сохраняется. Посекундная проверка отсутствия найма во время морфа оставлена. В Economy.galaxy перед наймом отдельного строителя и газового специалиста теперь учитывается UnitBusy, как и при найме обычного рабочего. В SC2 фактическую занятость возвращает EnginePortSC2. Поведение клиента при морфе ещё не проверялось.

## Отвергнутые варианты

[Сводка по секундам и расходам](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/undead-lanes/trials.json>) · [Проверенные фрагменты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/undead-lanes/rejected.json>).

- guard. Для отдельных газовых рабочих заполнять одно место до половины загрузки минералов. После исправления стенда морф unpl → unp1 прошёл с 265 до 355 с. В обеих ветках по шесть бойцов вместо семи, были интервалы без пополнения.
- delay. Отложить первую газовую постройку до половинной загрузки минералов. В воздушной ветке собрано 5475 минералов вместо 4605. С 420 по 480 с три бойца без пополнения.
- staff. Дополнительно ограничить опережающий найм работников первой линией. В наземном контроле заказ на 491 с вместо 496 с, задержка снабжения выросла с 2 до 11 с. Проверка непрерывности по-прежнему не пройдена.

Ни один из трёх экспериментов не включён в рабочие исходники. Следующая проверка — доступность конкретного рецепта бойца, свободное снабжение и резерв ресурсов в момент освобождения общей очереди. Учесть разницу во времени подготовки бойца и рабочего. Отдельно проверять выдачу приказа и появление готового юнита.

## Итог

- [Economy600 Undead](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/undead-lanes/lanes-economy.json>) совпал с исходным прогоном на всех 60 срезах. Суммарная задержка снабжения осталась 19 с.
- [Production600](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/undead-lanes/lanes-panel.json>) прошли четыре пары Hyperwar, 12/12 оценок состава против Banshee, Mutalisk и Void Ray. Все поля rows совпали с вариантом до исправления. Это проверка сохранения поведения. Рост выпуска Undead пока не достигнут.
- [RankedProduction600](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/undead-lanes/lanes-ranked-panel.json>) прошли обе пары Undead и NightElf, 6/6 оценок. [Продолжение до 840 с](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/undead-lanes/extended.json>) вынесено за границы зачёта. У Undead в контроле 7 → 17 бойцов, при воздушной угрозе 7 → 18. У NightElf соответственно 47 → 73 и 52 → 78. В воздушной ветке NightElf к 420 с собрано 996 газа, дальше до 840 с дополнительных поставок нет. Запас снижается с 621 на 600 с до 471 на 840 с. С 720 с снабжение 199/200, в контроле 200/200. Простой при заполненном лимите отделять от простоя при доступном снабжении.

В каждом расширенном сценарии остался только один кандидат исследования (Rura или Resm). В частности, [четыре шаблона брони](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/undead-lanes/armor.json>) Ruar, Rucr, Rema и Rerh используют EffectArrayTemplate с ^ParamId^. В Hyperwar DataCollectionData.xml указаны связи TechInfoUpgradeUsed и UpgradeInfoUnitLifeArmorPerLevel. У всех четырёх в текущем экспорте affected пуст. Проверить раскрытие шаблонов на стороне владельца каталога и доступность тех же данных в Galaxy перед подключением к оценке. Связь в коллекции сама по себе не подтверждает применение брони. Не считать этот прогон полным охватом исследований.

## Повтор

Использовать окружение и updated.json из [инструкции](ROSTER_REPAIRS.md), свободные имена отчётов. newquiet-Undead.json — контроль до изменения. Проверки выполняются из tools/ai. Для воспроизведения прежнего падения на старом стенде фрагмент guard из rejected.json находился сразу после вычисления room в EcoGasRoom. Вариант delay вставлялся перед EcoAfford для Extractor, staff добавлялся к delay перед ограничением по EcoWorkerPlaces.

```powershell
node --import $loader sim/runtime-map.ts --economy-campaign "$w/updated.json" "$w/lanes-quiet.json" --race=Undead
node sim/economy-checkpoints.mjs "$w/lanes-economy.json" "$w/newquiet-Undead.json" "$w/lanes-quiet.json"
$env:VISE_TRACE_PRODUCTION='1';$env:VISE_TRACE_EXPANSION='1';'Human','NightElf','Orc','Undead' | ForEach-Object -Parallel {
Set-Location $using:ai
$id=$_;$root=$using:w
node --import $using:loader sim/runtime-map.ts --production-campaign "$root/updated.json" "$root/lanes-$id.json" "--race=$id" --study-period=3 *> "$root/lanes-$id.log"
"$id $LASTEXITCODE"
} -ThrottleLimit 4
$files=@('Human','NightElf','Orc','Undead' |ForEach-Object {"$w/lanes-$_.json"});node sim/production-checkpoints.mjs "$w/lanes-panel.json" --roster=Human,NightElf,Orc,Undead "--catalog=$w/updated.json" --target=Banshee --target=Mutalisk --target=VoidRay @files; "verdict $LASTEXITCODE"
$env:VISE_TRACE_PRODUCTION='1';$env:VISE_TRACE_EXPANSION='1';'NightElf','Undead' | ForEach-Object -Parallel {
Set-Location $using:ai
$id=$_;$root=$using:w
node --import $using:loader sim/runtime-map.ts --production-campaign "$root/updated.json" "$root/lanes-ranked-$id.json" "--race=$id" --ranked-research --study-period=3 *> "$root/lanes-ranked-$id.log"
"$id $LASTEXITCODE"
} -ThrottleLimit 4
$files=@('NightElf','Undead' |ForEach-Object {"$w/lanes-ranked-$_.json"});node sim/production-checkpoints.mjs "$w/lanes-ranked-panel.json" --ranked-research --roster=NightElf,Undead "--catalog=$w/updated.json" --target=Banshee --target=Mutalisk --target=VoidRay @files; "verdict $LASTEXITCODE"
```
