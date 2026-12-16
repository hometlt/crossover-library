# Проверка подсказок из каталогов в Galaxy, 13.12.2026

[Выгрузка ModKit](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/joint-air/facts.json>) · [Проверенные поля по юнитам](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/joint-air/glossary.json>) · [Инвентаризация](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/joint-air/inventory.json>) · [Общий прогон](JOINT_AIR.md).

Владелец crossover-library. В sim/runtime-army-mix.mts порт каталога раньше возвращал длину 2 и дублировал первую ссылку. В проверке теперь передаются отдельные значения по индексу и фактические длины обоих списков. До 8 элементов на список, у текущего состава максимум 4. Превышение границы останавливает проверку. Для Galaxy ID представлены целыми числами с сохранением точного равенства. Выполняется libCCAI_port_TypeMatchup из EnginePortSC2.galaxy через WASM. Все вызовы сверяются со знаком ссылки в выгрузке ModKit. Отдельный тест выбора производства при равной цене проверяет нейтральный случай, конфликт, оба порядка кандидатов, потерю контакта и недоступную плоскость атаки.

Контроль Prot/Adept проверяет порядок Zergling, Stalker, Marine и Roach, Zealot, Marauder, а также AIEvaluateAlias=Adept. Alias сохраняется отдельно. NodMilitantRocket, GDIMissileTrooper и ScrinDisintegrator имеют одновременно alias Marine и слабость против Marine. Перенос подсказок с alias на другие ID дал бы ложные совпадения.

## Охват

Проверено 13 247 обращений, включая 11 937 у кастомных типов. Для каждого мобильного атакующего проверены 36 штатных ID и все дополнительные ID его собственных списков. В итоговом JSON stockStrong и stockWeak содержат совпадения со штатной выборкой. Исходные списки strong и weak включают все ссылки. Среди 325 кастомных типов оба списка заполнены у 116, один у 8, ни одного у 201. Обе стороны со штатным ориентиром есть у 86. У 324 есть непустой AIEvaluateAlias. Для ScourgeSCBW он не получен. Самоссылок, дублей и пересечений в списках атакующих нет.

| Фракция | Атакующих | Оба списка | Оба включают штатную цель |
|---|---:|---:|---:|
| UED | 16 | 15 | 13 |
| UPLL | 18 | 4 | 4 |
| TerU | 16 | 13 | 11 |
| PrTD | 16 | 12 | 11 |
| ZHBR | 16 | 6 | 6 |
| Dragon | 13 | 11 | 10 |
| Keir | 15 | 0 | 0 |
| Gen | 15 | 13 | 13 |
| Xayi | 14 | 0 | 0 |
| Luxoria | 18 | 7 | 7 |
| Synd | 16 | 12 | 11 |
| Nod | 27 | 0 | 0 |
| GDI | 23 | 0 | 0 |
| Scrin | 14 | 0 | 0 |
| Human | 16 | 0 | 0 |
| NightElf | 14 | 0 | 0 |
| Orc | 18 | 0 | 0 |
| Undead | 14 | 0 | 0 |
| BWTe | 11 | 10 | 0 |
| BWPr | 9 | 8 | 0 |
| BWZe | 6 | 5 | 0 |

У Brood War, например, ScourgeSCBW ссылается на BattlecruiserSCBW, GuardianSCBW и CarrierSCBW. Против штатного Battlecruiser оценка остаётся нейтральной. Для новых ссылок требуется отдельный экономический размен. [Ограничения боевого стенда](CONTACT_DISTANCE.md) и [видимости](VISIBILITY.md) сохраняются. Этот этап проверял чтение и применение подсказок, без изменения XML и без проверки баланса в SC2.

## Повтор

Из tools/ai с окружением общего прогона и свободными путями результатов.

```powershell
& $tsx sim/matchup-inventory.mjs "$out/facts.json" "$w/inventory-repeat.json"
& $tsx sim/runtime-army-mix.mts "$out/facts.json" "$w/glossary-repeat.json" --glossary
```

## Повтор после правок tib-data

14.12.2026 ModKit экспортировал три подтверждённые записи `GlossaryStrongArray=SiegeTank` из исходных XML NodAwakened, GDIZoneTrooper и ScrinDisintegrator. WASM прочитал их из обновлённой выгрузки. У Disintegrator сохранились `GlossaryWeakArray=Marine` и `AIEvaluateAlias=Marine`. У всех 325 мобильных атакующих теперь 117 типов с обеими сторонами, 9 с одной и 199 с пустыми списками. Полный повтор включает 13 247 обращений к каталогу, в том числе 11 937 у кастомных типов. Выгрузка относится к тестовому набору с исправлениями требований в отдельных копиях Synd и Hyperwar. [Проверенные массивы](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/glossary-updated.json>) · [Факты ModKit](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/updated/facts.json>).

