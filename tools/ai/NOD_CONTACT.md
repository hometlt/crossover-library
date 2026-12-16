# Nod, размены и проверка состава 13.12.2026

Владелец crossover-library. [Ghost и Zergling](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/nod-contact/combined.json>) · [Hydralisk и Roach](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/nod-contact/larva.json>) · [198 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/nod-contact/suite.log>) · [Каталог](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup/resolved.json>) · [Предыдущий контроль движения](MATCHUP_CONTACT.md).

## Размены

840 боёв с равной прямой стоимостью, каждый повторён из снимка с проверкой потерь и хеша состояния. По 3 зерна, 2 ориентации, 4 дистанции. В ячейках число выгодных разменов для Nod из общего числа. Незавершённых и равных разменов нет. Оценка по цене погибших без учёта ранений выживших. Газ стоит 1 или 2 минерала. Для части пар достижима только одна оценка в пределах 12 бойцов на сторону и целых партий.

| Отряд Nod | Противник | К центру | К старту врага | Преследование |
|---|---|---:|---:|---:|
| Awakened | Ghost | 96/96 | 96/96 | 96/96 |
| Awakened | Zergling | 72/72 | 72/72 | 0/72 |
| Awakened | Hydralisk | 72/72 | — | 72/72 |
| Awakened | Roach | 29/48 | — | 15/48 |
| Militant Rocket | Hydralisk | 24/24 | — | 24/24 |
| Militant Rocket | Roach | 24/24 | — | 0/24 |

В sim/matchup-coverage.mjs режим --compare-contact требует одинаковые входы, цены, составы и старты для всех режимов. Кандидат требует двустороннего нанесения урона и сохранения знака при всех приказах. Результаты с расходуемым производителем, неразобранным оружием или отсутствующим валидатором исключены из отбора. В sim/matchup-exchange.mjs одиночный выпуск из бесплатного небоевого производителя допускается наравне с парным. Расход личинок равен числу приказов, время восполнения не оценено.

Кандидат для GlossaryStrongArray у NodAwakened — Ghost. При 4 против 1 и 8 против 2 все Ghost погибли без потерь Awakened. Видимость постоянная, активные способности Ghost и ЭМИ Awakened не проверены. До контроля маскировки и обнаружения подсказку в XML не записывали. AIEvaluateAlias сохранён. Для Zergling требуется контроль контакта в Runtime. AcidSaliva присутствует в боевой программе, но каталог не разобрал RoachLMTargetFilters. У NeedleSpines и двух эффектов NodMilitantRocket отмечены отсутствующие валидаторы по умолчанию. Эти сведения не доказывают ошибку баланса.

## Экономика и ПВО

[Сводка worth, 21 пара](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/worth-roster.json>) · [Проверка дополнительного запаса](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/worth-wave.json>) · [Сборка](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/worth-release/manifest.json>) · [Предыдущая серия](SUPPLY_LIMIT.md). Применён исходный каталог profiles.json, без экспериментальных требований Hyperwar. Повторены 17 пар и учтены четыре уже измеренные пары этой же версии Human, Nod, GDI, Scrin. Проверены SHA-256 всех 21 отчётов. Конфигурации Galaxy воспроизведены из исходников. У 16 фракций общий набор, UED добавляет SimBuilderCall, четыре Hyperwar добавляют SimProductionMorph. Все прочие входы идентичны.

По маске 17/21, с прямым ответом на GDIOrca 16/21. Открыты Synd и четыре Hyperwar. 38 из 42 записей runs совпали с limit. У Human исследование на 500 вместо 515 с, потенциальная задержка рабочих по снабжению выросла с 0 до 13 с в обеих ветках к шестой минуте. У Undead 12 вместо 15 занятых мест и на 150 минералов больше в каждой ветке после исправления классификации строителей. Установленный мод не получил [патч Hyperwar](HYPERWAR_INPUT.md).

Эксперимент в C:/Temp/crossover-library/yard-release/worth-wave на копии worth-release/source. В EcoSupplyFor дополнительно прибавлять EcoSupplyWave при workerOrders > 0, двух и более базах, EcoSaving == 0, волне больше одного места и запасе минералов от двух цен постройки снабжения. У UED на земле задержка рабочих снизилась с 18 до 6 с, численность выросла с 41 до 43. У UPLL на земле задержка выросла с 1 до 4 с, против авиации снизилась с 8 до 0, но численность упала с 57 до 54 и ПВО с 40 до 36. В ядро не включено.

