# Профили для контрольного экспорта, 13.12.2026

Владелец crossover-library. [Без профиля](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/current.json>) · [С явными профилями](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/profiles.json>) · [Исходная очередь](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/source-queue/current.json>) · [Исходники, 71 вход и пакеты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/lead-release/manifest.json>).

Старая очередь указывала на подготовленные копии модов, в которых ViseMeleeProfiles.xml и зависимость от ViseAIData уже присутствовали. В установленном наборе эти профили не обнаружены для UED, Dragon, Nod, GDI и Scrin. Изменяется порядок числовых индексов типов. Сравнение по ID показало прежние цены, снабжение, скорость, combat и battle. В glossary изменились только три ссылки на Marine. В 21 фракции 325 отобранных типов, 116 с двумя списками, восемь с одним, 201 без рекомендаций. Ещё 36 штатных ориентиров. Esch и LuxoriaCoop не выбирались. Обновление отпечатков общей очереди касается всех её записей и не запускает сценарии.

Для диагностики добавлен явный параметр --profile-fixture=ID. Исходники данных — текущая UniversalAI.UserData.xml и экземпляры из race-config.json через raceProfileXml, как для карты. Обычный экспорт не подставляет их автоматически. Выбранные фракции отражены в offlineProfileFixtures, обе суммы SHA-256 добавлены в inputs с меткой offline-profile-fixture. Загрузка останавливается, если граф уже содержит UniversalAI. Результат моделирует подключение данных к карте. Сам файл Amphion и моды владельцев не изменялись.

[UED без профиля](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/current-UED.json>) не вызывает строителя, обе ветки заканчиваются на одной базе без бойцов с банком 6600/0. [Старый контроль](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/prior-UED.json>) использует [прежний каталог](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup/resolved.json>). [Отдельный экспорт UED](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/ued-profile.json>) включает стоимость 50, дальность 10 и параметры заряда WarpUEDBeacon, полученные из данных. Установленные моды и отдельная сборка ViseAI ca39552b не тождественны. Production600 исполняет Galaxy из tools/ai, содержимое установленного пакета не заменялось.

## Сверка

[Отчёт UED с профилем](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/fixture-UED.json>) и [проверка по маскам](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/ued-checked.json>) дали 2/2. На земле 26 вызовов строителя, 41 боец, из них 12 с ПВО, исследование на 489 с. При авиации 25 вызовов, 40 бойцов, из них 35 с ПВО, исследование на 494 с. По две базы. Обе строки со всеми приказами, расходами и событиями совпали с прежним контролем после исключения идентификатора графа. Модуль SimBuilderCall подключается только с соответствующим профилем, поэтому без профиля изменяется и хеш набора Galaxy. [Проверка по GDIOrca](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/prior-orca.json>) выполнена для старого контроля. В отдельном экспорте UED нет данных GDI.

[192 теста](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/profile-tests.log>) подтвердили равенство данных всех 24 рас в profiles.json и прежнем каталоге после учёта трёх добавленных слабостей. Метаданные источников проверяются отдельно. Прочие 20 фракций в этом сравнении Production600 не прогонялись. Для следующего общего прогона брать profiles.json, для отрицательного контроля current.json. До допуска к SC2 доказать наличие схемы и профилей в фактическом графе карты. Никаких команд из сохранённой очереди матчей не выполнять.

## Воспроизведение

Команды из tools/ai. При восстановлении временного корня подключать только источники для чтения. В C:/Temp/crossover-library/contact/runtime находятся junction к установленным каталогам семи семейств модов и Versions для проверки хеша клиента. ViseAIStockOpponent.SC2Mod взят из runtime прежней очереди. Не удалять содержимое по этим ссылкам. Для повторной сборки выбрать свободное имя задачи. Обновление очереди запустить только при необходимости перечитать пакеты, сверить изменения до сопоставления с сохранёнными отчётами. Клиент не запускается.

```powershell
$pr='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact'
$p='C:/Temp/crossover-library/contact/repeat'
New-Item -ItemType Directory $p -ErrorAction Stop
$env:TEMP=$env:TMP=$p
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/multiverse/runtime/provider/dist/kernel.wasm"
$phase='UED,UPLL,TerU,PrTD,ZHBR,Dragon,Keir,Gen,Xayi,Synd,BWTe,BWPr,BWZe,Luxoria,Human,NightElf,Orc,Undead,Nod,GDI,Scrin'.Split(',')
$scope=@($phase | ForEach-Object {"--race=$_"})
$q=Get-Content 'C:/MKTEMP/viseai-mcv-21/catalog-source.json' -Raw|ConvertFrom-Json -AsHashtable
$root="$p/runtime/Mods"
New-Item -ItemType Directory $root -ErrorAction Stop|Out-Null
foreach($name in 'crossover-allraces','crossover-broodwar','crossover-emperor','crossover-generals','crossover-library','crossover-tiberium','crossover-warcraft','ViseAIStockOpponent.SC2Mod'){
 $from=if($name -eq 'ViseAIStockOpponent.SC2Mod'){$q.runtime}else{'C:/Apps/StarCraft II'}
 $dir=Get-Item -LiteralPath "$from/Mods/$name" -ErrorAction Stop
 New-Item -ItemType Junction -Path "$root/$name" -Target $dir.FullName -ErrorAction Stop|Out-Null
}
$src='C:/MKTEMP/viseai-mcv-21/catalog-source.json'
node game/refresh-match-queue.mjs $src "$p/current.json" "$p/runtime" *> "$p/refresh-view.log"
if($LASTEXITCODE){throw 'refresh'}
New-Item -ItemType Junction -Path "$p/runtime/Versions" -Target 'C:/Apps/StarCraft II/Versions' -ErrorAction Stop|Out-Null
$common=@('--casc=C:/Apps/StarCraft II','--battle-facts','--trace-requirements')
node game/build-tech-targets.mjs "$p/current.json" "$p/plain.json" @common --race=Terr --race=Prot --race=Zerg @scope
node game/build-tech-targets.mjs "$p/current.json" "$p/profiles.json" @common --race=Terr --race=Prot --race=Zerg @scope --profile-fixture=UED --profile-fixture=Dragon --profile-fixture=Nod --profile-fixture=GDI --profile-fixture=Scrin
node sim/matchup-inventory.mjs "$p/profiles.json" "$p/inventory.json"
$env:VISE_TRACE_PRODUCTION='1'
foreach($f in 'plain','profiles'){
  tsx sim/runtime-map.ts --production-campaign "$p/$f.json" "$p/$f-UED.json" --race=UED
}
$env:VISE_CONTACT=$env:VISE_PROFILE_COMPARISON=$pr
$env:VISE_GLOSSARY_INVENTORY="$pr/profiles-inventory.json"
$env:VISE_GLOSSARY_NOD=$env:VISE_GLOSSARY_TIB=Join-Path (Split-Path $pr) yard-start/readback.json
$tests=(Get-ChildItem .,game,sim -File -Filter 'test-*.mjs').FullName
node --test --test-concurrency=2 @tests
```

