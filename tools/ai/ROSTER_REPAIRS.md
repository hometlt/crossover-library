# Hyperwar, Synoid и приказы ViseAI

14.12.2026 · Владелец crossover-library · Проверка без запуска SC2.

## Изменения владельцев

- [Hyperwar](<C:/Apps/StarCraft II/Mods/crossover-warcraft/mods/Hyperwar-Versus-Vise-Data.SC2Mod/Base.SC2Data/GameData/RequirementData.xml>). Добавлены 14 требований. У каждого единственный Use ссылается на существующий пустой CRequirementAnd. В стенде это разрешает команду без дополнительных условий.
- [Synoid](<C:/Apps/StarCraft II/Mods/crossover-allraces/mods/Synoid-Data.SC2Mod/Base.SC2Data/GameData/EffectData.xml>). У Synoid@BioBatteryRight сохранён выбор TargetUnit и снята ошибочная ссылка Effect. Проверка требует шесть конкретных позиций с общим SynoidBioBatteryDamage и одно событие положительного урона. Умножения урона на шесть нет.
- [До правок](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/retry-roster/negative.json>) не разрешались все 14 требований и общая атака. На [контрольной копии](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/retry-roster/positive.json>) разрешены 14 требований и шесть позиций. Цены и боевые параметры не менялись.

В четырёх выборках Hyperwar остаются 33 неразрешённые ссылки. В RequirementNodeData.xml есть пустые одноимённые узлы для 16 бойцов и четырёх магазинов. Для 13 команд продажи (8 разных ID) таких узлов нет. Требуется отдельно проверить условия доступа, ассортимент и исходные ограничения.

## Экономика и приказы

[Economy600 до правок](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/retry-roster/economy.json>) прошли 21 из 21. У всех 60 срезов совпали с прежним контрольным прогоном на копиях. У Undead задержки 6, 3, 9 и 1 с в интервалах, закончившихся на 70, 80, 390 и 400 с. В пробном прогоне до первого заказа зиккурата не хватало средств. В обычном прогоне на 390 с оставалось 1385 минералов и одно свободное место при цене рабочего в два места. Проверить момент заказа по очередям нескольких баз. Пробный запас ещё на рабочего при отдельном строителе отклонён. Задержка выросла до 20 с, вторая готовая база впервые видна на 300 с вместо 280 с, добыча газа снизилась с 388 до 364.

Проверка приказов вызывает Galaxy в WASM на синтетической группе для каждого профиля. Берётся список правил обслуживания и фиксируется пример обычного бойца. Индивидуальные способности каждого типа этим тестом не проверены. [Отрицательный контроль](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/retry-roster/partial.log>) отверг неполный состав. Для UED, Dragon, Nod, GDI и Scrin применяются временные профили. Работоспособность установленного игрового пакета и полноценный матч Runtime требуют отдельных проверок.

## Повтор на установленных данных

[Экспорт](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/retry-roster/after.json>) подтвердил 14/14 требований и шесть позиций атаки. [Сравнение 24 профилей](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/retry-roster/delta.json>) показывает изменения types у Synoid и types с missingRequirements у Hyperwar. У остальных 19 данные фракций не изменились. От старой экспериментальной копии отличаются также перечни исследований и профили Nod/GDI. [Повтор Economy600](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/retry-roster/post-economy.json>) прошли все пять затронутых фракций с совпадением 60 срезов на каждую. [Срезы эксперимента Undead](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/retry-roster/undead.json>). [Приказы в WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/retry-roster/after-orders.log>) прошли на 24 профилях, включая пять повторов обслуживания авиации Nod и GDI.

[До правок](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/retry-roster/pre-roster.json>) у Human в обеих ветках было по 27 hrif. В воздушной ветке осталось 2810 минералов. У Synoid счётчик давал шесть дополнительных Griffon, но прямую атаку подтвердить не удавалось. GDI прошёл контроль.

