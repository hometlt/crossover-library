# Проверка выбора исследований по каталогу

14.12.2026. Владелец crossover-library. SC2 не запускался.

[Итоговая сводка](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/final-summary.json>) · [17 фракций](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/hall-base.json>) · [Hyperwar на копии](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/hall-hw.json>). После изменения приоритета двора повторены все 42 ветки. В двух отчётах подтверждены точный состав первой очереди, 21 успешная пара и 63 сравнения. Числа исследований остались 78 и 152. Сравнение rows с предыдущей сборкой показало изменения только у Scrin. Подтверждён выбор и расход на исследования в WASM, без проверки действия полученных улучшений на бой.

## Область проверки

RankedProduction600 в sim/runtime-map.ts теперь передаёт контроллеру Galaxy все поддерживаемые стартовые улучшения вместо первых двух. Сохраняются проверки доступности производителя и кнопки, цены, времени, целевых бойцов, условия Use и скрытия после заказа. Варианты с неизвестными ограничениями и следующие уровни цепочек требуют отдельной проверки. Контроль с одним рецептом и воспроизведение двух команд остались без изменений.

В режиме --roster --ranked-research sim/production-checkpoints.mjs восстанавливает список из каталога и сверяет его с каждой веткой. [Отрицательный контроль](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/negative.log>) отверг отчёт Nod, где обе ветки потеряли два последних варианта. [Проверки логики технологий и отчётов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/tests.log>).

## Hyperwar, только копия

Предложен один файл crossover-warcraft/mods/Hyperwar-Versus-Vise-Data.SC2Mod/Base.SC2Data/GameData/UpgradeData.xml. [Патч](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/armor.patch>) добавляет 54 AffectedUnitArray из [семи списков](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/targets.json>). Проверены TechInfoUpgradeUsed в CDataCollectionUnit и существование каждого CUnit при наличии EffectArrayTemplate для LifeArmor. Это явная привязка для оценки полезности. Не подтверждены реальное применение брони и масштабирование по уровням. Шаблоны и цены сохранены. Патч прошёл git apply --check. Изменение файла владельца требует согласования.

В сравнении с исходным экспортом данные четырёх рас и трёх штатных контролей совпали за исключением этих семи списков. Для отбора стартовых исследований из них подошли пять. Ruar и Rerh не вошли. [Четыре пары](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/hyperwar.json>) прошли, 12/12 сравнений по Banshee, Mutalisk и Void Ray. В обеих ветках Human завершили Rhla на 439 с, Orc — Roar на 460 с. NightElf заказали Rema на 459 с и завершили на 619 с. У Undead Rucr завершилось на 745 с в контроле и 715 с против воздуха. Завершения после 600 с не учитываются в зачёте десятиминутного сценария.

## Первый проход расширенного списка

[Сводка исследований](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/studies.json>) охватывает 20 полных пар, всего 121 вариант по этим фракциям. К 600 с в 40 ветках завершено 77 исследований, к 840 с — 160. Это число завершений с повторами между ветками. [Панель по 16 фракциям](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/sixteen.json>) прошли 15, в том числе Nod, GDI и Scrin. После сигнала у TerU было 24/29 бойцов ПВО в контроле и 26/32 против воздуха. Их доля снизилась. У Luxoria [отдельная остановка](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/full-Luxoria.log>) до формирования пары. Таким образом пройдено 19 из 21 на данном шаге с двумя каталогами. Наземная и воздушная ветки — парные тесты с синтетическим сигналом. Сравнения с тремя целями оценивают состав по каталогу. Матчи и размены в бою сюда не входят.

## Повтор после изменения Galaxy

Один и тот же ModelEconomyBuilder исключает отдельного строителя из выбора боевых вариантов и оценки улучшений. В Upgrades.galaxy прогноз продолжает влиять на приоритеты и подготовку лаборатории. Покупка обычного боевого улучшения ждёт первого готового получателя. Для ускорения производства есть исключение. Проверка в production-checkpoints.mjs сверяет наличие готового получателя у каждого ранжированного исследования с известными целями до 600 с. Не проверяет изменение характеристик в бою.