Ветка plain ожидаемо вернула 1. Для проверки сравнения использованы сохранённые отчёты. Уточнение для точного повтора UED с отдельным каталогом — экспортировать с @common --race=UED --profile-fixture=UED. Отдельные команды проверки контакта находятся в [MATCHUP_CONTACT](MATCHUP_CONTACT.md).

## Защита очереди самолёта

14.12.2026, владелец crossover-library. [Профили и хеши](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/verified.json>) · [Galaxy](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/static.log>) · [11 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/air-profile.log>) · [WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/wasm.log>).

В UniversalAI до восьми строк BusyBehavior. Без BusyCharge эффект сам по себе резервирует очередь. При наличии BusyCharge на том же индексе резерв действует, пока у юнита есть указанная способность с зарядами и команда 0 ещё не на максимуме. Любой незаполненный магазин удерживает приказ. У Nod и GDI RTSAirplaneLocked защищает заход, RTSAirplaneDocked используется совместно с боезапасом. Reloading может оставаться до взлёта. У Scrin таких правил нет. После освобождения армия отправляет текущую цель. Проверены защита от тактической вставки, смена цели, независимость игроков и отсутствие чужой способности. Состояния нативов подставлены в WASM. Статика проверяет сигнатуры по 114 библиотекам.

Операторская сборка прежняя. В установленном tib-data профилей нет. Для этой проверки явно подключены экземпляры из race-config.json. До игрового допуска проверить включение профилей в граф Amphion и исполнение зарядов, в том числе неактивного вооружения Orca, отмены при потере площадки и повторного вылета. Нужен отдельный тест Runtime с реальными эффектами RTSAircraft. Изменений в tib-data и RTSAircraft нет.

Повтор из tools/ai в свободной подпапке. Для восстановления contact/runtime см. выше. В сохранённом types.mjs используется установленный esbuild multiverse для Node 26.

```powershell
$w='C:/Temp/crossover-library/flight-orders/repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TMP=$env:TEMP=$w
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm"
$loader='file:///C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/types.mjs'
node --import $loader sim/runtime-army-retreat.mts
node --import $loader sim/check-game-build.ts
node --test game/test-air-contact-budget.mjs
node mods/make-ai-switch.mjs "$w/mods" --vise --stock-config-only
node mods/make-ai-switch.mjs "$w/mods" --vise-data
node game/refresh-match-queue.mjs C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/source-queue/current.json "$w/current.json" C:/Temp/crossover-library/contact/runtime
node game/build-tech-targets.mjs "$w/current.json" "$w/flight.json" "--casc=C:/Apps/StarCraft II" --battle-facts --trace-requirements --race=Nod --race=GDI --race=Scrin --profile-fixture=Nod --profile-fixture=GDI --profile-fixture=Scrin
```

## Выбор активного магазина

14.12.2026, crossover-library. [Профили и хеши](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-loadout/verified.json>) · [До исправления](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-loadout/before-guard.log>) · [WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-loadout/wasm.log>) · [Перепутанные режимы](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-loadout/swapped.log>) · [Статика](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-loadout/static.log>) · [11 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-loadout/air.log>).

Уточнение к предыдущей записи. В [Orca](</C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/GDI/Aircraft/GDIOrca.xml:357>) и [Firehawk](</C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/GDI/Aircraft/GDIFirehawk.xml:631>) смена вооружения вызывает DisableCharges другого магазина. Старый ViseAI при пустом отключённом магазине не обновил точку 70 на 71. В новой схеме BusyMode указывает дополнительный Behavior на том же индексе, что BusyCharge. Если режим отсутствует на юните, строка пропускается. Без заданного режима работает прежняя проверка. Для Vertigo достаточно одного магазина. В ядре сборки нет идентификаторов этих фракций.

Прочитаны текущие каталоги с явными экземплярами UniversalAI, проверены ссылки, выполнены решения Galaxy в WASM для пяти вариантов. При намеренной перестановке двух BusyMode Orca тест зафиксировал ранний приказ при незаполненных ракетах. Смена режима в полёте, фактическое переключение за 10 секунд и работа аэродрома в игре не проверены. Пакет оператора и моды фракций не менялись.

