# Общая очередь рабочего и бойца, 13.12.2026

[Общий прогон](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-proof/coverage.json>) охватывает 21 фракцию и 42 мира. У всех совпали приказы, события и срезы с предыдущей серией. Производство, исследование и реакция по фильтрам прошли у 18, с проверкой прямого ПВО у 17. Открыты Synd, NightElf, Orc и Undead. [Сверка источников](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-proof/sources.json>) учитывает отдельный модуль вызова строителя у UED. У всех общие каталог, программа запуска, WASM и зависимости. Обе сводки и проверка морфов возвращают код 1 из-за открытых случаев.

Владелец crossover-library. [Серия до изменения](PRODUCTION_EXPANSION.md). Время в секундах сценария. Обычные и условные прогоны выполняют Galaxy через WASM, без боя. Сигнал угрозы меняется после 240 с. Окончание на 600 с.

[Проверка четырёх условных пар](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-proof/conditional.json>) после временного снятия отсутствующих требований дала Human 55/57 бойцов, NightElf 16/17, Orc 17/20, Undead 7/7. У первых трёх сработали производство, исследование и реакция по прямому ПВО. Эти результаты не повышают основной зачёт. Файлы для согласования с владельцем перечислены [отдельно](FACTION_BALANCE_FINDINGS.md).

[Манифест Runtime](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-proof/release/manifest.json>) с packageSet efe858f8 собран из 66 сохранённых исходников. Воспроизведены 59 файлов пакета и [пять завершений партий](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-proof/release/completion.json>) с совпадением SHA-256. [Проверка сборки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-proof/release/galaxy-check.log>) без замечаний, [177 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-proof/tests.log>) прошли. В runtime-army-mix добавлены проверки одиночной очереди с рабочими за две единицы снабжения, включая нехватку минералов, отсутствие места, пустую очередь и достижение паритета снабжения. Ограничение S173 в Host остаётся открытым. SC2 не запускался.

## Как распределяется очередь

Раньше ArmyDispatch сравнивал снабжение войск с числом добытчиков. Для Ghoul это вдвое занижало долю рабочих, каждый занимает 2. Кроме того, приоритет одного общего производителя передавался армии при двух заказах рабочих и большом запасе минералов. У единственной Crypt из-за этого производство добытчиков могло занимать несколько ходов подряд.

Теперь обе доли измеряются в снабжении. Если один рабочий уже в очереди, занимает больше единицы снабжения и на армию приходится меньше снабжения, чем на рабочих, ИИ может отдать следующий ход бойцу. Проверяются команда у конкретного производителя, активный состав, цена партии, газ и свободное снабжение. Резервируется один ход существующим механизмом EcoArmyLane. Когда рабочего в очереди нет, новый резерв по этому правилу невозможен. Для обычного рабочего прежний порог сохранён. Имена фракций в правиле отсутствуют.

В production-checkpoints учитываются выборки головы очереди раз в секунду, по ID продукта и производителя. Сумма по всем продуктам плюс пустые секунды должна равняться числу активных секунд всех производителей. Партия из нескольких единиц занимает одну очередь. В момент готовности очередь уже может быть пуста. Поэтому эти выборки отличаются от номинальной длительности команды. Наличие рабочего в очереди не засчитывается за выпуск бойца.

## Условная проверка Undead

На [исходной версии с трассировкой](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-proof/base.json>) и [новой версии](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-proof/cond-Undead.json>) временно считались доступными только пять отсутствующих требований usep, uzig, ugol, unpl и ugho. Остальные условия и цены прежние. Каталог и мод не изменены. Выход за 600 с означает расчётное время окончания.

| Показатель | Наземная угроза, до → после | Воздушная угроза, до → после |
|---|---|---|
| Армия с героями | 4 → 7 | 4 → 7 |
| Crypt Fiend | 2 → 5 | 1 → 4 |
| Исследование Rura, начало | 487 → 420 | 495 → 470 |
| Исследование Rura, окончание | 647 → 580 | 655 → 630 |
| Добытчики по последней выборке на 595 с | 25 → 19 | 21 → 17 |
| Банк минералов / газа на 600 с | 105/539 → 265/485 | 480/509 → 580/329 |

У первой Crypt в новой версии 241/231 с очереди Ghoul вместо 333/339, 155/138 с очереди Crypt Fiend вместо 62/31 и 31/58 пустых секунд вместо 32/57. В наземном сценарии второе здание занято Ghoul ещё 63 секунды. В обеих ветках число бойцов растёт на каждой минуте после шестой. Только один герой Ulic может стрелять по авиации в каждой ветке. Реакция по числу новых бойцов ПВО отсутствует.

Эксперимент с ранним исследованием при достаточной стоимости армии и запасе газа дал окончание на 540/525 с, но в наземной ветке после 540 с не вышло ни одного бойца. Порог четырёх бойцов сохранён. Выигрыш в размере армии сопровождается меньшим числом рабочих. Эффект после 600 с и в настоящем бою открыт.

## Отдельная проверка переходов к ПВО