```powershell
& $tsx sim/runtime-army-mix.mts "$base/review-graphs/updated/facts.json" "$w/glossary-updated.json" --glossary
```

| Группа первой очереди | Мобильные атакующие | Оба списка | Один список | Пусто |
|---|---:|---:|---:|---:|
| All Races PvP 2 | 181 | 109 | 5 | 67 |
| Hyperwar | 62 | 0 | 0 | 62 |
| Luxoria | 18 | 7 | 0 | 11 |
| Nod, GDI и Scrin | 64 | 1 | 4 | 59 |
| Всего | 325 | 117 | 9 | 199 |

Строки показывают заполнение каталога, независимо от того, подтверждены ли все авторские ссылки боевыми прогонами. Одна ссылка `AIEvaluateAlias` хранится отдельно. Для подбора контрюнита ViseAI сначала проверяет доступность выпуска и плоскость атаки, затем применяет подсказку из списка по точному ID наблюдаемого противника. [Подбор производства](COUNTER_FIT.md).

## Как заполнять поля юнита

Новые подтверждённые ссылки добавляем в `GlossaryStrongArray` и `GlossaryWeakArray` исходного `CUnit` в моде-владельце. Для штатных контрольных целей используем их точные каталожные ID. Существующий `AIEvaluateAlias` сохраняем отдельно. Для классификации своих и замеченных вражеских юнитов основой служат плоскости атаки, параметры оружия, атрибуты и способности. Подтверждённые размены уточняют эту классификацию и подсказывают выбор из доступного выпуска.

Перед записью ссылки проверяем в Runtime эффекты оружия и способностей, влияющие на пару. Сравниваем потери в стоимости целых партий при нескольких ценах газа, начальных дистанциях и способах сближения. Если результат меняет знак, сохраняем условия в отчёте. Если стенд пропускает значимую механику, сохраняем заявку на расширение покрытия. После правки повторяем экспорт каталога и чтение исходного поля под WASM. Отдельный вывод о балансе требует сравнения нескольких матчапов и воспроизведения условий, в которых исчезает ожидаемая сильная или слабая сторона роли.

## Контроль против Roach

14.12.2026 три бойца Тибериума сопоставлены с одним штатным противником на четырёх начальных дистанциях. Для каждой пары использованы два способа сближения, три зерна и зеркальные стороны. Цена газа в минералах подбиралась с учётом целых партий выпуска, в том числе по два бойца у Nod и Scrin. Размен измеряет стоимость уничтоженного минус стоимость потерянного относительно начального бюджета стороны.

| Боец против Roach | Выгодные размены | Разница потерь от бюджета |
|---|---:|---:|
| NodAwakened | 44 из 96 | от −66,7% до +40% |
| GDIZoneTrooper | 96 из 96 | от +60% до +100% |
| ScrinDisintegrator | 144 из 144 | от +40% до +75% |

Все 336 боёв завершились и совпали при повторе из снимка Runtime.

В боевой программе Roach есть AcidSaliva, а в отчёте извлечения `RoachLMTargetFilters` отмечен как отсутствующий в снимке. У Zone Trooper прыжок присутствует в данных как `CBehaviorJump` и пока не моделируется в этом срезе. Стенд останавливает сравнение со Stalker на проверке щитов. Для публикации XML по этим парам нужны соответствующие проверки Runtime. Характеристики юнитов и алиасы в этой серии не менялись.

Для проверки Stalker нужны начальный и максимальный запас щитов из каталога, отдельная броня щита, переход урона на здоровье при пробитии и восстановление щитов. Перенос этих полей относится к существующему экспорту юнитов и общей боевой программе Runtime. У теста корпуса Liberty уже есть отдельная проверка `RoachLMTargetFilters` со статусом `absent-in-snapshot`. Для приёмки пары нужно установить, действует ли этот фильтр в эффективной цепочке Amphion. [Экспорт юнитов](C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/modules/data/services/uvd/unit-slice.ts:316) · [Боевая программа](C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/modules/runtime/services/combat-program.ts:446) · [Проверка валидаторов Liberty](C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/modules/data/test/sc2-uvd-combat-slice-corpus.test.ts:309).

Щиты имеют 78 из 325 кастомных мобильных атакующих и 13 из 36 штатных контрольных типов. Отдельная броня щита отлична от нуля у двух кастомных типов из этой выборки. Для Stalker та же выгрузка отмечает отдельный пробел в оружии `ParticleDisruptors`, которому требуется `StalkerTargetFilters`. Пара с ним требует проверки щитов и допуска оружия. [Факты каталога](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/updated/facts.json) · [Инвентаризация признаков](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup/inventory-fixed.json).