**Для UV Runtime.** В galaxy-unit-behaviors.ts есть UnitBehaviorCount для ограниченного класса эффектов. В galaxy-catalog-entry.ts есть AbilArray, в galaxy-train-natives.ts есть AbilityCommand. Требуются UnitAbilityExists и UnitCheckAbilCmdState с HasCharges и MaxCharges по живому экземпляру, учёт общего Charge.Link, расхода, регенерации и RateMultiplierArray. В этой регрессии три натива подставлены. Следующая проверка на NodVertigoBomb должна исполнить реальный расход одного заряда, резерв площадки, ускорение на стоянке, снятие удержания, второй вылет и отмену при потере аэродрома. Не переносить отдельный счётчик из симулятора строителя в ИИ.

Повтор в окружении предыдущего раздела с новым рабочим каталогом и сохранённой очередью flight-orders. При изменении пакетов сначала обновить очередь указанной выше командой.

```powershell
$w='C:/Temp/crossover-library/flight-loadout/repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TMP=$env:TEMP=$w
node game/build-tech-targets.mjs C:/Temp/crossover-library/flight-orders/current.json "$w/flight.json" "--casc=C:/Apps/StarCraft II" --battle-facts --trace-requirements --race=Nod --race=GDI --race=Scrin --profile-fixture=Nod --profile-fixture=GDI --profile-fixture=Scrin
node --import $loader sim/runtime-army-retreat.mts "--flight-facts=$w/flight.json"
node --import $loader sim/check-game-build.ts
node --test game/test-air-contact-budget.mjs
node mods/make-ai-switch.mjs "$w/mods" --vise --stock-config-only
node mods/make-ai-switch.mjs "$w/mods" --vise-data
```

## Заряды в UVB

14.12.2026. [Профили и SHA-256](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-charges/verified.json>) · [10 повторов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-charges/flight.log>) · [31 тест](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-charges/air.log>) · [статика](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-charges/static.log>) · [тесты Runtime](<C:/Projects/ModKit/.temp/Owners/modkit-extensions-blizzard/retained/galaxy-unit-charges/runtime.log>).

Владелец crossover-library экспортирует из фактического Cost[0].Charge значения Link, Location, CountMax, CountUse, CountStart, TimeUse и TimeStart и проверяет AbilArray. Схема UniversalAI и экземпляры профилей подключены явно. В [проверке очереди](sim/runtime-army-retreat.mts) одно и то же исполнение UVB хранит запасы и выполняет решение Galaxy. ViseAI сравнивает CountLeft и CountMax. Из-за неопределённости HasCharges на пустом магазине этот флаг для посадки больше не используется.

Владелец modkit-extensions-blizzard, UV Runtime, согласовал [реализацию](</C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/modules/runtime/services/galaxy-unit-charges.ts>) и [тест](</C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/modules/runtime/test/galaxy-unit-charges.test.ts>). Группа определяется экземпляром юнита и Charge.Link. Проверены два юнита, две команды с разным расходом из одной группы, отказ без изменения снимка, первый интервал, неполный интервал при новом расходе, пауза, смена скорости, уничтожение, повторное создание и восстановление из снимка. Поддержаны только выбранные команды с целыми зарядами, целыми интервалами в циклах и целыми множителями 0–256. Общее подключение нативов, рождение, применение эффектов и смена скорости в матче требуют отдельного согласования с Runtime.

| Самолёт | Запас и время за заряд | Циклы на площадке ×1 | Циклы на площадке ×5 |
|---|---|---:|---:|
| Vertigo | 1 × 60 с | 944 | 189 |
| Orca | 12 × 10 с либо 20 × 6 с | 1904 | 381 |
| Firehawk | 12 × 10 с либо 2 × 60 с | 1904 | 381 |

Сценарий опустошает полный магазин, проверяет отклонение лишнего списания и задаёт 16 циклов подлёта. Для Vertigo при отсутствии CountStart принят полный начальный запас. GDI начинает с нуля и проходит первое заполнение. На стоянке обе скорости проверены как входы теста. Второй магазин GDI остаётся пустым. За цикл до готовности очередь удерживается, после заполнения принимается новая точка атаки и повторный расход. Повтор из снимка даёт идентичные байты. Сигналы стоянки, активного режима, наличия способности и изменения скорости заданы стендом. Это не доказывает время реального вылета.

В [Firehawk](</C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/GDI/Aircraft/GDIFirehawk.xml:198>) у AA Reloading нет локального множителя Charge. У AG на строке 419 указан 5. Проверить, влияет ли AG на ракеты при отключённом магазине бомб. Вывод о балансе пока преждевременен. Данные фракции и пакет оператора не менялись.

Повтор из tools/ai с новым выводом. Каталог очереди восстанавливается по разделу «Защита очереди самолёта». Загрузчик Node 26 из того же раздела.

```powershell
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm"
$loader='file:///C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/types.mjs'
$env:TMP=$env:TEMP='C:/Temp/crossover-library/flight-charges/repeat'
New-Item -ItemType Directory $env:TEMP -ErrorAction Stop
node game/build-tech-targets.mjs C:/Temp/crossover-library/flight-orders/current.json "$env:TEMP/flight.json" "--casc=C:/Apps/StarCraft II" --battle-facts --trace-requirements --race=Nod --race=GDI --race=Scrin --profile-fixture=Nod --profile-fixture=GDI --profile-fixture=Scrin
node --import $loader sim/runtime-army-retreat.mts "--flight-facts=$env:TEMP/flight.json"
node --import $loader sim/check-game-build.ts
node --test game/test-air-contact-budget.mjs game/test-area-threats.mjs
node mods/make-ai-switch.mjs "$env:TEMP/mods" --vise --stock-config-only
Push-Location "$env:MODKIT_ROOT/modkit-extensions-blizzard"
$env:TMP=$env:TEMP='C:/Temp/modkit-extensions-blizzard/galaxy-unit-charges'
New-Item -ItemType Directory -Force $env:TEMP | Out-Null
& ./node_modules/.bin/vitest.cmd run --config test/vitest.config.mjs --no-cache starcraft2/modules/runtime/test/galaxy-unit-charges.test.ts
Pop-Location
```