[Production600 после правок](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/retry-roster/production-summary.json>). В парных колонках сначала контроль, затем сигнал об авиации. Состав и банк сняты на 600 с. Банк указан для воздушной ветки. Завершение исследования дано в секундах. Для каждой пары один и тот же состав дополнительно оценён по каталогу против Banshee, Mutalisk и Void Ray. Это оценка доступной атаки, без моделирования экономического размена в бою.

| Фракция | ПВО | Всего бойцов | Минералы / газ | Исследование | Пара |
|---|---:|---:|---:|---:|---|
| Human | 19 / 30 | 60 / 56 | 110 / 52 | 324 / 324 | пройдено |
| NightElf | 36 / 49 | 47 / 52 | 80 / 621 | 442 / 457 | пройдено |
| Orc | 36 / 49 | 47 / 51 | 290 / 99 | 460 / 460 | пройдено |
| Undead | 1 / 3 | 7 / 7 | 205 / 271 | 580 / 553 | пройдено |
| Synd | 0 / 6 | 86 / 73 | 475 / 70 | 448 / 490 | пройдено |

Все 10 веток завершили исследование и прошли проверки sustained и balanced. Простои производителей остаются. Подтверждены 15/15 сравнений по трём целям. Для NightElf после сигнала выпущено 34 / 47 бойцов ПВО, ещё двое появились раньше. Следующий разбор — 7 бойцов Undead при расходах на героев и остаток 621 газа у NightElf при 80 минералах. Для вывода о силе юнитов потребуется сравнение потерь по стоимости. Игрового допуска эти тесты не дают.

## Повтор из tools/ai

При повторе использовать свободные имена отчётов. Отбор фракций задаёт phase-one.json, для контроля добавлены три штатные расы. Патчи владельцев сохранены в [папке отчёта](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/retry-roster>). В baseline.json собрать rows из [quiet-roster](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/quiet-roster>) по race, сохранив result.timeline и packageGraphSha256.

```powershell
$ai='C:/Apps/StarCraft II/Mods/crossover-library/tools/ai'; Set-Location $ai; $env:MODKIT_ROOT='C:/Projects/ModKit'; $env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm"; $loader='file:///C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/types.mjs';
$w='C:/Temp/crossover-library/retry-roster'
$env:TEMP=$env:TMP=$w
$phase=Get-Content game/phase-one.json -Raw | ConvertFrom-Json
$races=@($phase | ForEach-Object {"--race=$_"})
node game/refresh-match-queue.mjs C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/source-queue/current.json "$w/installed.json" C:/Temp/crossover-library/contact/runtime
node game/build-tech-targets.mjs "$w/installed.json" "$w/updated.json" "--casc=C:/Apps/StarCraft II" --battle-facts --trace-requirements @races --race=Terr --race=Prot --race=Zerg --profile-fixture=UED --profile-fixture=Dragon --profile-fixture=Nod --profile-fixture=GDI --profile-fixture=Scrin --landing-effect=RTS@LandFinalize
node game/check-roster-repairs.mjs "$w/updated.json" "$w/after.json"
node --import $loader sim/runtime-army-retreat.mts "--flight-facts=$w/updated.json" --order-roster
$quiet=foreach($id in 'Human','NightElf','Orc','Undead','Synd'){
    node --import $loader sim/runtime-map.ts --economy-campaign "$w/updated.json" "$w/newquiet-$id.json" "--race=$id" *> "$w/newquiet-$id.log"
    "$w/newquiet-$id.json"
}
node sim/economy-checkpoints.mjs "$w/post-economy.json" "$w/baseline.json" @quiet
$env:VISE_TRACE_PRODUCTION='1'
$env:VISE_TRACE_EXPANSION='1'
$files=foreach($id in 'Human','NightElf','Orc','Undead','Synd'){
    node --import $loader sim/runtime-map.ts --production-campaign "$w/updated.json" "$w/post-$id.json" "--race=$id" --study-period=3 *> "$w/post-$id.log"
    "$w/post-$id.json"
}
node sim/production-checkpoints.mjs "$w/production-summary.json" --roster=Human,NightElf,Orc,Undead,Synd "--catalog=$w/updated.json" --target=Banshee --target=Mutalisk --target=VoidRay @files
```
