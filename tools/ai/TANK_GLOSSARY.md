# Размены с мобильным SiegeTank, 13.12.2026

Владелец стенда crossover-library. [576 боёв по условиям](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-roster/spaced.json>) · [ModKit после изменений](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-roster/tanks.json>) · [209 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-roster/final-tests.log>) · [предыдущая методика](CONTACT_DISTANCE.md).

В tib-data.SC2Mod добавлено ровно по одной ссылке GlossaryStrongArray на SiegeTank в [NodAwakened.xml](<C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/Nod/Infantry/NodAwakened.xml>), [GDIZoneTrooper.xml](<C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/GDI/Infantry/GDIZoneTrooper.xml>) и [ScrinDisintegrator.xml](<C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/Scrin/Infantry/ScrinDisintegrator.xml>). У Scrin сохранена слабость против Marine. Унаследованный AIEvaluateAlias у всех троих остался Marine. Проверка game/test-glossary-fit.mjs на обратном чтении ModKit выполняет извлечённую функцию Galaxy в JS. Прогон WASM на 361 типе выполнен до записи этих трёх ссылок. При неизменном остальном составе ожидается 117 типов с обоими списками, 9 с одним и 199 с пустыми. Новый полный экспорт подтвердил 117 типов с обоими списками, 9 с одним и 199 с пустыми. [Проверка Galaxy под WASM](GLOSSARY_LOOKUP.md#повтор-после-правок-tib-data).

| Против SiegeTank | Численность сторон и цена газа в минералах | Выгодно | Минимальная разница потерь относительно бюджета |
|---|---|---:|---:|
| NodAwakened | 22 на 6 при 1, 4 на 1, 8 на 2 и 12 на 3 при 2 | 192/192 | +72,7% |
| GDIZoneTrooper | 11 на 6 при 1, 2 на 1 и 8 на 4 при 2 | 144/144 | +100% |
| ScrinDisintegrator | 10 на 1 и 20 на 2 при 1,2, 12 на 1 при 1,68 | 144/144 | +80% |
| GDISniper | 11 на 6 при 1, 16 на 9 при 2 | 18/96 | −100% |

Цена газа Scrin подобрана для равной стоимости целых партий в пределах поля. При ценах 1 и 2 эта пара не укладывается в лимит. Снайпер в 78 случаях разменялся невыгодно, поэтому при смене знака оставлен без безусловной подсказки. Все бои завершены с уроном в обе стороны. Две команды движения, 4 расстояния, 3 зерна, 2 ориентации. Бои воспроизводились из снимка. Учтена стоимость погибших, без ранений выживших, времени доступа к технологии и активных способностей. Отдельно проверить расход времени на трансформацию танка и бой при прикрытии пехотой. В SC2 это не проверено. Для GDI проверять также прыжок и реальное число выстрелов по первой цели до гибели танка. Менять урон или стоимость по этим боям преждевременно.

Старая расстановка с шагом 1 перекрывала танки радиусом 0,875. Теперь шаг не меньше диаметра с округлением вверх до 0,25. Позиция ряда центрирована, проверяется отступ от края, лимит 32 участника на оба отряда. Сравнение отбрасывает перекрытия и несовпадающие расстановки. Для одного танка шаг не меняет позицию. Ранняя сводка heavy.json с плотными рядами непригодна для присвоения ссылок. В диагностике Thor остался неразобранный периодический эффект ThorsHammer, у ракетчиков Nod и GDI отсутствуют валидаторы по умолчанию. Это ограничения доказательства, без вывода об ошибке мода.

## Повтор

В tools/ai с $tsx, MODKIT_ROOT, MULTIVERSE_KERNEL_WASM и MODKITX_SC2_ROOT из [общего прогона](JOINT_AIR.md). Вход $m используется для стоимости и проверки тел, новые ссылки проверяются отдельно через data.entities. Для повторения использовать свободную папку. Проверить наличие всех пар, даже если выгрузка неполного состава вернула ошибку.

```powershell
$m='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup'
$out='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/charge-roster'
$t='C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod'
$w='C:/Temp/crossover-library/charge-roster/repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TEMP=$env:TMP=$w
& $tsx sim/matchup-runtime.mts "$m/inventory-fixed.json" $t "$w/pairs" "$w/runtime.json" Nod GDI Scrin Terr --ground --pair=NodAwakened,SiegeTank --pair=GDIZoneTrooper,SiegeTank --pair=ScrinDisintegrator,SiegeTank --pair=GDISniper,SiegeTank
$cases='NodAwakened 22 6 1','NodAwakened 4 1 2','NodAwakened 8 2 2','NodAwakened 12 3 2','GDIZoneTrooper 11 6 1','GDIZoneTrooper 2 1 2','GDIZoneTrooper 8 4 2','ScrinDisintegrator 10 1 1.2','ScrinDisintegrator 20 2 1.2','ScrinDisintegrator 12 1 1.68','GDISniper 11 6 1','GDISniper 16 9 2'
foreach($case in $cases){
 $id,$a,$b,$gas=$case.Split(' ')
 foreach($mode in 'advance','pursue'){
  & $tsx sim/matchup-exchange.mjs "$m/resolved.json" "$w/pairs/$id-SiegeTank.json" "$w/$mode-$id-$a-$gas.json" $a $b $gas "--$mode"
  if($LASTEXITCODE){throw $case}
 }
}
node sim/matchup-coverage.mjs --compare-contact "$m/resolved.json" "$w/pairs" "$w/spaced.json" (Get-ChildItem "$w/advance-*.json","$w/pursue-*.json").FullName
& $tsx "$out/tanks.mts" $w "$w/tanks.json"
$env:VISE_GLOSSARY_TANK=$env:VISE_GLOSSARY_NOD=$env:VISE_GLOSSARY_TIB="$w/tanks.json"
node --test game/test-glossary-fit.mjs sim/test-matchup-inventory.mjs
```