## Заряды в общем профиле Galaxy

14.12.2026. Владелец crossover-library. [Профили и SHA-256](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-profile/verified.json>) · [WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-profile/flight.log>) · [без профиля](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-profile/previous.log>). Владелец modkit-extensions-blizzard. [75 тестов](<C:/Projects/ModKit/.temp/Owners/modkit-extensions-blizzard/retained/charge-profile/regression.log>) · [сверка установленных библиотек](<C:/Projects/ModKit/.temp/Owners/modkit-extensions-blizzard/retained/charge-profile/corpus.log>) · [диагностика TypeScript](<C:/Projects/ModKit/.temp/Owners/modkit-extensions-blizzard/retained/charge-profile/typescript.json>).

При явном выборе charges в galaxy-source-profile.ts и chargeBindings в galaxy-authored-profile.ts запрос UnitAbilityExists сопоставляет текущий UnitGetType со списком AbilArray из каталога, включая способности без зарядов. UnitAbilityChargeInfo читает CountMax, CountUse и CountLeft. Незнакомый тип или запрос таймера дают отказ. Обе записи квалифицированы как approximate. Изменения списка способностей в процессе игры и установка новых команд на экземпляр не моделируются. Существующие вызовы без профиля сохраняют прежний режим.

Пять конфигураций на трёх типах проверены против всех пяти команд. В каждом случае снятие резерва при пустом магазине разрешило новый приказ. Обычный и ускоренный варианты повторили 10 снимков. Наличие способности и остаток читаются из общего профиля. Стенд ещё задаёт ключ команды, расход, начало захода, состояние площадки, загрузку вооружения, скорость и снятие резерва. Автоматическая реакция на потерю аэродрома и полный матч в Runtime остаются открыты. Инстансы UniversalAI поданы через --profile-fixture. Верный отчёт нового прогона содержит строки «5 live ability checks» для всех пяти вариантов.

С согласия владельца Runtime [реестр](</C:/Projects/ModKit/multiverse/runtime/reports/sc2-native-ledger.json>) обновлён на четыре позиции, включая ранее не отражённые TechTreeUnitAliasCount и TechTreeUpgradeCount. Проверка на установленном корпусе с записью, отключённой через SC2_NATIVE_LEDGER_WRITE=0, дала 247 из 2639. Проверка типов трёх общих файлов относительно индекса Git и двух новых файлов при одних и тех же зависимостях дала 10 диагностик до и 10 после без новых. Полная типизация проекта не подтверждена.

Повтор из tools/ai. Для нового каталога очереди использовать обновление из предыдущих разделов. Код игры не запускать.

```powershell
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm"
$loader='file:///C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/types.mjs'
$env:TMP=$env:TEMP='C:/Temp/crossover-library/charge-profile/repeat'
New-Item -ItemType Directory $env:TEMP -ErrorAction Stop
node game/build-tech-targets.mjs C:/Temp/crossover-library/flight-orders/current.json "$env:TEMP/flight.json" "--casc=C:/Apps/StarCraft II" --battle-facts --trace-requirements --race=Nod --race=GDI --race=Scrin --profile-fixture=Nod --profile-fixture=GDI --profile-fixture=Scrin
node --import $loader sim/runtime-army-retreat.mts "--flight-facts=$env:TEMP/flight.json"
node --import $loader sim/runtime-army-retreat.mts
Push-Location "$env:MODKIT_ROOT/modkit-extensions-blizzard"
$env:TMP=$env:TEMP=$env:MODKIT_TEST_SCRATCH='C:/Temp/modkit-extensions-blizzard/charge-profile/repeat'
New-Item -ItemType Directory $env:TEMP -ErrorAction Stop
$env:MULTIVERSE_BROWSER_EXECUTABLE='C:/Program Files/Google/Chrome/Application/chrome.exe'
$r='starcraft2/modules/runtime'
& ./node_modules/.bin/vitest.cmd run --config test/vitest.config.mjs --no-cache "$r/test/galaxy-unit-charges.test.ts" "$r/test/galaxy-authored-profile.test.ts" "$r/test/galaxy-source-profile.test.ts" "$r/test/galaxy-source-nullable-profile.test.ts" "$r/test/galaxy-unit-natives.test.ts" "$r/test/galaxy-train-natives.test.ts"
$env:MODKIT_TEST_TIER='real'
$env:MODKITX_SC2_ROOT='C:/Apps/StarCraft II'
$env:SC2_NATIVE_LEDGER_WRITE='0'
& ./node_modules/.bin/vitest.cmd run --config test/vitest.config.mjs --no-cache "$r/test/native-ledger-corpus.test.ts"
Pop-Location
```

## Перезарядка после посадки

14.12.2026. Владелец crossover-library. [Цепочки и SHA-256](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-rate/verified.json>) · [15 повторов WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-rate/flight.log>) · [без профиля](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-rate/previous.log>). Владелец modkit-extensions-blizzard. [75 проверок](<C:/Projects/ModKit/.temp/Owners/modkit-extensions-blizzard/retained/charge-rate/chrome.log>) · [TypeScript](<C:/Projects/ModKit/.temp/Owners/modkit-extensions-blizzard/retained/charge-rate/typescript.json>) — 10 прежних диагностик, новых в проверенных файлах нет.

Повторить блок «Заряды в общем профиле Galaxy» выше до конца шести тестовых файлов Vitest, заменив charge-profile на charge-rate в путях TMP и TEMP. Заново выгрузить --battle-facts для получения chargeEffects. В этом прогоне файл назывался resolved.json. Использован тот же kernel.

