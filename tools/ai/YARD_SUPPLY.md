# Прогноз снабжения и занятость двора, 13.12.2026

Владелец crossover-library. [Итог проверки пар](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-supply/lead-summary.json>) · [Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-supply/lead-Nod.json>) · [GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-supply/lead-GDI.json>) · [Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-supply/lead-Scrin.json>) · [Исходники и пакеты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-supply/lead-release/manifest.json>) · [187 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-supply/lead-tests.log>).

## Почему поменялся результат

В [прежнем прогоне](COUNTER_FIT.md) стенд учитывал подготовку в исполнении, но сообщал модели только длительность размещения. Для Reactor получалось 2 с вместо 40 + 2 с в EnginePortSC2. На [повторе исходной логики](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-supply/before-Scrin.json>) обе строки совпали с предыдущими после исключения новой телеметрии. При авиации двор получил GrowthAccelerator на 460 с, Reactor на 500 с. Полный лимит 50/50 наблюдался с 480 до 541 с включительно. 62 отсчёта на лимите не доказывают 62 отказа в выпуске.

Теперь MakeTime включает подготовку. После размещения обычные здания и здания на гейзере используют один таймер оставшегося строительства. Стенд проверяет время оплаты, размещения, готовности и прогноз по рецепту. [Изолированные проверки двора](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-supply/yard.json>) прошли у трёх фракций с контролируемым финансированием.

В Galaxy подтверждённая подготовка своего продукта снимает повторный резерв его цены. Удержание очереди ограничено по времени. Свободный двор выбирается для нового экстрактора без штрафа занятому гейзеру. После размещения учтён промежуток до следующего пересчёта. В прогноз добавлена одна волна выпуска сверх времени строительства. Прирост банка газа за 10 с участвует в решении о следующем экстракторе. При одной базе и ограниченном банке раннее исследование может получить приоритет перед дублированием производства. Эти эвристики требуют проверки в матчах.

## Production600, пакет 71c13e86

| Угроза | Снабжение 6 / 8 / 10 мин | Бойцы / ПВО | Исследование готово, с | Банк М / Г | Базы | Секунд на лимите |
|---|---|---|---:|---|---:|---:|
| Nod земля | 44/56 · 56/80 · 82/104 | 33 / 15 | 455 | 20 / 243 | 2 | 1 |
| Nod воздух | 44/56 · 59/72 · 86/96 | 39 / 19 | 455 | 85 / 493 | 2 | 19 |
| GDI земля | 41/56 · 55/72 · 83/88 | 27 / 7 | 435 | 40 / 98 | 2 | 1 |
| GDI воздух | 42/56 · 56/72 · 79/88 | 30 / 16 | 440 | 25 / 415 | 2 | 1 |
| Scrin земля | 39/50 · 53/62 · 73/74 | 31 / 2 | 570 | 180 / 144 | 1 | 29 |
| Scrin воздух | 39/50 · 57/62 · 74/86 | 23 / 6 | нет | 220 / 94 | 1 | 20 |

Все шесть веток свели расходы, армия росла на каждом минутном срезе с 360 с. У всех трёх выросли число и доля ПВО после сигнала. Это агрегированная угроза с 241 с без реального боя. Зачёт 5/6 веток и 2/3 пар. Для Scrin при авиации 48–67 с на стартовом лимите, поздний простой 50/50 устранён. Первый GunWalker заказан на 369 с, следующий на 399 с. Порог для начала лаборатории 150/100, бюджет на 365, 370, 395 и 400 с соответственно 265/92, 185/50, 100/98 и 35/60. На 370–410 с двор занят Reactor. ScrinStasisChamber не построена. Для ScrinGroundWeaponsLevel1 требуется 160 с после готовности лаборатории, её подготовка и размещение занимают ещё 42 с. Даже без задержек начать лабораторию надо к 398 с.

Дальше проверить более ранний первый газ и порядок подготовки лаборатории без задержки первой ПВО, выход Scrin на вторую базу, поздние лимиты Nod и расход газа у Nod/GDI. Не сокращать длительности и не подменять исследование. Пакет пока не допущен к игровым тестам. Сохранить контроль Runtime S173. SC2 не запускался.

## Повтор

Из tools/ai с настроенными MODKIT_ROOT и MULTIVERSE_KERNEL_WASM. Для точного повтора использовать lead-release/source. Имена выходных отчётов должны быть свободны. Входные данные взяты из каталога до правки подсказки ракетчика.

```powershell
$root = 'C:/Projects/ModKit/.temp/Owners/crossover-library/retained'
$work = 'C:/Temp/crossover-library/yard-supply'
$env:TEMP = $env:TMP = $work
$env:VISE_TRACE_PRODUCTION = '1'
$cat = "$root/matchup/resolved.json"
tsx sim/runtime-map.ts --yard-campaign $cat "$work/yard.json" --race=Nod --race=GDI --race=Scrin
foreach ($race in 'Nod','GDI','Scrin') {
    tsx sim/runtime-map.ts --production-campaign $cat "$work/$race.json" "--race=$race"
}
node sim/production-checkpoints.mjs "$work/summary.json" "$work/Nod.json" "$work/GDI.json" "$work/Scrin.json" --uniform
```

Scrin и сводка завершаются с кодом 1 при незачтённой ветке. Для тестов из рабочего дерева задать VISE_GLOSSARY_INVENTORY и VISE_GLOSSARY_NOD как в [COUNTER_FIT](COUNTER_FIT.md), запустить node --test для test-*.mjs из tools/ai, game и sim.
