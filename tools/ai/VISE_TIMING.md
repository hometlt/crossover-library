# ViseAI и Runtime — длительность приказа и паузы производства

12.12.2026 · crossover-library · офлайн, без запуска SC2. Снимок [S168](VISE_RUNTIME_S168.md) не изменён. Исправление касается экспорта каталога и тестового порта. Реализация выбора приказов остаётся в Galaxy.

## Два времени для Reaper

В установленном CASC в файле Base.SC2Data/GameData/AbilData.xml команда BarracksTrain,Train2 имеет Time=45 в Void и Time=44.8 в VoidMulti. Для очереди ViseAI с корнем Void правильный результат равен 720 циклам. [S167](<C:/Projects/ModKit/multiverse/runtime/reports/s167-amphion-uvb-minerals.json>) содержит 44,8 с и 717 циклов. Одного имени карты недостаточно для сравнения. В совместном прогоне нужно подтвердить фактический набор зависимостей и значение поля на входе Host.

[Обычный каталог](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-timing/catalog.json>) · [Бюджет](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-timing/batches.json>) · [Выпуск](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-timing/completion.json>) · [Контроль бюджета](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-timing/control-budget.json>) · [Контроль времени](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-timing/control-timing.json>)

Для дробных значений [экспорт](sim/catalog-facts.ts) сохраняет число циклов с округлением вверх после умножения на 16. Планировщик по-прежнему видит целые секунды. [Очередь](sim/SimEconomy.galaxy) применяет циклы для первого и следующего приказов. В контроле подменено только время одного рецепта через cutFacts по записи S167. Это изолированная проверка поля, без загрузки полной карты VoidMulti. На 716-м цикле Reaper ещё в очереди, на 717-м готов. Списание совпало. У четырёх остальных команд совпали все состояния. Отчёты проверяют один оплаченный приказ на свободной линии, отказ повторного приказа и выпуск партии.

## Production600

[Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-timing/study-Nod.json>) · [GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-timing/study-GDI.json>) · [Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-timing/study-Scrin.json>)

Сигнал в 240 с. Снабжение на 6, 8 и 10 минутах. Армия, число бойцов с возможностью атаковать воздух и остаток минералов и газа на 600 с. Исследование задано сценарием. Сумма ожидания по производителям может включать одновременные паузы. Поле empty учитывает все пустые наблюдения. waiting считает интервалы между последовательными пустыми наблюдениями с шагом в секунду, исключая первый отсчёт после готовности здания или освобождения очереди. Это не доказывает, что в каждый такой момент была доступна покупка.

| Фракция | Сигнал | Снабжение | Всего / ПВО | Банк | Исследование, с | Ожидание, с | Самая долгая пауза, с |
|---|---|---|---|---|---|---|---|
| Nod | земля | 43/48 · 59/80 · 80/88 | 33 / 15 | 75/203 | 305–465 | 342 | NodAirTower 478–549 |
| Nod | воздух | 44/48 · 62/72 · 80/88 | 33 / 21 | 155/153 | 305–465 | 224 | NodWarFactory 470–546 |
| GDI | земля | 40/56 · 60/72 · 82/96 | 27 / 10 | 200/125 | 340–385 | 40 | GDIBarracks 501–518 |
| GDI | воздух | 41/56 · 54/64 · 70/80 | 24 / 16 | 590/300 | 340–385 | 37 | GDIBarracks 486–511 |
| Scrin | земля | 36/38 · 49/50 · 67/86 | 18 / 8 | 575/128 | 380–540 | 53 | ScrinPortal 160–195 |
| Scrin | воздух | 36/38 · 49/50 · 64/74 | 18 / 12 | 515/238 | 380–540 | 53 | ScrinPortal 160–195 |