Из BehaviorArray выбран периодический источник с периодом один цикл, применением поведения к себе и снятием при утрате RTSAirplaneDocked. Сценарий проверяет условия отсутствия поведения и неполного запаса, включая Or для Orca. После 16 циклов подхода стенд сообщает о посадке и через цикл вызывает периодический эффект. UVB применяет множитель ко всем группам экземпляра. Скорость ноль для отключённого магазина остаётся входом. Снятие поведения после возврата приказа проверено по следующему заряду. Суммирование эффектов approximate, пересекающиеся правила отклоняются. Полёт, автоматическое планирование эффектов, переключение режима и посадку этот тест не доказывает.

Firehawk. В одинаковый момент потратить одну ракету ПВО, остановить пополнение бомб, задать посадку. При двух бомбах одна ракета восстанавливается за 160 циклов, при нуле за 33. В [данных](</C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/GDI/Aircraft/GDIFirehawk.xml:414>) именно поведение бомб даёт Charge ×5. Достижимость обоих состояний при реальном переключении режима ещё не доказана. Если зависимость подтвердится и оба режима должны ускоряться, рассмотреть единое поведение с условием по активному магазину. Второй множитель может дать двойное ускорение. Данные мода не менялись.

## Повторный запрос обслуживания

14.12.2026. Владелец crossover-library. [Сборка и SHA256](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-retry/manifest.json>) · [Профили](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-retry/candidate/ViseMeleeProfiles.xml>) · [WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-retry/retry-final.log>) · [Без профиля](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-retry/retry-no-profile.log>) · [108 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-retry/retry-checks.log>) · [Исходники](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-retry/retry-source.log>) · [Сборка](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-retry/retry-build.log>).

Необязательное поле BusyReturn в UniversalAI указывает мгновенную команду без цели с индексом 0 рядом с BusyCharge. Для четырёх режимов GDI и одного у Nod это RTSAirplaneRetreat. Имя отсутствует в общем EnginePortSC2 и штатной конфигурации собранного ViseAI. При обращении ArmyAttackTo даже без смены цели ViseAI проверяет пустой активный магазин. Выбрана пауза три секунды для автоматики, затем до двух попыток с интервалом не меньше трёх секунд. При вызовах раз в секунду и отсутствии ответа в 9 с возвращается последний приказ. Пополнение в полёте снимает ожидание.

Galaxy исполняется в WASM с часами сценария, счётчиками UVB и явной подстановкой схемы и профилей при экспорте. Исход Give, наличие команды, занятие площадки и Idle задаёт стенд. После двух секунд без места и повторной команды в 3 с проверяются посадка, заполнение и возобновление атаки с повтором снимка. В ветке отказа у четырёх магазинов проверены две попытки, у Sonic к 6 с уже есть заряд. Дополнительно проверены отсутствующая команда, активный возврат, пустой неактивный магазин и смена юнита при том же индексе.

Пакеты candidate/mods и отдельный XML не установлены. Для подключения к Tiberium потребуется отдельно согласовать DocumentInfo, DocumentHeader, Base.SC2Data/GameData.xml и Base.SC2Data/GameData/ViseMeleeProfiles.xml. Сборка оператора не менялась. SC2 не запускался.

Повтор из tools/ai с Node 26 и локальными зависимостями раздела «Посадка RTSAircraft и NodAirSupport».

```powershell
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm"
$loader='file:///C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/types.mjs'
$env:TMP=$env:TEMP='C:/Temp/crossover-library/airpad-retry/repeat'
New-Item -ItemType Directory $env:TEMP -ErrorAction Stop
node game/race-config.mjs
node game/refresh-match-queue.mjs C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/source-queue/current.json "$env:TEMP/return.json" C:/Temp/crossover-library/contact/runtime
node game/build-tech-targets.mjs "$env:TEMP/return.json" "$env:TEMP/retry.json" "--casc=C:/Apps/StarCraft II" --battle-facts --trace-requirements --race=Nod --race=GDI --race=Scrin --profile-fixture=Nod --profile-fixture=GDI --profile-fixture=Scrin --landing-effect=RTS@LandFinalize
node --import $loader sim/runtime-army-retreat.mts "--flight-facts=$env:TEMP/retry.json"
node --import $loader sim/runtime-army-retreat.mts
node --import $loader --test game/test-air-contact-budget.mjs game/test-area-threats.mjs game/test-glossary-fit.mjs sim/test-catalog-air.mjs sim/test-catalog-carriers.mjs sim/test-catalog-spawn.mjs sim/test-technology.mjs sim/test-matchup-inventory.mjs sim/test-production-checkpoints.mjs sim/test-air-raid-outcome.mjs
node --import $loader sim/check-game-build.ts
$w="$env:TEMP/retry-build"
node mods/make-ai-switch.mjs "$w/mods" --vise --stock-config-only
node mods/make-ai-switch.mjs "$w/mods" --vise-data
node game/race-config.mjs --userdata=Nod,GDI,Scrin > "$w/ViseMeleeProfiles.xml"
node --import $loader sim/check-game-build.ts "--vise=$w/mods/ViseAI.SC2Mod/Base.SC2Data/TriggerLibs/Vise"
```

## Возврат после последнего заряда

14.12.2026. Владелец crossover-library. [До исправления](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-return/return-missing.log>) · [Экспорт](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-return/return-refresh.log>) · [Проверка каталога](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-return/summary.json>) · [Прогон WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-return/return-wasm.log>) · [Отрицательные проверки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-return/return-negative.log>) · [Регрессия](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-return/return-checks.log>).

