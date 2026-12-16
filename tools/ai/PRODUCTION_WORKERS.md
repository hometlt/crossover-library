# Production600 с рабочими и строительным двором

13.12.2026 · crossover-library · Galaxy под WASM · два мира на фракцию, 600 секунд. Движение армии, бой и фактическая разведка отключены. На 240-й секунде стенд сообщает о противнике одинаковой стоимости, на земле или в воздухе. Вмешательства в банк нет. Для исследования сценарий выбирает одну подтверждённую ветку с учётом достижимости здания и затронутых бойцов. Расход проверяет Galaxy. Это не оценка свободного выбора всех улучшений.

[Каталог пяти фракций](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-general/research.json>) · [UPL](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-general/final-UPLL.json>) · [Human](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-general/final-Human.json>) · [Контроль Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-general/final-Nod.json>) · [Каталог Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-timing/catalog.json>)

| Фракция | Сигнал | Статус | Улучшение | Время, с | Всего / ПВО | Банк М/Г | Снабжение 6, 8, 10 мин |
|---|---|---|---|---|---|---|---|
| Nod | земля | passed | NodLightWeaponsLevel1 | 305–465 | 33 / 15 | 75/203 | 43/48 · 59/80 · 80/88 |
| Nod | воздух | passed | NodLightWeaponsLevel1 | 305–465 | 33 / 21 | 155/153 | 44/48 · 62/72 · 80/88 |
| Human | земля | passed | Rhra | 258–418 | 25 / 25 | 2505/50 | 56/60 · 84/92 · 98/112 |
| Human | воздух | unresolved | Rhra | 258–418 | 26 / 26 | 2190/50 | 56/60 · 84/92 · 98/104 |
| UPLL | земля | passed | InfantryRifleRangeUpgrade | 346–496 | 50 / 27 | 305/56 | 41/46 · 61/62 · 100/110 |
| UPLL | воздух | passed | InfantryRifleRangeUpgrade | 320–470 | 57 / 39 | 30/16 | 41/46 · 62/62 · 104/110 |

Во всех шести мирах сверены расходы и выпуск каждого бойца по предыдущим приказам своего производителя. До контакта приказы совпали внутри пар. У Nod совпали все приказы, события, минутные показатели и паузы с предыдущим отчётом. Прошли 152 теста Node.

Для зачёта требуется баланс обоих ресурсов, завершение исследования и увеличение числа бойцов за каждую минуту после 360 с. В паре дополнительно должны вырасти число и доля бойцов с ПВО, выпущенных после сигнала. Снабжение указано как занятое и доступный предел. Показатель idle учитывает пустую очередь обучения, в том числе возможное время исследований в том же здании.

## Изменения и границы

- Для обычной стройки используется существующий SimEco_SendBuilder. При завершении сверяются создатель и маршрут постройки. Расходуемый строитель UPL сохраняет идентификатор в истории после исчезновения. Подготовка и размещение через SimYard остаются для зарегистрированных дворов.
- В экспорт исследований попадают и фракции без двора. Разрешены явные и автоматически создаваемые кнопки, проверяются отрицание наличия улучшения или равенство его счётчика нулю. Неизвестные обязательные условия не обходятся.
- Human построил hbar на 200 с, hbla на 254 с и выпустил первого hrif на 282 с. В обоих вариантах доля ПВО уже 100%. Потребуется сравнение с доступной наземной альтернативой при тех же ресурсах и технологиях. Проверить отсутствующее требование hfoo и доступность повторного заказа Hamg. В обоих мирах симулятор выпустил три Hamg. До проверки ограничений героев этот факт не считать ошибкой мода. На 600 с остаётся свыше 2000 минералов при 50 газа.
- [Предварительный отбор 21 фракции](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-general/routes.json>) использует четыре входа с отдельными хешами. У 12 из 18 фракций без двора нашёлся кандидат на цепочку до бойца, включая выпуск через личинку. Это только анализ графа. У UED, Keir и Synd нужно отдельно проверить вызов строителя, заряды и зависимости. Для NightElf, Orc и Undead нет подтверждённой цепочки в строгой выборке. [Неразрешённые требования](FACTION_BALANCE_FINDINGS.md#запрос-владельцу-по-начальному-выпуску) не снимались. Для Nod, GDI и Scrin применяется проверка двора, число прямых цепочек не рассчитывается.
- [Runtime S170](<C:/Projects/ModKit/multiverse/runtime/reports/runtime-migration-2026-12-01.md>) проверил аргументы bo_Step в UVB. Обновление Host и совместная сверка Amphion ведутся отдельно с сохранённым комплектом S168.

## Как повторить

Из tools/ai в новом каталоге. Запуск Human с неразрешённой реакцией возвращает код 1 и сохраняет полный отчёт. Исходные каталоги и результаты принадлежат crossover-library.

```powershell
$dev='C:/MKTEMP/viseai-mcv-21'
$res='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-timing'
$pr='C:/Temp/crossover-library/production-general/repeat'
New-Item -ItemType Directory $pr
$env:TMP=$env:TEMP=$pr
$env:MULTIVERSE_KERNEL_WASM='C:/Projects/ModKit/multiverse/runtime/provider/dist/kernel.wasm'
$tsx='C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD'
node game/build-tech-targets.mjs "$dev/catalog-source.json" "$pr/research.json" '--casc=C:/Apps/StarCraft II' --battle-facts --trace-requirements --race=Human --race=UPLL --race=NightElf --race=Orc --race=Undead
foreach ($race in 'UPLL','Human','Nod') {
    $inputCatalog = if ($race -eq 'Nod') { "$res/catalog.json" } else { "$pr/research.json" }
    & $tsx sim/runtime-map.ts --production-campaign $inputCatalog "$pr/final-$race.json" "--race=$race"
}
node --test sim/test-technology.mjs
```
