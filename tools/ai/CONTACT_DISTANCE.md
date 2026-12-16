# Захват цели в UV Runtime и размены 13.12.2026

Владелец crossover-library. [Сводка девяти пар](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact-distance/combined.json>) · [Исходная пара](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact-distance/ScrinBuzzers-Marine.json>) · [Движение к центру](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact-distance/advance-ScrinBuzzers-Marine-1-1.json>) · [Преследование](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact-distance/pursue-ScrinBuzzers-Marine-1-1.json>) · [199 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact-distance/tests.log>).

## Передача Runtime

В modkit-extensions-blizzard/starcraft2/modules/runtime/services/combat-program.ts функции sc2CombatAcquire и sc2CombatCanAcquire проверяют дальность по центрам. До начала боёв sim/matchup-exchange.mjs создаёт отдельный экземпляр WASM с теми же определениями. На каждой дистанции восстанавливает пустой мир, создаёт двух бойцов и вызывает скомпилированную sc2CombatAcquire для каждого с его реальным armory. Нет изменения боевой программы или дальности. В отчёте acquisition порядок флагов соответствует порядку сторон.

У ScrinBuzzers и Marine радиусы по 0,375. При расстоянии между центрами 0,75 выбирает цель только Marine. Для ScrinBuzzers есть захват на 0,1 и нет уже на 0,115625. Marine захватывает на 5 и не захватывает на 5,015625. При преследовании в 24 одиночных боях центры сближались сильнее суммы радиусов. В паре NodAwakened и Zergling при касании захватывает только NodAwakened. Перед зачётом ближнего боя сверить захват, удержание и столкновения с поведением SC2. Данные радиусов не доказывают, что этим типам запрещено пересекаться в SC2.

--compare-contact требует одинаковые измерения в разных режимах и исключает кандидата без наблюдаемого захвата обеими сторонами вне перекрытия радиусов. Старые экспорты без acquisition пригодны для истории, для нового отбора требуется повтор. Пять контрольных выборок из [предыдущей серии](MATCHUP_CONTACT.md) дали те же 120 записей runs, включая хеши состояний. У GDIMissileTrooper и ScrinDisintegrator изменились метаданные экспорта после добавления GlossaryWeakArray. Сравнены документы UVD и квитанции боевой программы, они совпали.

## Результаты

В 768 боях на четырёх дистанциях с тремя зернами и двумя ориентациями проверены два приказа движения. Каждый бой повторён из снимка. В таблице число выгодных разменов для первой стороны при одинаковых начальных затратах. Учитывается цена погибших. Время производства, активные способности, улучшения, стоимость личинок и остаток здоровья выживших в оценку не входят.

| Пара | Выгодно | Вывод |
|---|---:|---|
| GDIZoneTrooper против Marine | 96/192 | При цене газа 1 выиграны 96/96, при 2 проиграны 96/96 |
| GDISniper против Marine | 99/144 | При цене газа 1 выиграны 96/96, при 2 выиграны 3/48 |
| GDIMissileTrooper против Marine | 0/96 | Совпадает с записанной слабостью, остаётся вопрос валидатора по умолчанию |
| ScrinBuzzers против Marine | 48/96 | Все победы при преследовании, проверка радиусов открыта |
| ScrinDisintegrator против Marine | 0/48 | Совпадает с записанной слабостью |
| NodAwakened против Ghost | 48/48 | Кандидат до проверки видимости и способностей |
| NodAwakened против Zergling | 24/48 | Знак зависит от движения |
| NodAwakened против Roach | 30/48 | Неустойчивый результат |
| NodMilitantRocket против Roach | 24/48 | Знак зависит от движения |

При переоценке газа меняется численность равных по бюджету отрядов. Этот результат ограничивает применимость безусловных ссылок в глоссарии. Характеристики и подсказки в установленных модах не менялись.

## Снабжение

[Эксперимент](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact-distance/upcoming.json>) · [Отклонённая правка для воспроизведения](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact-distance/upcoming.patch>) · [Контроль worth](NOD_CONTACT.md). В копии worth-release/source из [сборки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/worth-release/manifest.json>) прогноз дополнен первой оплачиваемой партией у строящегося дополнительного производителя. Учитывается оставшееся время строительства и известная доступная команда у такого же готового производителя. У Human в обеих ветках задержка рабочих с 13 снизилась до 0 с, но осталось 26 бойцов вместо 27. У UED на земле задержка с 18 снизилась до 10 с, осталось 40 вместо 41. У UPLL на земле задержка выросла с 1 до 4 с, против авиации снизилась с 8 до 0 с ценой одного бойца. В ядро не включено. Для повтора применить патч только к физической копии снимка и запустить Production600 для Human, UED и UPLL по командам [SUPPLY_LIMIT](SUPPLY_LIMIT.md).