Для crossover-tiberium согласован один файл [GDIOrca.xml](</C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/GDI/Aircraft/GDIOrca.xml:238>). [Патч](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-return/Orca.patch>). В исходном GDIOrcaSonicMainSet после списания следовал запуск GDIOrcaSonicLM без сигнала возврата. GDIOrcaSonic@EmptyAmmo отключал атаку. Добавлен эффект GDIOrcaSonicRetreatOneShotAB для источника при пустом активном магазине. Стоимость, урон, сроки и вместимость не менялись. Ошибка воспроизведена по цепочке каталога. Зависание в реальном бою не измерялось.

Стенд проверяет активный базовый режим без улучшения вместимости. Прямой набор эффектов, обе части залпа или обе ветки команды по точке и юниту должны приводить к тому же сигналу после списания. Порог извлекается из условия пустого магазина с проверкой ссылки на расходуемую способность. Остаток после каждого списания берётся из UVB. Срабатывание проверено для Vertigo, двух режимов Orca и двух режимов Firehawk. Отдельно внесены ошибочные данные в копии каждого профиля для контроля чувствительности проверки.

Граница доказательства. Стенд задаёт принятые выстрелы подряд, без времени полёта и расчёта попаданий. Граф запуска проверяется в JS. В модели поиска задано два доступных по расстоянию дружественных аэродрома. Заполнен первый. Проверена попытка на последнем цикле сигнала и отсутствие места к его истечению при допущении одной попытки за цикл. Перебраны 120 порядков обработки пяти заявок на четыре места для каждого из трёх типов, включая частично занятые места и освобождение. У каждого запроса перед фиксацией заново читается занятость. Это допущение о порядке обработки. Очерёдность поиска в SC2, частота автокаста, замена старых записей трекера, одновременная запись в один слот, реальное движение и полноценный бой не подтверждены. SC2 не запускался. Новая сборка оператора не выпускалась.

Повтор из tools/ai с переменными MODKIT_ROOT, MULTIVERSE_KERNEL_WASM и loader из следующего раздела.

```powershell
$env:TMP=$env:TEMP='C:/Temp/crossover-library/airpad-return/repeat'
New-Item -ItemType Directory $env:TEMP -ErrorAction Stop
node game/refresh-match-queue.mjs C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/source-queue/current.json "$env:TEMP/return.json" C:/Temp/crossover-library/contact/runtime
node game/build-tech-targets.mjs "$env:TEMP/return.json" "$env:TEMP/return-after.json" "--casc=C:/Apps/StarCraft II" --battle-facts --trace-requirements --race=Nod --race=GDI --race=Scrin --profile-fixture=Nod --profile-fixture=GDI --profile-fixture=Scrin --landing-effect=RTS@LandFinalize
node --import $loader sim/runtime-army-retreat.mts "--flight-facts=$env:TEMP/return-after.json"
```

[Проверка ошибочных профилей](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-return/negative.ps1>) запускается после экспорта с теми же переменными. Для исходного сбоя достаточно [сохранённого фрагмента каталога](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-return/summary.json>), откатывать мод не требуется.

## Взлёт и повторное обслуживание RTSAircraft

14.12.2026. Владелец crossover-library. [Исходный сбой](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-release/missing-gate.log>) · [Патч Air.xml](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-release/Air.patch>) · [Проверка ссылок](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-release/resolved.log>) · [Обновление зависимостей](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-release/checked-refresh.log>) · [WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-release/checked-wasm.log>) · [Без профиля](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-release/after-no-profile.log>) · [Регрессия](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-release/checks.log>) · [Отпечатки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-release/receipt.json>).

В [Air.xml](</C:/Apps/StarCraft II/Mods/crossover-library/mods/RTSAircraft.SC2Mod/Base.SC2Data/GameData/Air.xml:3>) согласована одна правка. В установленной цепочке с CASC отсутствовал CasterIsAlive. Проверка на старой выгрузке останавливается на RemoveValidatorArray поведения RTSAirplaneDocked. Добавлен CValidatorUnitFilters RTSAircraftCasterAlive с WhichUnit Caster и исключением Dead, обновлены 19 ссылок. Проверены оба зависимых графа Tiberium и Generals, без расширения списка тестируемых фракций. [Сверка исходного каталога](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-release/gates.log>). Сохранены ранее подготовленные изменения и исходные окончания строк. Отсутствие ссылки подтверждено в каталоге, конкретная реакция SC2 на исходный дефект неизвестна.

На четырёх площадках каждого подходящего здания проверяется выбор места после удаления DockedSlot и LockedSlot. Для Vertigo, Orca и Firehawk исполняются исходные Galaxy AircraftServiceCleanup и AircraftTakingOff в JS с подставленными объектами. На заполненном аэродроме принудительно теряется один самолёт, пятый занимает освободившееся место. Если обновить трекер на пятого, очистка оставляет бронь. Отрицательный контроль с устаревшим трекером погибшего снимает новую бронь. Фактическое замещение при MaxTrackedUnits=1 и конкурентные команды одного цикла ещё требуют отдельной проверки. Испытание последовательное.

В WASM пять вариантов боекомплекта проходят второй цикл без сброса самолёта. Стенд задаёт расход полного боекомплекта, наличие брони, подход за 16 циклов и принятую смену Idle. Он проверяет, что ViseAI сохраняет очередь при посадке и неполном боекомплекте, после заполнения повторно возобновляет атаку с новой целью и может списать заряд после взлёта. Сравниваются снимки повторного исполнения. Приняты допущения, что таймер автовзлёта возобновляется после снятия Docked через 1 цикл и подъём занимает 12 циклов. Проверены каталог и вызов Galaxy для высоты 3,75 и периода 0,75 с. Полёт, расход от реального попадания, конкуренция в движке и полноценный автономный бой здесь не воспроизводятся. SC2 не запускался. Пакет оператора не обновлялся.

