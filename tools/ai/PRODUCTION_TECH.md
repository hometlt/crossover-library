# Production600 для 21 фракции, 13.12.2026

Владелец crossover-library. [Сводка с путями и SHA-256 исходных отчётов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-tech/summary.json>). Это объединение пар разных ревизий. Для каждой фракции сравниваются два старта на одном графе. Первые 240 секунд должны совпасть. Далее Galaxy получает сигнал о наземной либо воздушной угрозе. Требуются рост числа и доли новых бойцов с ПВО во второй ветке, завершённое профильное исследование, положительная добыча обоих ресурсов, точный баланс и прирост готовой армии каждую минуту с 360 до 600 с. Выбор одной ветки исследования, сигнал и местность синтетические. Видимость, реальный бой и победа здесь не проверяются.

## Результаты новых пар

Зачёт у 14 из 21. У Human и Synd все новые бойцы уже атакуют воздух в контроле. Рост доли не доказан. Для проверки выбора между равными по доступности вариантами нужны дополнительные измерения эффективности против конкретной воздушной цели.

- [Luxoria](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-tech/staff-Luxoria.json>) повторно прошла после исключения строителей из армии. ПВО у 1 из 27 и 26 из 32, улучшение завершилось на 510 и 555 с. Эти цифры заменяют строку Luxoria в предыдущей сводке.

- [UED](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-tech/call-UED.json>) прошёл. 26 и 25 вызовов строителя с проверкой инициатора и оплаты. После 240 с ПВО у 14 из 39 и 33 из 36 новых бойцов.
- [BWTe](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-tech/gated-BWTe.json>) прошёл. Учитывается доказанная цепочка до BarracksSCBW. ПВО у 18 из 72 и 59 из 74. Stimpack завершён на 398 и 400 с.
- [BWZe](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-tech/gated-BWZe.json>) прошёл. Пустой Use и одиночная обёртка Show распознаны при проверке отсутствия улучшения. Burrow завершён на 365 с. ПВО у 21 из 35 и 24 из 30.
- [Dragon](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-tech/gated-Dragon.json>) открыт. Появляется AugmentationPitLesser, но исследования завершаются по расчёту только на 673 и 671 с. Все 48 новых бойцов в обеих ветках бьют только землю. Для HornedMagus и UnseenBeast условие CountBehavior с CompleteOnlyAtUnit требует эффекта на конкретном производителе. Нужна связь с локальным эффектом и проверка альтернативных производителей. Режим AddOn исключён из обычного размещения.
- [Keir](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-tech/warp-Keir.json>) открыт. Сигнал повысил ПВО с 24 до 32 из 35. На 480 и 540 с во второй ветке оставалось 21 готовых бойцов. После заказа на 469 с следующий был только на 541 с, хотя первый новый заряд появился на 490,4375 с. Проверить резерв газа и выбор доступного рецепта. На 600 с осталось 3900 минералов. Стенд ведёт отдельный таймер каждого источника и общий остаток для связанных команд одного игрока. Учитываются только подтверждённые периодические источники с нулевым начальным запасом и единичной выдачей и тратой. Принятие команды, удержание очереди на время материализации и выбор первого подходящего источника моделируются. Равенство таймингов SC2 не установлено.
- [NightElf](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-tech/cap-NightElf.json>), [Orc](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-tech/cap-Orc.json>) и [Undead](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-tech/staff-Undead.json>) открыты. У всех 15/15 и ноль бойцов на 600 с. В банке соответственно 5960/332, 6000/328 и 2725/0. У Undead три uaco отнесены к строителям. [Неразрешённые требования и список файлов владельца](FACTION_BALANCE_FINDINGS.md). Пробы со снятыми условиями в сводку не включены.

## Повтор

Запускать из tools/ai. Входные каталоги сохранены. Для новой серии заменить выходную папку на свободную в C:/Temp/crossover-library/production-tech. Код 1 при наличии открытых пар ожидаем только при записанном отчёте и отсутствии ошибок исполнения.

```powershell
$pr='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-tech'
$prev='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-roster'
$env:TEMP=$env:TMP='C:/Temp/crossover-library/production-tech'
$env:MULTIVERSE_KERNEL_WASM='C:/Projects/ModKit/multiverse/runtime/provider/dist/kernel.wasm'
$tsx='C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD'
$out=Join-Path $env:TEMP 'repeat'
New-Item -ItemType Directory -Path $out -ErrorAction Stop
$inputs=@{'call-UED'="$prev/catalog";'gated-BWTe'="$pr/catalog";'gated-BWZe'="$pr/catalog";'gated-Dragon'="$pr/direct";'warp-Keir'="$pr/direct";'staff-Luxoria'="$prev/catalog";'cap-NightElf'="$prev/limits";'cap-Orc'="$prev/limits";'staff-Undead'="$prev/limits"}
foreach($key in $inputs.Keys){
    $race=$key.Split('-')[1]
    & $tsx sim/runtime-map.ts --production-campaign "$($inputs[$key]).json" "$out/$key.json" "--race=$race"
    if(!(Test-Path "$out/$key.json")){throw $key}
}
$trials=@((Get-Content "$prev/summary.json" -Raw|ConvertFrom-Json).rows|Where-Object race -ne Luxoria|ForEach-Object {$_.file})
$trials+=@('call-UED','gated-BWTe','gated-BWZe','gated-Dragon','warp-Keir','cap-NightElf','cap-Orc','staff-Undead','staff-Luxoria')|ForEach-Object {"$out/$_.json"}
node sim/production-checkpoints.mjs "$out/summary.json" @trials
```