[Luxoria до исправления](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/lux-detail.log>). На 480 с в воздушной ветке были готовы только строитель и три здания из списка магической брони. Первого мага заказали на 481 с. После исключения строителя одного прогноза всё ещё хватало для преждевременной покупки. С проверкой готового бойца на 480 с выбрана физическая броня. Маг вышел на 526 с, магическая броня заказана на 576 с.

В Army.galaxy при полностью воздушном составе противника и доступной по бюджету альтернативе ПВО наземные бойцы сверх плановой доли больше не занимают очередь. Дополнительные покупки вне плана также учитывают эту угрозу. TerU после сигнала выпустили 24/29 бойцов ПВО в контроле и 27/29 при воздушной угрозе. Побочный результат у Undead — в воздушной ветке на 600 с шесть бойцов вместо семи, из них три с ПВО. Это повод отдельно исследовать стоимость армии и время простоя, данных для изменения баланса юнитов нет.

[17 фракций](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/ready-base.json>) и [четыре на копии Hyperwar](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/ready-hw.json>) прошли парный RankedProduction600. 63/63 сравнений составов, без моделирования урона в бою. На [21 фракцию](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/ready.json>) приходится 126 доступных вариантов после отбора. За 42 ветки до 600 с завершено 78 исследований, до 840 с — 152. Для каталога 17 фракций использованы профили стенда UED, Dragon, Nod, GDI и Scrin. Кандидаты Hyperwar поступили из тестовой копии. Подтверждения в установленной игре нет.

[62 теста](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/verified-tests.log>) и [проверка временных пакетов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/package.log>) выполнены до эксперимента с резервом. Пакеты в игру не переносились.

## Резерв и снабжение при экспансии

В [первой проверке 720 с](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/yards.log>) у Scrin против земли Explorer развернулся на 593 с. Двор подготовил ещё два реактора. Вторая база оплачена на 697 с и заработала на 739 с. Эксперимент с удержанием денег на период занятости двора сдвинул готовность на 784 с и был снят.

В Economy.galaxy после выбора площадки и отправки аванпоста проверяется снабжение от новой базы и её время по модели относительно поставщика снабжения. Если база даёт не меньше и занимает не дольше, сначала выполняется попытка экспансии. Обычная проверка снабжения остаётся в том же цикле. Для Scrin это 14 против 12 мест. Двор оплатил базу на 622 с, разместил на 662 с, готовность на 664 с. Условия проверки второй базы не менялись.

| Фракция | Контроль, с | Воздушная угроза, с |
|---|---:|---:|
| Nod | 628 | 604 |
| GDI | 657 | 665 |
| Scrin | 664 | 623 |

[Проверка развёртывания и второй базы](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/hall-yard.json>) прошла 6/6. [Тихая экономика](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/eco.json>) для этих трёх фракций совпала с базовыми 60 срезами у каждой. Задержка снабжения рабочих в Economy600 нулевая. В расширенной ветке против авиации у Nod накоплено четыре секунды к 720 с.

## Вход для UV Runtime

[Пакеты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/packages>) · [SHA-256 по всем 59 файлам](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/sha256.json>) · [Проверка 42 файлов Galaxy](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/package-final.log>). Хеш файла sha256.json — 6458063643b968f64935ee5058f848bb41831fe45a195f690626c96142d205b0. Собраны ViseAI со stock-config-only и ViseAIData. Экземпляры нестандартных профилей для матча должны приходить из данных фракций. Сборка не устанавливалась. Следующий контроль Runtime — связать с текущим каталогом и повторить парные прогоны Amphion. В результаты здесь не включены матчи S168, управление обеими сторонами, применение эффектов улучшений в бою и зачёт Hard.

## Контроль боевых эффектов в Runtime

На версии multiverse b67771a [контроль владельца Runtime](<C:/Projects/ModKit/multiverse/runtime/test/sc2-combat.test.ts:64>) выполнен в Node с повтором в установленном Chrome. [Результат](<C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-armor-proof/chrome-combat.log>). После первого удара у обоих 39 здоровья. В контрольной ветке после следующего удара 33/33. После восстановления снимка и прямой выдачи технологии первому игроку 35/32. В [фикстуре](<C:/Projects/ModKit/multiverse/runtime/test/sc2-combat-fixture.ts:141>) явно заданы +2 брони и +1 урона. Нативный повтор SC2 не проводился.