## Повтор боёв

Из tools/ai с окружением [YARD_RELEASE](YARD_RELEASE.md). Исходная рабочая папка C:/Temp/crossover-library/contact-distance. Для повтора выбрать свободную. Входы Nod можно воссоздать по [NOD_CONTACT](NOD_CONTACT.md). Код 1 у экспорта общего списка ожидается из-за неподдержанных программ других типов. Проверять все девять пар отдельно.

```powershell
$m='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup'
$g='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ground-exchange'
$t='C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod'
$w="C:/Temp/crossover-library/contact-distance-repeat"
$env:TMP=$env:TEMP=$w
$dest="C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact-distance"

New-Item -ItemType Directory $w -ErrorAction Stop
& $tsx sim/matchup-runtime.mts "$m/inventory-fixed.json" "$t" "$w/pairs" "$w/controls.json" GDI Scrin Terr --ground --pair=GDIZoneTrooper,Marine --pair=GDISniper,Marine --pair=ScrinBuzzers,Marine --pair=ScrinDisintegrator,Marine --pair=GDIMissileTrooper,Marine
$nod='C:/Temp/crossover-library/nod-contact'
Copy-Item "$nod/pairs/NodAwakened-Ghost.json","$nod/pairs/NodAwakened-Zergling.json","$nod/larva/pairs/NodMilitantRocket-Roach.json","$nod/larva/pairs/NodAwakened-Roach.json" "$w/pairs"
$cases='ScrinBuzzers 1 1 1','ScrinBuzzers 2 2 1','ScrinDisintegrator 10 6 1','GDIMissileTrooper 2 2 1','GDIMissileTrooper 8 8 1','GDIZoneTrooper 1 3 1','GDIZoneTrooper 2 6 1','GDIZoneTrooper 1 4 2','GDIZoneTrooper 2 8 2','GDISniper 1 3 1','GDISniper 2 6 1','GDISniper 2 9 2','NodAwakened 2 6 1 Zergling','NodAwakened 4 1 1 Ghost','NodMilitantRocket 10 4 1 Roach','NodAwakened 4 3 1 Roach'
$cases|ForEach-Object -Parallel {
 Set-Location $using:ai;$w=$using:w;$m=$using:m
 $id,$a,$b,$gas,$other=$_.Split(' ')
 if(!$other){$other='Marine'}
 foreach($mode in 'advance','pursue'){
 $name="$w/$mode-$id-$other-$a-$gas"
 & $using:tsx sim/matchup-exchange.mjs "$m/resolved.json" "$w/pairs/$id-$other.json" "$name.json" $a $b $gas "--$mode" *> "$name.log"
 if($LASTEXITCODE){Get-Content "$name.log" -First 14;throw $name}
 "$name done"
 }
} -ThrottleLimit 4
$files=(Get-ChildItem "$w/*.json"|Where-Object {$_.Name -match '^(advance|pursue)-\w+-\w+-\d+-\d+\.json$'}).FullName
if($files.Count -ne 32){throw $files.Count}
node sim/matchup-coverage.mjs --compare-contact "$m/resolved.json" "$w/pairs" "$w/combined.json" @files
node -e 'for(let g of require(process.argv[1]).groups)console.log(g.pair,g.exchangeCandidate,g.gaps.map(x=>x.reason??x.validator),g.acquisition.samples[0].acquired,g.scenarios.reduce((a,s)=>a+s.favourable,0),g.scenarios.length*6)' "$w/combined.json"
$env:VISE_YARD_RELEASE=$pr;$env:VISE_PROFILE_COMPARISON=Join-Path (Split-Path $m) contact;$env:VISE_CONTACT_DISTANCE=$dest;$env:VISE_CONTACT=Join-Path (Split-Path $m) contact
$env:VISE_GLOSSARY_INVENTORY="$m/inventory-fixed.json"
$env:VISE_GLOSSARY_NOD=$env:VISE_GLOSSARY_TIB=Join-Path (Split-Path $m) yard-start/readback.json
$tests=(Get-ChildItem .,game,sim -File -Filter 'test-*.mjs').FullName
node --test --test-concurrency=2 @tests *> "$w/tests.log"
Get-Content "$w/tests.log" -Tail 11
```