[Морфы 21 фракции](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/structure-morph-chain/phase-morphs.json>) дали 55 зачётов из 91, 10 условных, 26 открытых. У Undead после ugrv переход unpl → unp1 за 150 минералов и 100 газа занимает 90 с. Для ugar на usep нужны ugrv и unp1. В Production600 каталожный порт выполняет квалифицированные морфы баз с оплатой, занятостью и сохранением идентификатора. [Проверка порта с личинками Zerg и BWZe](#морф-базы-с-продолжением-порождения-личинок).

У Synd доступны отдельные проверки Hangar → SuperHangar, Assembly → SuperAssembly и Garrison → SuperGarrison. Все три зависят от BREitherOr. Без пространственной проверки нельзя подтвердить доступность UmpireCraft или RancorSynoid. Открытая ссылка у Griffon описана в [списке замечаний](FACTION_BALANCE_FINDINGS.md). Изменения у владельцев не вносились.

## Морф базы с продолжением порождения личинок

14.12.2026 Production600 допускает морф базы при совпадении эффективных параметров порождения юнита у исходной и целевой форм. Во время морфа очередь базы занята, а её собственный таймер порождения продолжает тикать. При смене формы сохраняются ID базы, её дочерние юниты и остаток таймера. Проверка возвращает отказ при различии периода, условия порождения или остальных полей правила.

В `StructureMorphSpawnReplay` проверены оба перехода Zerg и BWZe. Hatchery → Lair стоит 150 минералов и 100 газа и занимает 80 с, Lair → Hive стоит 200 и 150 и занимает 100 с. Без готового условия заказ отклонён без оплаты, повторный заказ не принят. По 422 посекундным срезам число личинок и значение таймера совпали с базой без морфа. Срок, форма и списание проверены на порте Production600 под WASM. Контроль задаёт готовые здания-условия. Длительность и сохранение спавна в самой SC2 этой проверкой не измерялись.

Первый автономный BWZe остановился при сборе отчёта: принявшая исследование Hatchery уже стала Lair к моменту финального среза. Отчёт теперь определяет форму производителя на секунду заказа по журналу морфов. Прогоны и логи повторов находятся в `C:/Temp/crossover-library/structure-morph-chain`.

Из 26 открытых маршрутов первой очереди у 15 нет установленной прямой команды, у четырёх в каталожной выгрузке нет подтверждённой длительности, у семи остаётся непроверенное условие. У трёх команд специализации NodTurretsHub исходный XML задаёт форму и кнопку без явного времени. Их срок требует отдельного измерения. У 10 условных маршрутов остаются нативные валидаторы Synd и BWTe. [Полный список маршрутов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/structure-morph-chain/phase-morphs.json>) · [Исходные команды NodTurretsHub](<C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/Nod/Defenses/NodTurretsHub.xml:2>).

[Zerg](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/structure-morph-chain/Zerg-paid-replay.json>) · [BWZe](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/structure-morph-chain/BWZe-paid-replay.json>) · [18 проверок отчёта о производстве](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/structure-morph-chain/morph-regressions-direct.log>).

Из tools/ai с настроенным `$tsx` и окружением из [AIR_GAS](AIR_GAS.md). Для фактических отчётов использовано ядро `multiverse/runtime/provider/dist/kernel.wasm` с SHA-256 из отчётов.

```powershell
$d='C:/Temp/crossover-library/structure-morph-chain/repeat'
$facts='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/complete-research-facts.json'
New-Item -ItemType Directory $d -ErrorAction Stop
$env:TMP=$env:TEMP=$d
foreach($race in 'Zerg','BWZe'){
    & $tsx sim/runtime-map.ts --morph-replay $facts "$d/$race.json" $race
    if($LASTEXITCODE){throw "Morph replay failed for $race"}
}
```

## Воспроизведение

Из tools/ai с чистыми именами результатов. Проверка условий активирует только перечисленные ссылки в копии данных. Условные прогоны имеют внешний статус unresolved независимо от результата гипотезы.

```powershell
$p='C:/Temp/crossover-library/air-proof'
New-Item -ItemType Directory -Force -Path $p
$env:TMP=$env:TEMP=$p
$env:VISE_TRACE_PRODUCTION='1'
$env:MULTIVERSE_KERNEL_WASM='C:/Projects/ModKit/multiverse/runtime/provider/dist/kernel.wasm'
$tsx='C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD'
$catalog='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/human-idle/all.json'
$phase='UED','UPLL','TerU','PrTD','ZHBR','Dragon','Keir','Gen','Xayi','Synd','BWTe','BWPr','BWZe','Luxoria','Human','NightElf','Orc','Undead','Nod','GDI','Scrin'
$scope=@($phase | ForEach-Object {'--race='+$_})
& $tsx sim/runtime-tech-morph.mts $catalog "$p/morphs.json" @scope
foreach($r in $phase) {
  & $tsx sim/runtime-map.ts --production-campaign $catalog "$p/run-$r.json" "--race=$r"
}
$files=@($phase | ForEach-Object {"$p/run-$_.json"})
node sim/production-checkpoints.mjs "$p/coverage.json" "--catalog=$catalog" --target=GDIOrca @files
$reqs=@{Human=@('hfoo');NightElf=@('eaom','earc');Orc=@('obar','ogru');Undead=@('usep','uzig','ugol','unpl','ugho')}
foreach($r in $reqs.Keys) {
  $req=$reqs[$r]
  & $tsx sim/runtime-map.ts --probe-production-requirements $catalog "$p/cond-$r.json" $r @req
}
$probes=@($reqs.Keys | ForEach-Object {"$p/cond-$_.json"})
node sim/production-checkpoints.mjs "$p/conditional.json" "--catalog=$catalog" --target=GDIOrca --conditional --uniform @probes
```

Для контроля base.json использовать снимок expansion-gas/release/source с файлами sim/ProductionAccess.galaxy и sim/runtime-map.ts среза air-proof/release/source. При запуске из снимков задать MODKIT_ROOT=C:/Projects/ModKit и MODKITX_SC2_ROOT=C:/Apps/StarCraft II.
