# Контакт ближнего боя в UV Runtime, 13.12.2026

Владелец crossover-library. [Центр](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/advance.json>) · [Зеркальная стартовая позиция](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/intercept.json>) · [Преследование](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/pursue.json>) · [191 тест](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/contact-tests.log>).

## Что объясняет отсутствие урона

Приказ на движение к центру арены не доводит бойца до остановившегося стрелка. В дуэлях ScrinBuzzers и Marine с начальной дистанцией 12 минимальная дистанция между центрами составила от 2,5625 до 3,125 при дальности Buzzers 0,1. При движении к старту противника она упала до 0,0625. У самих Marine никаких изменений.

В режиме --pursue стенд задаёт точку ближайшего живого противника при старте и раз в 16 тактов свободному бойцу без цели и без начатого удара. Переиздание приказа каждый такт сорвало контроль сближения на дистанции 12, этот вариант отклонён. Движение, выбор цели при атаке, снаряды, урон и смерть исполняет штатная программа Runtime. В дуэлях и группах до четырёх бойцов стенд измеряет расстояние между центрами после каждого такта по живым участникам боевого индекса. Это позволяет пережить промежуток между снятием из индекса и событием смерти. Введена проверка совпадения слота и ID.

| Бой против Marine | К центру | К зеркальной позиции | Преследование |
|---|---:|---:|---:|
| Buzzers 1 против 1 | 0/24 | 24/24 | 24/24 |
| Zergling 2 против 1 | 0/24 | 0/24 | 24/24 |
| Buzzers 2, 4, 8 против стольких же | [0/72](YARD_START.md) | — | 72/72 |
| Zergling 4, 8 против 2, 4 | — | — | 48/48 |
| NodMilitantRocket 10 против 8 | — | — | 0/24 |
| GDIMissileTrooper 8 против 8 | — | — | 0/24 |
| ScrinDisintegrator 10 против 6 | — | — | 0/24 |

В таблице числитель означает выгодные размены. Суммарно 336 новых боёв, каждый повторён из снимка с равенством событий, ближайшей дистанции для малых групп и итогового хеша. Дополнительно в сравнении 24 старых и новых боёв Buzzers 2 на 2 к центру совпали урон по количеству попаданий, первые попадания, потери по тактам и исходы. Между версиями программы все 24 хеша состояния различаются. Между повторами одной версии расхождений нет.

## Ограничения и передача Runtime

В combat-program.ts захват ограничен дальностью между центрами. При преследовании центры могут совпасть даже у двух бойцов радиуса 0,375. Для проверки нужна сверка ближнего контакта с учётом радиусов, блокировки перемещения и удержания цели. Контроль для Runtime — пары в каталоге pairs и режимы ниже. До этой сверки не добавлять сильную сторону по этим победам. Три ранее записанные слабости сохранили знак во всех контролях. Никаких изменений характеристик юнитов или данных модов на этом этапе.

Для партий зерглингов учтена только прямая цена ресурсов, расход личинки записан отдельно. Разрешена только целая оплаченная партия с нулевой ценой и снабжением расходуемого небоевого производителя. Сводка исключает такие случаи и оба дополнительных режима из автоматического отбора кандидатов. У SCV в установленном tib-data есть Hover, в выборке Terr отсутствует. Сверка останавливается до боя. Эту разницу между контекстами проверить отдельно. Оценка тактики ViseAI и игровой допуск здесь не выполнялись.

## Воспроизведение из tools/ai

Для воспроизведения нужны сохранённые пары и исходный каталог до добавления подсказок. В PowerShell с настроенным tsx выполнить следующее.

```powershell
$d='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact'
$m=Join-Path (Split-Path $d) matchup
$w='C:/Temp/crossover-library/contact/repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TEMP=$env:TMP=$w
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/multiverse/runtime/provider/dist/kernel.wasm"
foreach($mode in 'advance','intercept','pursue'){
  foreach($file in Get-ChildItem "$d/$mode-*.json"){
    $r=Get-Content $file.FullName -Raw|ConvertFrom-Json
    $pair=$r.sides.id -join '-'
    tsx sim/matchup-exchange.mjs "$m/resolved.json" "$d/pairs/$pair.json" "$w/$($file.Name)" $r.sides[0].count $r.sides[1].count $r.gas "--$mode"
    if($LASTEXITCODE){throw $pair}
  }
  node sim/matchup-coverage.mjs --exchange "$m/resolved.json" "$d/pairs" "$w/$mode.json" (Get-ChildItem "$w/$mode-*.json").FullName
}
$env:VISE_CONTACT=$w
$env:VISE_GLOSSARY_INVENTORY="$m/inventory-fixed.json"
$env:VISE_GLOSSARY_NOD=$env:VISE_GLOSSARY_TIB=Join-Path (Split-Path $d) yard-start/readback.json
$tests=(Get-ChildItem .,game,sim -File -Filter 'test-*.mjs').FullName
node --test --test-concurrency=2 @tests
```
