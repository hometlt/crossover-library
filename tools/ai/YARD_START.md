# Двор и подсказки в CUnit, 13.12.2026

Владелец crossover-library. [Сборка ca39552b](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-start/lead-release/manifest.json>) · [190 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-start/readback-tests.log>) · [Производство и GDIOrca](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-start/lead-summary.json>) · [264 боя](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-start/exchange/advance.json>) · [Чтение данных мода](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-start/readback.json>).

## Что изменено в tib-data.SC2Mod

Только в GDI/Infantry/GDIMissileTrooper.xml и Scrin/Infantry/ScrinDisintegrator.xml добавлено по одной строке GlossaryWeakArray со значением Marine. ModKit data.entities подтвердил обе ссылки. У обоих и у трёх контролей унаследован AIEvaluateAlias Marine. Проверка оценки ViseAI даёт −1 для двух изменённых типов, 0 для остальных трёх. Имена классов из псевдонима не выводим. Нет оснований добавлять GlossaryStrongArray по этой серии.

Базовая встреча с Marine без микроконтроля, улучшений и активных способностей. Равный бюджет, целые партии, дистанции 2, 4, 5 и 12, три зерна, две ориентации. Все 264 боя завершены и проверены повтором. В сводке noHitBySide считает бои без попадания атакующего, hitsReceived в исходнике относится к получателю. exchangeCandidate требует сближения, завершения, двусторонних попаданий и одинакового строгого знака во всех предоставленных опытах. Перед записью проверять эффекты отдельно.

| Тип | Выгодно / невыгодно | Решение |
|---|---|---|
| GDIMissileTrooper | 0 / 72 | 2, 4, 8 на столько же Marine, слабость |
| ScrinDisintegrator | 0 / 24 | 10 против 6, единственный равный размер при лимите 12 и партиях по 2, слабость |
| GDIZoneTrooper | 24 / 24 | При цене газа 1 победы 2 на 6, при 2 поражения 2 на 8 |
| GDISniper | 27 / 21 | Зависимость от условий, камуфляж не подтверждён |
| ScrinBuzzers | 0 / 72 | Ноль попаданий за 72 боя. Передать Runtime проверку сближения, радиусов и дистанции 0,1 при измерении между центрами |

У GDIMissileTrooper не исполнялась защита от тибериума, в сценарии нет тибериума. У ScrinDisintegrator нет пропущенных поведений в квитанции пары. Общие упрощения движка указаны в receipt. Результаты не доказывают дисбаланс. Щиты и расход личинки пока вне этого метода.

## Production600

Прогноз учитывает срок готовности рабочего и доход до следующего заказа. Длинное строительство добычи газа можно начать после первого снабжения, добытчики переходят постепенно с учётом ёмкости минералов. При заказе мобильного расширения учтён доход за обучение, сохранён резерв как минимум половины цены базы. Новая телеметрия связывает выпущенный юнит с развёртыванием по UID. Фракционных ID в правилах нет.

| Фракция и ветка | Снабжение 6 / 8 / 10 мин | Армия / ПВО | Исследование, с | Банк | Баз |
|---|---|---|---|---|---|
| [Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-start/capacity-Nod.json>) земля | 44/56 56/80 82/104 | 33 / 15 | 455 | 20 / 243 | 2 |
| Nod воздух | 44/56 59/72 86/96 | 39 / 19 | 455 | 85 / 493 | 2 |
| [GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-start/capacity-GDI.json>) земля | 41/56 55/72 83/88 | 27 / 7 | 435 | 40 / 98 | 2 |
| GDI воздух | 42/56 56/72 79/88 | 30 / 16 | 440 | 25 / 415 | 2 |
| [Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-start/capacity-Scrin.json>) земля | 37/50 49/62 67/74 | 24 / 1 | 540 | 370 / 180 | 1 |
| Scrin воздух | 37/50 52/62 68/86 | 22 / 7 | нет | 115 / 258 | 1 |

По маскам 5/6. По прямому попаданию в GDIOrca и всей совокупности критериев прошла только пара GDI. Nod увеличил подтверждённое число ответов с 13 до 15, но их доля не выросла. NodRaider требует проверки persistent. У Scrin первый заказ ПВО на 336 с вместо 369, +1 готовый к 600 с. Газ на 72 с. В воздушной ветке не начата лаборатория, для завершения исследования её надо заказать до 398 с. Начальный лимит 48–67 с сохраняется. На земле Explorer готов на 524 с и развёрнут на 575 с, в воздухе готов на 551 с без подтверждённого развёртывания. Две базы Nod/GDI не подтверждают Emissary/Surveyor. Следом проверить подготовку Specialize и нулевой Release в Train. Не считать это проверкой боя.

Повторно собраны пакеты из 70 входов с проверкой хешей, пять партий и завершение совпали. 42 файла Galaxy против 114 библиотечных без замечаний. Для Runtime брать lead-release/source и packages, сохранить S173. Отчёты capacity используют прежний каталог до трёх подсказок, другие префиксы в каталоге задачи относятся к промежуточным вариантам. Перед проверкой всех 21 фракций обновить экспорт и сравнить с текущими данными. Игрового допуска нет.

## Повтор из tools/ai с настроенным tsx

```powershell
$pr='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-start'
$match=Join-Path (Split-Path $pr) matchup
$p='C:/Temp/crossover-library/yard-start/repeat'
New-Item -ItemType Directory $p -ErrorAction Stop
$env:TMP=$env:TEMP=$p
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/multiverse/runtime/provider/dist/kernel.wasm"
$env:VISE_TRACE_PRODUCTION='1'
foreach($r in 'Nod','GDI','Scrin'){
  tsx sim/runtime-map.ts --production-campaign "$match/resolved.json" "$p/$r.json" "--race=$r"
}
node sim/production-checkpoints.mjs "$p/summary.json" "--catalog=$match/resolved.json" --target=GDIOrca "$p/Nod.json" "$p/GDI.json" "$p/Scrin.json" --uniform
foreach($file in Get-ChildItem "$pr/exchange/*-*-*.json"){
  $x=Get-Content $file.FullName -Raw | ConvertFrom-Json
  $pair=$x.sides.id -join '-'
  tsx sim/matchup-exchange.mjs "$match/resolved.json" "$pr/exchange/pairs/$pair.json" "$p/$($file.Name)" $x.sides[0].count $x.sides[1].count $x.gas --advance
  if($LASTEXITCODE){throw $pair}
}
node sim/matchup-coverage.mjs --exchange "$match/resolved.json" "$pr/exchange/pairs" "$p/advance.json" (Get-ChildItem "$p/*-*-*.json").FullName
tsx "$pr/exchange/readback.mts" "$p" "$p/readback.json"
$env:VISE_GLOSSARY_NOD=$env:VISE_GLOSSARY_TIB="$p/readback.json"
$env:VISE_GLOSSARY_INVENTORY="$match/inventory-fixed.json"
$tests=(Get-ChildItem .,game,sim -File -Filter 'test-*.mjs').FullName
node --test --test-concurrency=2 @tests
```

Scrin и сводка производства возвращают 1 по открытым критериям. Для пересборки пар см. MATCHUP_COVERAGE.md, использовать inventory-fixed.json и GDI Scrin Terr Prot Zerg --ground с пятью аргументами --pair=ID,Marine. Полная инвентаризация возвращает 1 из-за неподдерживаемых юнитов.
