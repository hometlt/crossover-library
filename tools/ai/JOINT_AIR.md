# Развитие и реакция на авиацию, 13.12.2026

Владелец crossover-library. [Каталог](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/joint-air/facts.json>) · [42 ветки с контрольными точками](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/joint-air/panel.json>) · [Повтор трёх фракций с правкой снабжения](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/joint-air/rim.json>) · [206 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/joint-air/tests-final.log>) · [Чтение Glossary](GLOSSARY_LOOKUP.md).

## Условия зачёта

Базовая [сборка joint-release](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/joint-release/manifest.json>) совпала по 59 файлам пакетов с visibility-release. В одном дереве зависимостей использованы две физические копии с патчами. Для согласования у владельцев остаются ровно два файла.

- [Synd, EffectData.xml](SYND_POSITION.md) в Synoid-Data.SC2Mod, исправление ссылки эффекта.
- [Hyperwar, RequirementData.xml](HYPERWAR_INPUT.md) в Hyperwar-Versus-Vise-Data.SC2Mod, исправление 14 требований.

Установленные XML не менялись. Содержимое всех 24 выборок совпало с предыдущими проверками по отдельности. Esch и LuxoriaCoop исключены. Для неизменённых модов предыдущий результат 16/21 сохраняется. SC2 не запускался.

На общей конфигурации 21/21 пар прошли Production600. В каждой паре Galaxy под WASM развивается до 600 с с наземным либо воздушным сигналом на 240 с. Во всех 42 ветках есть выпуск, завершённое исследование и сходится учёт ресурсов. Для готового состава проверены рост числа и доли подходящих бойцов с учётом неопределённых атак по каждой из 19 видимых целей. Это 399 оценок по 42 веткам. Боёв с этими целями не было. Статус Hard без изменений.

Опция --roster проверяет точный состав, графы, исходники Galaxy на диске, runner, каталог морфов, входы Runtime и ядро WASM. Из 21 пары 16 используют основной набор, UED подключает вызов строителя, четыре Hyperwar подключают морфы. В production.windows даны доход, расходы, банк, выпуск, время на лимите и суммарные секунды работы и пустой очереди производителей для окон 241–360, 361–480, 481–600. Пустая очередь сама по себе не доказывает доступность заказа. В исходных JSON рядом с panel.json поле checkpoints[].economy содержит supplyWhy, supplyNotes, supplyComing.

## Наблюдения

| Фракция | Наземная ветка, ПВО / всего | Воздушная ветка, ПВО / всего | Исследование завершено, с |
|---|---:|---:|---:|
| Nod | 16/35 | 24/32 | 455 / 450 |
| GDI | 8/28 | 21/26 | 435 / 380 |
| Scrin | 1/24 | 7/15 | 540 / 600 |
| Undead | 1/7 | 3/7 | 580 / 555 |

- [Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/joint-air/Scrin.json>) на 360, 480 и 600 с имеет одну базу. При авиации в последнем окне пустует 92 из 240 секунд производственных мощностей. Проверить сроки экспансии и доступные варианты в момент резерва ScrinGroundWeaponsLevel1.
- [Undead](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/joint-air/Undead.json>) при авиации имеет разрыв выпуска до 86 с. Вторая база отмечена только на последнем из трёх срезов. Сравнить порядок развития и стоимость армии, включая героя.
- [BWZe](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/joint-air/BWZe.json>) сохраняет 2405 и 2230 минералов, во всех 87 очередях личинок каждой ветки есть заказы. У [Keir](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/joint-air/Keir.json>) в наземной ветке остаётся 2405 минералов, использованы 46 из 46 зарядов. Проверить раннее расширение числа источников выпуска. Изменения баланса пока не обоснованы.

## Правка снабжения

[Контроль Dragon](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/joint-air/Dragon.json>) · [После изменения](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/joint-air/rim-Dragon.json>) · [Новая сборка и исходники](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/supply-rim-release/manifest.json>) · [Партии](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/supply-rim-release/batches.json>) · [Завершение очередей](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/supply-rim-release/completion.json>).

При заявленной дальности 7 поиск заканчивался на 6. В конце обеих веток supplyWhy=5, места нет. В Economy.galaxy стационарный производитель снабжения проверяет полный разрешённый радиус. Проверки дистанции при приказе сохранены. Строительный двор с расчётным радиусом и размещение обороны не изменены. В финальном окне 481–600 с получены следующие значения.