Повтор из tools/ai с Node 26 в новой рабочей папке.

```powershell
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm"
$loader='file:///C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/types.mjs'
$env:TMP=$env:TEMP='C:/Temp/crossover-library/airpad-release/repeat'
New-Item -ItemType Directory $env:TEMP -ErrorAction Stop
node game/refresh-match-queue.mjs C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/source-queue/current.json "$env:TEMP/checked.json" C:/Temp/crossover-library/contact/runtime
node game/build-tech-targets.mjs "$env:TEMP/checked.json" "$env:TEMP/checked-flight.json" "--casc=C:/Apps/StarCraft II" --battle-facts --trace-requirements --race=Nod --race=GDI --race=Scrin --profile-fixture=Nod --profile-fixture=GDI --profile-fixture=Scrin --landing-effect=RTS@LandFinalize
node --import $loader sim/runtime-army-retreat.mts "--flight-facts=$env:TEMP/checked-flight.json"
node --import $loader --test game/test-air-contact-budget.mjs game/test-area-threats.mjs game/test-glossary-fit.mjs sim/test-catalog-air.mjs sim/test-catalog-carriers.mjs sim/test-catalog-spawn.mjs sim/test-technology.mjs sim/test-matchup-inventory.mjs sim/test-production-checkpoints.mjs sim/test-air-raid-outcome.mjs
```

[Проверка 19 ссылок](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-release/verify.ps1>) выполняется из той же папки с теми же переменными после экспорта.

## Посадка RTSAircraft и NodAirSupport

14.12.2026. Владелец стенда crossover-library. [Исходное падение](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-events/baseline.log>) · [Каталоги до и после](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-events/verified.json>) · [WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-events/wasm.log>) · [Контроль без профиля](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-events/no-profile.log>) · [Каталог и технологии](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-events/catalog.log>) · [Воздушные угрозы](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-events/air.log>).

Владелец данных crossover-tiberium. Согласован один файл [NodAirSupport.xml](</C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/Nod/Defenses/NodAirSupport.xml:18>). [Патч](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-events/NodAirSupport.patch>) отражает только восемь добавленных ссылок. В рабочем дереве уже отсутствовал CNCMaintenanceAreaAir. Это изменение сохранено.

**Причина.** В Airports у NodAirSupport записаны четыре места. В CUnit были RTSAirport, RTSAirportIsFull и четыре трекера, но в AbilArray отсутствовали RTSAirportLockAirplaneSlot1…4 и RTSAirportDockAirplaneSlot1…4. Эффекты выдают эти команды от имени аэродрома. Это объясняет риск сбоя при выборе вспомогательной площадки. Воспроизведено отсутствие команд в каталоге. Игровой отказ не измерялся. Для проверки начального состояния использовать сохранённый отчёт baseline.log и списки ссылок в verified.json, откатывать мод не требуется.

**Результат.** После обновления 15 графов зависимостей изменился один. [Журнал](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/airpad-events/refresh.log>). Экспорт Nod, GDI и Scrin совпал с предварительной проверочной копией по всем трём записям фракций. Проверены 20 заходов (пять вариантов боекомплекта по четыре места), восемь прерываний и 15 повторяемых прогонов перезарядки. С каталогом Vertigo потребовалось 185 циклов в доке, Orca и Firehawk по 377. Отдельно прошли 77 тестов каталогов, технологий и профилей и 31 тест воздушных и площадных угроз.

**Граница проверки.** Выгрузка использует установленный CASC, зависимости очереди и профиль из race-config. Выбор свободного места проверяется в JS по графу валидаторов для готового аэродрома с четырьмя трекерами. Проверены 81 сочетание состояний четырёх мест (свободно, занято или зарезервировано) для каждого типа самолёта и освобождение каждого места на заполненном аэродроме. AircraftLocked исполняется в JS через существующее преобразование Galaxy с символьными смещениями и заданным углом 315°. Участок AircraftLanding от первой Wait до финального эффекта исполняется в отдельном экземпляре WASM через штатный диспетчер Runtime. Стенд синхронно продвигает часы ViseAI и передаёт успешный результат в профиль дока. Проверены задержки, два момента потери самолёта или аэродрома и повтор снимка. Тяжёлый класс служит синтетическим контролем. Для среднего класса Wait(1.6) отклонён на 12-м цикле с behavior-result-failed. При 16 циклах/с значение 25,6 не входит в поддерживаемые целые периоды. Все три выбранных типа идут по лёгкой ветке. Подменять округление без измерений в SC2 не следует.

Самостоятельный поиск аэродрома, полёт, выбор дистанции, принятие команд движком, сохранение Idle, одновременная конкуренция самолётов за места и возврат в бой в полноценном матче ещё не подтверждены. В стенде подход занимает заданные 16 циклов. Применение финальной цепочки проверяет ссылки на способности, предполагает принятие приказа аэродромом и не исполняет все побочные эффекты. Сборка оператора не обновлялась.

Повтор из tools/ai с Node 26 в свободном каталоге. Если изменились зависимости, сначала обновить очередь. Для воспроизведения использовать те же локальные источники, что в разделе «Заряды в UVB».