[Компоновщик боя](<C:/Projects/ModKit/multiverse/runtime/tools/amphion-combat.mjs:21>) принимает очередь исследований и функции поправок к бою. При [подготовке боевого Host](<C:/Projects/ModKit/multiverse/runtime/tools/prepare-amphion-combat-host.mjs:34>) оба аргумента пропущены. Для Nod и Hyperwar нужно связать оплаченный заказ с моментом готовности технологии и подтвердить разницу здоровья до и после готовности на одном снимке. Вход AffectedUnitArray сам по себе не задаёт численную поправку. Контроль не доказывает эффекты кастомных исследований.

Повтор из C:/Projects/ModKit с установленным Chrome и текущим ядром.

```powershell
$w='C:/Temp/multiverse/vise-armor-proof'
New-Item -ItemType Directory -Force $w|Out-Null
$env:TMP=$env:TEMP=$w
$env:MULTIVERSE_KERNEL_WASM='C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm'
Set-Location multiverse

$env:MULTIVERSE_BROWSER_EXECUTABLE='C:/Program Files/Google/Chrome/Application/chrome.exe'
node --test --test-name-pattern="an in-match technology unlock" runtime/test/sc2-combat.test.ts *> "$w/chrome-combat.log"
 Get-Content "$w/chrome-combat.log" -First 18
exit $LASTEXITCODE
```

## Воспроизведение итогового прохода

Из tools/ai. Для повторения выбрать свободную папку задачи. Контроль на 17 фракциях использует updated.json из [предыдущего экспорта](ROSTER_REPAIRS.md). При отсутствии старого временного каталога пересобрать его указанной там командой с теми же профилями. Для Hyperwar собрать копию из текущих модов по [схеме contact/runtime](PROFILE_CONTACT.md), оставив crossover-warcraft/mods/Hyperwar-Versus-Vise-Data.SC2Mod настоящей копией без junction. Прочие зависимости подключить для чтения, включая crossover-warcraft/assets. Патч применять только к копии до формирования очереди, только если в ней ещё нет этих семи списков. Исходная папка задачи C:/Temp/crossover-library/armor-study.