На 480 с в воздушном варианте Nod в банке 25 минералов, после резервов −325. Для объяснения всего интервала 470–546 нужны причины пропуска в ArmyDispatch на каждом решении. Следом проверить выбор дополнительных производственных зданий при накоплении денег и доступном снабжении. Реальную эффективность ПВО проверять в бою. В этом сценарии учитывается только выпуск.

## Повтор

Из tools/ai в свободные каталоги. Для повторной проверки нужны установленные пакеты исходной очереди и локальный WASM. Сценарий с данными S167 создаёт отдельный контрольный вход в scratch.

```powershell
$tim='C:/Temp/crossover-library/vise-timing/repeat'
$res="$tim/reports"
New-Item -ItemType Directory -Path $res
$env:TEMP=$env:TMP=$tim
$dev='C:/MKTEMP/viseai-mcv-21'
$rt='C:/Projects/ModKit/multiverse/runtime'
$env:MULTIVERSE_KERNEL_WASM="$rt/provider/dist/kernel.wasm"
$tsx='C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD'
node game/build-tech-targets.mjs "$dev/catalog-source.json" "$res/catalog.json" '--casc=C:/Apps/StarCraft II' --battle-facts --trace-requirements --race=Nod --race=GDI --race=Scrin --race=Terr
& $tsx sim/runtime-army-mix.mts "$res/catalog.json" "$res/batches.json" --batch-contract; if($LASTEXITCODE){exit $LASTEXITCODE}; & $tsx sim/runtime-map.ts --batch-replay "$res/catalog.json" "$res/batches.json" "$res/completion.json"
foreach ($race in 'Nod','GDI','Scrin') { & $tsx sim/runtime-map.ts --production-campaign "$res/catalog.json" "$res/study-$race.json" "--race=$race" *> "$tim/$race.log";Get-Content "$tim/$race.log" -Tail 10; if($LASTEXITCODE){exit $LASTEXITCODE} }
node --input-type=module -e '
import {cutFacts} from "./sim/catalog-facts.ts"
import {writeFileSync,readFileSync} from "node:fs"
import assert from "node:assert/strict"
const [base,source,target]=process.argv.slice(1)
const cat=JSON.parse(readFileSync(base)), r=JSON.parse(readFileSync(source)).recipe
const f=cat[r.race], m=f.types.find(t=>t.id===r.producer).makes.find(m=>m.command?.ability===r.ability && m.command.slot===r.info)
assert.equal(f.types[m.product].id,r.product)
const unit=id=>[{index:"0",value:id}]
const facts=cutFacts([
{namespace:"Race",entityId:r.race,typeId:"CRace",fields:{StartingUnitArray:unit({Unit:r.producer})}},
{namespace:"Unit",entityId:r.producer,typeId:"CUnit",fields:{AbilArray:unit({Link:r.ability})}},
{namespace:"Unit",entityId:r.product,typeId:"CUnit",fields:{}},
{namespace:"Abil",entityId:r.ability,typeId:"CAbilTrain",fields:{InfoArray:[{index:r.info,value:{Unit:unit(r.product),Time:r.seconds}}]}}
],r.race,undefined,true)
const recipe=facts.types.find(t=>t.id===r.producer).makes[0]
assert.equal(recipe.time,m.time)
assert.equal(recipe.trainLoops,r.loops)
m.trainLoops=recipe.trainLoops
cat.$catalog.races[r.race]={control:"Timing only",source,recipe:r}
writeFileSync(target,JSON.stringify(cat),{flag:"wx"})
' "$res/catalog.json" "$rt/reports/s167-amphion-uvb-minerals.json" "$tim/control.json"
if ($LASTEXITCODE) {exit $LASTEXITCODE}
& $tsx sim/runtime-army-mix.mts "$tim/control.json" "$res/control-budget.json" --batch-contract; if($LASTEXITCODE){exit $LASTEXITCODE}; & $tsx sim/runtime-map.ts --batch-replay "$tim/control.json" "$res/control-budget.json" "$res/control-timing.json"
```