```powershell
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm"
$loader='file:///C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/types.mjs'
$env:TMP=$env:TEMP='C:/Temp/crossover-library/airpad-events/repeat'
New-Item -ItemType Directory $env:TEMP -ErrorAction Stop
node game/refresh-match-queue.mjs C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/source-queue/current.json "$env:TEMP/current.json" C:/Temp/crossover-library/contact/runtime
node game/build-tech-targets.mjs "$env:TEMP/current.json" "$env:TEMP/installed.json" "--casc=C:/Apps/StarCraft II" --battle-facts --trace-requirements --race=Nod --race=GDI --race=Scrin --profile-fixture=Nod --profile-fixture=GDI --profile-fixture=Scrin --landing-effect=RTS@LandFinalize
node --import $loader sim/runtime-army-retreat.mts "--flight-facts=$env:TEMP/installed.json"
node --import $loader sim/runtime-army-retreat.mts
# Отдельное воспроизведение ограничения средней ветки
node --import $loader --input-type=module -e "import {createLandingProbe} from './sim/flight-landing.mts';const p=await createLandingProbe();p.begin(1);for(let i=1;i<=44;i++){try{p.kernel.advance(1n)}catch(e){console.log(i,e.name,e.message);break}if(p.done()){console.log(i,'done');break}}"
node --test game/test-air-contact-budget.mjs game/test-area-threats.mjs
node --import $loader --test game/test-glossary-fit.mjs sim/test-catalog-air.mjs sim/test-catalog-carriers.mjs sim/test-catalog-spawn.mjs sim/test-technology.mjs sim/test-matchup-inventory.mjs sim/test-production-checkpoints.mjs sim/test-air-raid-outcome.mjs
```

## Выбор режима на площадке

14.12.2026. Владелец crossover-library. [Выгрузка требований и SHA-256](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/dock-choice/verified.json>) · [WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/dock-choice/verified.log>) · [контроль без профиля](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/dock-choice/control.log>) · [31 проверка](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/dock-choice/air.log>) · [77 проверок](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/dock-choice/catalog.log>) · [исходники](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/dock-choice/source.log>) · [сборка](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/dock-choice/package.log>).

Первый стенд допускал смену в воздухе, а ранний вариант Forms исключал стоянку. Эти результаты не подтверждают доступность команды. Теперь из CmdButtonArray[Execute] выгружается требование Use. Во всех четырёх случаях нужен CompleteOnlyAtUnit для поведения дока и отсутствие нового режима. Подмена условия или потеря узла блокирует проверку. Девять повреждённых профилей отклонены.

Forms читает из каталога пару взаимных команд, активируемые ими режимы, фильтры целей и длительность подготовки. При полном текущем магазине на площадке учитывает сначала цели поблизости, затем последний свежий снимок FoeNow. Не меняет режим при смешанных контактах, отступлении, движении, занятой очереди или отсутствии подходящих целей. Firehawk выбирает оба направления. Orca сохраняет режим, поскольку оба варианта наземные. Для неё смена отдельно запрошена стендом. В коде ИИ нет привязки к идентификаторам GDI.

Выбор и удержание приказа исполняются в Galaxy под WASM. Чтение каталога Forms проверено через JS с данными ModKit. Состояние площадки, видимые цели и приём приказа задаёт стенд. На 159-м цикле подготовка ещё удерживает приказ. Проверены потеря дока во время подготовки, готовый и пустой магазины после неё, возврат ровно одного приказа и повтор из снимка. Нужна отдельная проверка сохранения Idle во время команды с флагом Transient. В RTSAircraft поведение Docked зависит от TheTargetIsIdle. Полный путь автопосадки, действие отрицательного ChargeTimeUse и полёт в SC2 не подтверждены.

Для повтора из tools/ai выполнить блок «Заряды в UVB» от задания MODKIT_ROOT до make-ai-switch включительно, заменив flight-charges в TMP и TEMP на dock-choice. Нужна новая выгрузка --battle-facts. Затем выполнить

```powershell
node --import $loader sim/runtime-army-retreat.mts
node --import $loader sim/check-game-build.ts "--vise=$env:TEMP/mods/ViseAI.SC2Mod/Base.SC2Data/TriggerLibs/Vise"
node --import $loader --test game/test-glossary-fit.mjs sim/test-catalog-air.mjs sim/test-catalog-carriers.mjs sim/test-catalog-spawn.mjs sim/test-technology.mjs sim/test-matchup-inventory.mjs sim/test-production-checkpoints.mjs sim/test-air-raid-outcome.mjs
```

## Смена режима авиации

14.12.2026. Владелец crossover-library. [Цепочки и SHA-256](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-mode/modes.json>) · [WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-mode/verified.log>) · [без профиля](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-mode/no-profile.log>).

Для повтора выполнить команды из раздела «Заряды в общем профиле Galaxy» до Push-Location, заменив charge-profile на flight-mode в TEMP. Выгрузить flight.json заново. Старые срезы без switches не подходят. Движок игры не требуется.

Стенд читает начальное поведение юнита и четыре цепочки Abil → ApplyBehavior → Duration → ExpireEffect → Set → InitialEffect → CreatePersistent → ModifyUnit. Проекция в Galaxy принимает уже допущенную команду. На цикле 159 активен прежний режим, на 160 меняется режим и начинается расход старого магазина. Повтор из снимка до перехода дал тот же итог в 8 случаях. При посадке проверен возврат группового приказа по активному магазину. Шесть намеренно повреждённых входов отклонены. Первый вариант теста затирал BusyRule вызовом sim_Behavior. Теперь sim_Dock меняет только владельца и состояние площадки.

Проверены базовые лимиты без Hardpoints. Подтверждено наличие DisableWeapons, стрельба во время переключения не моделировалась. Планировщик эффектов, доступность команды и посадка заданы сценарием. Для ChargeTimeUse проверены гипотезы остановки и продолжения регенерации. Обе оставляют старый запас пустым сразу после списания. У Firehawk после ПВО → бомбы → ПВО и 1920 циклов полёта при одной потраченной ракете получено 33 цикла на площадке при остановке восстановления бомб и 160 при продолжении. Для различения гипотез нужен замер остатка бомб до посадки. Достижимость в SC2 и ошибка баланса не подтверждены.