[336 боёв и SHA-256 исходных отчётов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/glossary-stock-controls/roach.json>) · [Исходные боевые срезы](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/glossary-stock-controls/pairs>).

Повтор из tools/ai с окружением из [AIR_GAS](AIR_GAS.md).

```powershell
$ret='C:/Projects/ModKit/.temp/Owners/crossover-library/retained'
$m="$ret/matchup"
$pairs="$ret/glossary-stock-controls/pairs"
$w='C:/Temp/crossover-library/glossary-stock-controls/repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TMP=$env:TEMP=$w
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm"
$cases='NodAwakened 4 3 1','NodAwakened 10 8 2','GDIZoneTrooper 2 3 1','GDIZoneTrooper 5 8 2','ScrinDisintegrator 10 3 1','ScrinDisintegrator 4 1 1.8','ScrinDisintegrator 12 3 1.8'
foreach($case in $cases){
    $id,$a,$b,$gas=$case.Split(' ')
    foreach($mode in 'advance','pursue'){
        & $tsx sim/matchup-exchange.mjs "$m/resolved.json" "$pairs/$id-Roach.json" "$w/$mode-$id-$a-$gas.json" $a $b $gas "--$mode"
        if($LASTEXITCODE){throw "$case $mode"}
    }
}
node sim/matchup-coverage.mjs --compare-contact "$m/resolved.json" $pairs "$w/roach.json" (Get-ChildItem "$w/advance-*.json","$w/pursue-*.json").FullName
```

## Контроль против Marauder

В установленном tib-data ModKit повторно прочитал пять пополненных CUnit. У NodAwakened, GDIZoneTrooper и ScrinDisintegrator есть `GlossaryStrongArray=SiegeTank`. У NodMilitantRocket, GDIMissileTrooper и ScrinDisintegrator есть `GlossaryWeakArray=Marine`. Шесть ссылок присутствуют в исходных XML. Каталожный контроль Adept прочитал оба списка в указанном порядке и `AIEvaluateAlias=Adept`. Девять целевых тестов прошли. [Повторное чтение tib-data](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/glossary-marauder/tib-glossary.json>) · [Тесты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/glossary-marauder/tests.log>).

NodAwakened, GDIZoneTrooper и ScrinDisintegrator сопоставлены со штатным Marauder. Все 16 сочетаний бюджета и режима движения отказали до боя. В эффективном каталоге Liberty у `PunisherGrenadesLM` заданы `Movers[0].Link=PunisherGrenadesWeapon`, `AmmoUnit=PunisherGrenadesLMWeapon` и `ImpactEffect=PunisherGrenadesSet`. Data оставляет эффект неопубликованным с причиной `unsupported-value` по полю `Movers`. Общая боевая программа получает отказ до запуска WASM. Открыта проверка разрешения mover в Data/Runtime и фактического действия PunisherGrenadesSet, включая условный Concussive Shells. Для Marauder в этой серии ноль боёв и ноль новых строк в XML. [Результат и источник CASC](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/glossary-marauder/marauder.json>) · [Место отказа](C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/modules/data/services/uvd/combat-slice.ts:1046).

Минимальное воспроизведение из tools/ai с окружением из [AIR_GAS](AIR_GAS.md). Выбрать свободную папку. Отчёт экспорта может вернуть код 1 по другим юнитам, нужный JSON пары создаётся до квалификации полного состава.

```powershell
$m='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup'
$t='C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod'
$w='C:/Temp/crossover-library/glossary-marauder/repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TEMP=$env:TMP=$w
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm"
& $tsx sim/matchup-runtime.mts "$m/inventory-fixed.json" $t "$w/pairs" "$w/runtime.json" Nod Terr --ground --pair=NodAwakened,Marauder
& $tsx sim/matchup-exchange.mjs "$m/resolved.json" "$w/pairs/NodAwakened-Marauder.json" "$w/advance.json" 10 6 1 --advance
```

## Траектория Marauder и размены GDI

Владелец общего экспорта — SC2 Data. Одиночный `CEffectLaunchMissile.Movers[0].Link` теперь публикуется как `mover` с provenance исходного каталога. При пустом списке действует существующий переход через `AmmoUnit.Mover`. Несколько mover остаются отказом. Для Marauder обе ссылки в установленном Liberty указывают на `PunisherGrenadesWeapon`: Guidance, ускорение 3200, максимальная скорость 20. Повтор показал следующий отказ в ветке `PunisherGrenadesSet → PunisherGrenadesSlow → PunisherGrenadesResearched`. Эффективный валидатор `CValidatorPlayerRequirement` содержит `Find=1` и `Value=UsePunisherGrenades`. Узел `CRequirementCountUpgrade` считает завершённое исследование `PunisherGrenades` в режиме `CompleteOnly`. Экспорт также фиксирует отсутствующий `PunisherGrenadesLMTargetFilters`. Прошли 12 тестов Data и 11 тестов на установленном каталоге. Для проверки замедления нужен прогон с исследованием и без него по одному графу, с фактической проверкой момента попадания. [Код экспорта](C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/modules/data/services/uvd/combat-slice.ts) · [Срез пары](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/punisher-mover/NodAwakened-Marauder.json>) · [Поля валидаторов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/punisher-mover/requirement.json>) · [Дерево требования](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/punisher-mover/requirement-tree.json>) · [Журнал тестов CASC](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/punisher-mover/corpus-verified.log>).