## Повтор

Для экономики использовать [команды limit](SUPPLY_LIMIT.md) из worth-release/source, отдельные имена выходных файлов и список race из worth-roster.json. У каждой пары земля и воздух, общий --uniform к трём разным наборам исходников неприменим. Для боёв из tools/ai с переменными из [YARD_RELEASE](YARD_RELEASE.md) подготовить свободный каталог вместо исходного C:/Temp/crossover-library/nod-contact. Два экспорта завершаются кодом 1 из-за других неподдержанных типов в инвентаризации. Проверять наличие всех выбранных пар и результатов.

```powershell
$m='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup'
$t='C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod'
$nx='C:/Temp/crossover-library/nod-contact-repeat'
New-Item -ItemType Directory $nx -ErrorAction Stop
$env:TEMP=$env:TMP=$nx
$x="$nx/larva"
& $tsx sim/matchup-runtime.mts "$m/inventory-fixed.json" "$t" "$nx/pairs" "$nx/controls.json" Nod Zerg Terr --ground --pair=NodAwakened,Zergling --pair=NodAwakened,Ghost
& $tsx sim/matchup-runtime.mts "$m/inventory-fixed.json" "$t" "$x/pairs" "$x/controls.json" Nod Zerg --ground --pair=NodAwakened,Hydralisk --pair=NodAwakened,Roach --pair=NodMilitantRocket,Roach --pair=NodMilitantRocket,Hydralisk
$cases='Zergling 2 6 1','Zergling 2 8 2','Zergling 4 12 1','Ghost 4 1 1','Ghost 4 1 2','Ghost 8 2 1','Ghost 8 2 2'
foreach($mode in 'advance','pursue','intercept'){
foreach($line in $cases){
 $id,$a,$b,$gas=$line.Split(' ')
 & $tsx sim/matchup-exchange.mjs "$m/resolved.json" "$nx/pairs/NodAwakened-$id.json" "$nx/$mode-$id-$a-$gas.json" $a $b $gas "--$mode" *> "$nx/$mode-$id-$a-$gas.log"
 if($LASTEXITCODE){Get-Content "$nx/$mode-$id-$a-$gas.log" -First 12;throw $line}
}
}
$cases='NodAwakened Hydralisk 2 1 1','NodAwakened Hydralisk 4 2 2','NodAwakened Hydralisk 8 4 1','NodAwakened Roach 4 3 1','NodAwakened Roach 10 8 2','NodMilitantRocket Roach 10 4 1','NodMilitantRocket Hydralisk 10 2 2'
$cases|ForEach-Object -Parallel {
 Set-Location $using:ai;$x=$using:x;$m=$using:m
 $id,$other,$a,$b,$gas=$_.Split(' ')
 foreach($mode in 'advance','pursue'){
 $name="$x/$mode-$id-$other-$a-$gas"
 & $using:tsx sim/matchup-exchange.mjs "$m/resolved.json" "$x/pairs/$id-$other.json" "$name.json" $a $b $gas "--$mode" *> "$name.log"
 if($LASTEXITCODE){Get-Content "$name.log" -First 12;throw $_}
 "$name done"
 }
} -ThrottleLimit 3
foreach($folder in $nx,$x){
$files=(Get-ChildItem "$folder/*.json" |Where-Object {$_.Name -match '^(advance|intercept|pursue)-'}).FullName
node sim/matchup-coverage.mjs --compare-contact "$m/resolved.json" "$folder/pairs" "$folder/combined.json" @files
if($LASTEXITCODE){throw $folder}
}
$env:VISE_YARD_RELEASE=$pr
$env:VISE_PROFILE_COMPARISON=Join-Path (Split-Path $m) contact
$env:VISE_CONTACT=Join-Path (Split-Path $m) contact
$env:VISE_GLOSSARY_INVENTORY="$m/inventory-fixed.json"
$env:VISE_GLOSSARY_NOD=$env:VISE_GLOSSARY_TIB=Join-Path (Split-Path $m) yard-start/readback.json
$tests=(Get-ChildItem .,game,sim -File -Filter 'test-*.mjs').FullName
node --test --test-concurrency=2 @tests *> "$nx/suite.log"
Get-Content "$nx/suite.log" -Tail 11
```
