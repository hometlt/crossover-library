# Экономический размен при сближении, 13.12.2026

Владелец crossover-library. [Сближение](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ground-exchange/advance.json>) · [Контроль без движения](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ground-exchange/stationary.json>) · [Чтение модификации](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ground-exchange/rocket-readback.json>) · [182 теста](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ground-exchange/tests.log>).

## Что изменилось

У старой площадки максимальная координата Z была 6 при центре построения 8. Часть бойцов оказывалась за границей. Повтор на плоской площадке 24×24 с проверкой координат дал те же потери в каждом из 126 стационарных боёв. Шесть из них достигли 60 с без уничтожения одной из сторон. Для выводов использовать новый контроль.

Скорость из Data передаётся через approximateMovement с 16 тактами на игровую секунду. Обе стороны получают приказ двигаться к центру. Движение обрабатывает mv.order.integrate, пока боевая программа Runtime не выбрала цель или не готовит удар. После потери цели юнит может продолжить движение. Автоматическая атака, время удара, выбор цели и гибель остаются у Runtime. Контроль без движения использует те же определения и слой проходимости. На дистанции 12 проверяются смещение каждого бойца ко второму такту и первое попадание позже второго такта. В отчётах firstHit относится к получателю урона. Расстановка зеркальная, 3 зерна и 2 ориентации на каждую дистанцию. Для всех 294 боёв повтор из снимка совпал по событиям потерь, счётчикам попаданий и состоянию.

| Nod против Marine | Условная цена газа в минералах | Выгодно для Nod | Невыгодно для Nod |
|---|---:|---:|---:|
| 10 Militant Rocket против 8 | Не влияет | 0 | 24 |
| 2/4/6 Awakened против 3/6/9 | 1 | 72 | 0 |
| 2/4/6 Awakened против 4/8/12 | 2 | 5 | 67 |

При сближении завершились все 168 боёв. В каждой паре начальные бюджеты равны, стоимость потерь учитывает обе валюты. Ракетчики при 400 минералах потеряли всех бойцов без потери Marine во всех 24 боях, включая старт за пределами огня. На дистанции 5 без движения выигрывали 20% бюджета, пока Marine не могли сократить расстояние. Оба варианта воспроизводимы. Для Awakened при дорогом газе пять выгодных исходов пришлись на 2 против 4 со старта на 12. Постоянную подсказку для них не назначали.

## Изменение в данных владельца

Единственный файл [NodMilitantRocket.xml](<C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/Nod/Infantry/NodMilitantRocket.xml:23>) получил GlossaryWeakArray со ссылкой Marine. Исходный SHA-256 e1262f5263b7e7bef28d58059961202ffc72411261d5da74fbb8bd9c292d1ad8. Изменена только одна строка. ModKit data.entities подтвердил наличие Marine, единственность подсказки у ракетчика и отсутствие её у Awakened. AIEvaluateAlias у обоих остаётся Marine от родителя. Снимок каталога кампании относится к состоянию перед записью. Его XML физически отделён от авторского файла. Нет проверки редактором и в SC2. Бои не моделируют улучшения, активное управление способностями, отход и полноценную тактику. Подсказка относится к базовой открытой встрече. Характеристики не менялись.

## Повтор из tools/ai

```powershell
$w='C:/Temp/crossover-library/ground-exchange/repeat'
New-Item -ItemType Directory -Path $w
$env:TEMP=$env:TMP=$w
$env:MULTIVERSE_KERNEL_WASM='C:/Projects/ModKit/multiverse/runtime/provider/dist/kernel.wasm'
$tsx='C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD'
$d='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ground-exchange'
$m='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup'
foreach($kind in 'advance','stationary'){
  $opts=@()
  if($kind -eq 'advance'){$opts+='--advance'}
  foreach($line in '10 8 1','2 3 1','2 4 2','4 6 1','4 8 2','6 9 1','6 12 2'){
    $a,$b,$gas=$line.Split(' ')
    $id=if($a -eq '10'){'NodMilitantRocket'}else{'NodAwakened'}
    & $tsx sim/matchup-exchange.mjs "$m/resolved.json" "$d/pairs/$id-Marine.json" "$w/$kind-$a-$b.json" $a $b $gas @opts
    if($LASTEXITCODE){throw $line}
  }
  node sim/matchup-coverage.mjs --exchange "$m/resolved.json" "$d/pairs" "$w/$kind.json" (Get-ChildItem "$w/$kind-*.json").FullName
}
```

Пары сформированы через matchup-runtime.mts с inventory-fixed.json, установленным tib-data.SC2Mod и параметрами Nod Terr --ground --pair=NodMilitantRocket,Marine --pair=NodAwakened,Marine. Отдельный список controls.json содержит и недоступные типы, поэтому его код выхода 1. Диагностический move-2-3.json не входит в сводку.