```powershell
$w='C:/Temp/crossover-library/armor-study-repeat'
$env:TEMP=$env:TMP=$w
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm"
$loader='file:///C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/types.mjs'
$ai=(Get-Location).Path
git -C "$w/runtime/Mods/crossover-warcraft" apply --check 'C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/armor.patch'
if($LASTEXITCODE){throw 'check copy'}
git -C "$w/runtime/Mods/crossover-warcraft" apply 'C:/Projects/ModKit/.temp/Owners/crossover-library/retained/armor-study/armor.patch'
if($LASTEXITCODE){throw 'patch copy'}
node game/refresh-match-queue.mjs C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/source-queue/current.json "$w/queue.json" "$w/runtime" *> "$w/refresh.log"
if($LASTEXITCODE){Get-Content "$w/refresh.log" -Tail 10;exit 1}
node game/build-tech-targets.mjs "$w/queue.json" "$w/facts.json" '--casc=C:/Apps/StarCraft II' --battle-facts --trace-requirements --race=Human --race=NightElf --race=Orc --race=Undead --race=Terr --race=Zerg --race=Prot *> "$w/build.log"
Get-Content "$w/build.log" -Tail 9;if($LASTEXITCODE){throw "export"}
$env:VISE_TRACE_PRODUCTION='1';$env:VISE_TRACE_EXPANSION='1';'Scrin','GDI','Nod' | ForEach-Object -Parallel {
Set-Location $using:ai
$id=$_;$root=$using:w
node --import $using:loader sim/runtime-map.ts --production-campaign "C:/Temp/crossover-library/retry-roster/updated.json" "$root/hall-$id.json" "--race=$id" --ranked-research --study-period=3 *> "$root/hall-$id.log"
"$id $LASTEXITCODE"
} -ThrottleLimit 3
$env:VISE_TRACE_PRODUCTION='1';$env:VISE_TRACE_EXPANSION='1'
$hwids='Human','Orc','NightElf','Undead'
'TerU','Luxoria','Human','NightElf','Orc','Undead','UED','UPLL','BWPr','BWZe','BWTe','Xayi','Keir','PrTD','Synd','Dragon','Gen','ZHBR'|ForEach-Object -Parallel {
Set-Location $using:ai
$id=$_;$folder=$using:w;$hwids=$using:hwids
$inputFile=if($id -in $hwids){"$folder/facts.json"}else{'C:/Temp/crossover-library/retry-roster/updated.json'}
node --import $using:loader sim/runtime-map.ts --production-campaign $inputFile "$folder/hall-$id.json" "--race=$id" --ranked-research --study-period=3 *> "$folder/hall-$id.log"
"$id $LASTEXITCODE"
} -ThrottleLimit 8
$files=@('Scrin','Nod','GDI'|ForEach-Object {"$w/hall-$_.json"});node --import $loader sim/production-checkpoints.mjs "$w/hall-yard.json" --ranked-research --roster=Scrin,Nod,GDI "--catalog=C:/Temp/crossover-library/retry-roster/updated.json" --require-yard-expansion --target=Banshee --target=Mutalisk --target=VoidRay @files *> "$w/hall-yard.log"; if($LASTEXITCODE){throw "panel failed"};Get-Content "$w/hall-yard.log" -First 9
$files=@('UED','TerU','ZHBR','Dragon','Keir','Gen','Xayi','Synd','BWTe','BWZe','Nod','GDI','Scrin','PrTD','BWPr','UPLL','Luxoria'|ForEach-Object {"$w/hall-$_.json"});node --import $loader sim/production-checkpoints.mjs "$w/hall-base.json" --ranked-research --roster=UED,TerU,ZHBR,Dragon,Keir,Gen,Xayi,Synd,BWTe,BWZe,Nod,GDI,Scrin,PrTD,BWPr,UPLL,Luxoria "--catalog=C:/Temp/crossover-library/retry-roster/updated.json"  --target=Banshee --target=Mutalisk --target=VoidRay @files *> "$w/hall-base.log"; if($LASTEXITCODE){throw "panel failed"};Get-Content "$w/hall-base.log" -First 9
$files=@('Human','Orc','NightElf','Undead'|ForEach-Object {"$w/hall-$_.json"});node --import $loader sim/production-checkpoints.mjs "$w/hall-hw.json" --ranked-research --roster=Human,Orc,NightElf,Undead "--catalog=$w/facts.json"  --target=Banshee --target=Mutalisk --target=VoidRay @files *> "$w/hall-hw.log"; if($LASTEXITCODE){throw "panel failed"};Get-Content "$w/hall-hw.log" -First 9
node --import $loader --test game/test-air-contact-budget.mjs game/test-area-threats.mjs sim/test-production-checkpoints.mjs sim/test-technology.mjs
node mods/make-ai-switch.mjs "$w/final/mods" --vise --stock-config-only *> "$w/package-final.log"
if($LASTEXITCODE){Get-Content "$w/package-final.log" -Tail 8;exit 1}
node mods/make-ai-switch.mjs "$w/final/mods" --vise-data *>> "$w/package-final.log"
if($LASTEXITCODE){Get-Content "$w/package-final.log" -Tail 8;exit 1}
node --import $loader sim/check-game-build.ts "--vise=$w/final/mods/ViseAI.SC2Mod/Base.SC2Data/TriggerLibs/Vise" *>> "$w/package-final.log"
Get-Content "$w/package-final.log" -Tail 7;exit $LASTEXITCODE
```

Для отдельной тихой проверки после подготовки baseline.json по [инструкции](ROSTER_REPAIRS.md) выполнить в отдельной сессии с теми же переменными.

```powershell
'Scrin','GDI','Nod'|ForEach-Object -Parallel {
Set-Location $using:ai
$id=$_;$folder=$using:w
node --import $using:loader sim/runtime-map.ts --economy-campaign 'C:/Temp/crossover-library/retry-roster/updated.json' "$folder/quiet-$id.json" "--race=$id" *> "$folder/quiet-$id.log"
"$id $LASTEXITCODE"
} -ThrottleLimit 2
node sim/economy-checkpoints.mjs "$w/eco.json" 'C:/Temp/crossover-library/retry-roster/baseline.json' "$w/quiet-Scrin.json" "$w/quiet-Nod.json" "$w/quiet-GDI.json";exit $LASTEXITCODE
```