Против Marine проверены GDI Combat Engineer и GDI Commando. Каждый из 288 боёв под WASM повторён из снимка. Сценарии охватывают дистанции 2, 4, 5 и 12, три зерна, зеркальные старты, движение к центру и преследование. В каждой паре равная суммарная стоимость при заданной цене газа.

- Combat Engineer уступил во всех 144 боях. В девяти боях инженер погиб до своего первого попадания, поэтому строгая проверка двустороннего контакта оставляет подсказку открытой. Проверка относится к прямому бою. В каталоге инженер умеет захватывать здания, восстанавливать остовы и чинить.
- Commando выиграл все 96 боёв при цене газа в один минерал и проиграл все 48 при цене газа в два минерала. Прыжок Commando отсутствует в исполнении этого среза. Подсказка для боя с Marine остаётся открытой.

[Сводка разменов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/punisher-mover/control.json>) · [Данные Combat Engineer](<C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/GDI/Infantry/GDIEngineer.xml:29>).

Для повторения использовать окружение из предыдущего раздела. Дополнительно экспортировать пары `GDICombatEngineer,Marine` и `GDICommando,Marine` с `GDI Terr --ground`. В `matchup-exchange.mjs` подставить соответственно тройки численностей и цены газа `2 4 1`, `4 10 2`, `6 12 1` и `1 5 1`, `1 8 2`, `2 10 1`. Для каждой тройки исполнить `--advance` и `--pursue`. Собрать 12 отчётов через `sim/matchup-coverage.mjs --compare-contact`. SC2 в ходе проверки не запускался.

## Сверка боевой квитанции Runtime

Владелец стенда crossover-library. `sim/matchup-coverage.mjs --compare-contact` теперь требует идентичные квитанции на тех же начальных условиях в режимах сближения и преследования. Отсутствующая квитанция, отсутствующий перечень поведения или `behaviorsNotExecuted` блокируют рекомендацию для глоссария. Поле `directTrade` сохраняет оценку исполненного боя. Девять целевых тестов прошли, включая выгодный размен с пропущенным прыжком и расхождение квитанций между режимами. [Проверка](C:/Apps/StarCraft II/Mods/crossover-library/tools/ai/sim/matchup-coverage.mjs:130) · [Журнал](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/exchange-receipt/tests.log>).

Повторная обработка 1200 боёв использовала сохранённые снимки и отчёты. Против мобильного SiegeTank Nod Awakened и Scrin Disintegrator сохранили рекомендацию. У GDI Zone Trooper положительный размен остался в сводке, а полный допуск требует доказательства прыжка, Scanner Packs и Tiberium Protection. У GDI Commando против Marine отчёт теперь явно показывает пропуск прыжка. У Scrin Disintegrator против Roach положительный размен ещё требует проверки `RoachLMTargetFilters`. [SiegeTank](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/exchange-receipt/tanks.json>) · [Marine](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/exchange-receipt/gdi.json>) · [Roach](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/exchange-receipt/roach.json>).

Для повтора применить `node sim/matchup-coverage.mjs --compare-contact <каталог> <папка-срезов> <новый-отчёт> <отчёты-боёв>` к входам из одноимённых рецептов выше и из [проверки SiegeTank](TANK_GLOSSARY.md). Состав входов и SHA-256 указаны в `sources`. Для исходных срезов проверить `sliceSha256` соответствующей пары.

Для Marauder подтверждён путь через существующий UV State. Завершённое исследование пишет `galaxy-research-natives`, текущий статус читает `mv.player.techUnlocked`. Galaxy уже вычисляет счётчик `CompleteOnly` через `TechTreeUpgradeCount`. В боевом срезе остаются допуск `CValidatorPlayerRequirement`, применение `CEffectApplyBehavior` и изменение скорости цели на время баффа. [Запись исследования](C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/modules/runtime/services/galaxy-research-natives.ts:183) · [Оценка требования](<C:/Apps/StarCraft II/Mods/crossover-library/tools/ai/RequirementsRuntime.galaxy:207>).