| Dragon | На лимите, с | Пустая очередь, суммарно с | Бойцов на 600 с | Минералы на 600 с |
|---|---:|---:|---:|---:|
| Земля | 101 → 94 | 453 → 317 | 49 → 51 | 1020 → 125 |
| Воздух | 41 → 1 | 231 → 105 | 53 → 55 | 1705 → 860 |

ZHBR и Keir дали идентичные массивы rows до и после. На новой сборке проверены только эти три пары и 19 целей. У Dragon сохраняется длительное ограничение в наземной ветке. Повторить весь состав после обновления графов. Для Runtime SHA-256 пакетов 901a6d32881d035f4855818561309e8ecf0d04aca09428ce56ca4a67716f9c51. Из 59 файлов относительно joint-release изменён только Economy.galaxy. В обеих сборках повтор из 73 исходников дал те же файлы и результаты пяти партий.

## Повтор из сохранённого каталога

Для повтора использовать свободные имена в папке задачи. Для варианта снабжения заменить joint-release на supply-rim-release и ограничить список Dragon,Keir,ZHBR. Сохранённый facts.json фиксирует входные профили общего прогона.

```powershell
$ai='C:/Apps/StarCraft II/Mods/crossover-library/tools/ai'
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MODKITX_SC2_ROOT='C:/Apps/StarCraft II'
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/multiverse/runtime/provider/dist/kernel.wasm"
$tsx="$env:MODKIT_ROOT/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD"
$out='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/joint-air'
$pr='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release'
$w='C:/Temp/crossover-library/joint-air/replay'
$env:TEMP=$env:TMP=$w
New-Item -ItemType Directory $w -ErrorAction Stop
$phase='UED,UPLL,TerU,PrTD,ZHBR,Dragon,Keir,Gen,Xayi,Synd,BWTe,BWPr,BWZe,Luxoria,Human,NightElf,Orc,Undead,Nod,GDI,Scrin'.Split(',')
$ai="$pr/joint-release/source"
Set-Location $ai
$env:VISE_TRACE_PRODUCTION='1';$env:VISE_TRACE_EXPANSION='1'
$phase |ForEach-Object -Parallel {
 Set-Location $using:ai;$d=$using:w;$r=$_
 & $using:tsx sim/runtime-map.ts --production-campaign "$using:out/facts.json" "$d/$r.json" "--race=$r" *> "$d/$r.log"
 if(!(Test-Path "$d/$r.json")){Get-Content "$d/$r.log" -Tail 8;throw $r}
 "$r $LASTEXITCODE"
} -ThrottleLimit 7
$targets=@('--target=GDIOrca') + @(node -e 'let a=require(process.argv[1]);for(let r of ["Terr","Zerg","Prot"])for(let t of a[r].types)if(t.combat?.flies&&t.battle&&!t.structure)console.log("--target="+r+"/"+t.id)' "$out/facts.json")
$files=@($phase | ForEach-Object {"$w/$_.json"})
node sim/production-checkpoints.mjs "$w/panel.json" "--catalog=$out/facts.json" "--roster=$($phase -join ',')" @targets @files
```

Для повторной оценки готовых веток в последней команде использовать файлы из $out вместо $w и новое имя результата. Каталог получен из C:/Temp/crossover-library/joint-air/runtime с двумя указанными копиями, пакетами joint-release и остальными установленными зависимостями. Из tools/ai для нового экспорта в свободные файлы использовать полный список выше.

```powershell
$src='C:/Temp/crossover-library/contact/current.json'
$rt='C:/Temp/crossover-library/joint-air/runtime'
$scope=@($phase|ForEach-Object {"--race=$_"})
node game/refresh-match-queue.mjs $src "$w/queue.json" $rt
if($LASTEXITCODE){throw 'queue'}
node game/build-tech-targets.mjs "$w/queue.json" "$w/facts.json" '--casc=C:/Apps/StarCraft II' --battle-facts --trace-requirements --race=Terr --race=Prot --race=Zerg @scope --profile-fixture=UED --profile-fixture=Dragon --profile-fixture=Nod --profile-fixture=GDI --profile-fixture=Scrin *> "$w/export.log"
Get-Content "$w/export.log" -Tail 6
if($LASTEXITCODE){throw 'export'}
```
