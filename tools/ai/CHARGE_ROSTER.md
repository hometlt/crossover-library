# ViseAI, источники зарядов и полный состав, 13.12.2026

Владелец crossover-library. [Каталог до новой подсказки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-roster/facts.json>) · [Проверка 361 типа](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-roster/glossary.json>) · [208 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-roster/tests.log>) · [Манифест charge-release](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/charge-release/manifest.json>) · [Воспроизведение партий](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/charge-release/completion.json>) · [Keir после изменения](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-roster/new-panel.json>).

В рабочем окружении [JOINT_AIR](JOINT_AIR.md) заменены пакеты на [worker-slots-release](WORKER_SLOTS.md). Экспорт всех 24 тел фракций совпал с supply-roster при сравнении JSON.stringify, метаданные $catalog различаются. Для Synd и четырёх фракций Hyperwar остаются физические копии с предложенными изменениями. Установленные файлы этих владельцев не изменены. Проверка 19 целей оценивает состав в двух ветках Production600, без боёв с этими целями.

## Контрольный состав

[21 пара worker-slots-release](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-roster/panel.json>) · [Шесть расширений](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-roster/yards.json>) · [Варианты Keir](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-roster/variants.json>) · [Размены и XML](TANK_GLOSSARY.md). Все 21 пары прошли. Относительно supply-roster после исключения поля graph в записях rows изменился только BWZe, с 49/41 до 52/45 готовых бойцов. На новой charge-release повторена только пара Keir на том же каталоге. Итоговые показатели обеих веток совпали с выбранным опытом scale. Новый экспорт для этой сборки и изменённых XML нужен отдельно.

Накопленные секунды потерь выпуска рабочих из-за снабжения в точках 6/8/10 минут. Остальные 16 фракций по нулям в обеих ветках.

| Фракция | Земля | Воздух |
|---|---|---|
| UED | 6/18/18 | 6/6/6 |
| UPLL | 0/0/1 | 0/3/8 |
| Dragon | 0/1/1 | 0/4/4 |
| Luxoria | 2/2/2 | 2/2/2 |
| NightElf | 1/1/1 | 1/1/1 |

У Nod вторая база готова на 658/611 с, GDI 645/653 с, Scrin 686/652 с. У Scrin ожидание оплаты после развёртывания 69/46 с, исследование завершено на 540/600 с. Для отдельной проверки из worker-slots-release/source с теми же $targets выполнить

```powershell
$files=@('Nod','GDI','Scrin'|ForEach-Object {"$out/$_.json"})
node sim/production-checkpoints.mjs "$w/yards.json" "--catalog=$out/facts.json" --roster=Nod,GDI,Scrin --require-yard-expansion @targets @files
```

## Заряды

В каталоге только Keir имеет warpSources. Army.galaxy использует общий путь для всех таких рецептов. После открытия при уже имеющемся производителе, нехватке зарядов и достаточном газе лимит источников увеличивается на один при 1200 свободных минералов и ещё на один при 1800. Резерв ИИ исключён. При двух базах максимум вырос с 6 до 8. Проверены обе границы с резервом 100, нехватка газа, доступный выпуск и отсутствие спроса.

| Условие, наземная ветка | Edifice | Потрачено зарядов | Бойцы на 360 / 480 / 600 с | Простой по производителям, с | Остаток минералов / газа |
|---|---:|---:|---|---:|---|
| Исходное | 6 | 46 из 46 | 7 / 24 / 45 | 371 | 2405 / 260 |
| Принято | 8 | 52 из 52 | 7 / 25 / 51 | 347 | 1920 / 210 |
| Удвоенная прибавка | 9 | 53 из 55 | 7 / 25 / 51 | 343 | 1625 / 210 |
| Пауза 10 вместо 15 с при избытке | 6 | 44 из 45 | 7 / 23 / 44 | 379 | 2215 / 100 |

У принятого варианта стоимость готовых бойцов выросла с 2500/250 до 2750/300. Исследование завершилось на 459 с, в воздушной ветке на 485 с. На воздухе сохранились 54 бойца с 52 ПВО, банк 430/81. Минимальная прибавка ПВО относительно своей наземной ветки снизилась с 21 до 17. Остаток 1920 и риск поздней отдачи инфраструктуры требуют более длинного замера.

В sim/production-checkpoints.mjs источник сохраняет занятую ёмкость до появления бойца. Проверяется рецепт производителя, точный срок появления в пределах 600 с и перезапуск перезарядки на том же источнике. Контроль включает досрочное начисление, превышение ёмкости и неверный срок. В симуляции поведение источников не изменялось.

## Повтор

Окружение, команды экспорта и полного повтора из [JOINT_AIR](JOINT_AIR.md). Корень прогона C:/Temp/crossover-library/charge-roster/runtime. В командах подставить $out из блока ниже и worker-slots-release вместо joint-release. Для нового варианта из свободной временной папки с переменными $tsx, $pr, $w и $targets общего повтора выполнить

```powershell
$out='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-roster'
Set-Location "$pr/charge-release/source"
$env:VISE_TRACE_PRODUCTION='1'
$env:VISE_TRACE_EXPANSION='1'
& $tsx sim/runtime-map.ts --production-campaign "$out/facts.json" "$w/Keir.json" --race=Keir
$targets=@('--target=GDIOrca') + @(node -e 'let a=require(process.argv[1]);for(let r of ["Terr","Zerg","Prot"])for(let t of a[r].types)if(t.combat?.flies&&t.battle&&!t.structure)console.log("--target="+r+"/"+t.id)' "$out/facts.json")
$phase=@("Keir")
$files=@($phase | ForEach-Object {"$w/$_.json"})
node sim/production-checkpoints.mjs "$w/check.json" "--catalog=$out/facts.json" "--roster=$($phase -join ',')" @targets @files
& $tsx sim/runtime-army-mix.mts "$out/facts.json" "$w/glossary.json" --glossary
```

Сборка charge-release для Runtime имеет SHA-256 набора пакетов 67cf00383ab02efb2466e2195c695c7d327635df8e3de3bab7e1548b187890cc. Повтор из 74 сохранённых входов подтвердил 59 файлов и обе квитанции партий. Для интеграции использовать source и packages рядом с манифестом. SC2 не запускался.
