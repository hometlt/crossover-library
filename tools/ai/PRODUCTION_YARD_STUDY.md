# Подготовка лабораторий и атаки по веткам, 13.12.2026

Владелец crossover-library. Продолжение [сравнения Production600](PRODUCTION_STUDY.md). Сценарий не запускает SC2. Файлы модов фракций не изменены.

**[Общая сверка шести пар](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/yard-six.json>) — 5/6.** Во всех отчётах совпали хеши каталога, исходников Galaxy, программы запуска, ядра WASM и зависимостей Runtime. Все 12 миров подтвердили баланс и прирост числа бойцов на минутных срезах после 360 с. Для повтора шести пар дополнить $group ниже значениями Dragon, Human, Synd. Ожидаемый код возврата строгой сверки 1 из-за Synd. Пройдены 168 локальных тестов, runtime-army-mix, статическая проверка 42 файлов против 114 библиотечных. Снимок Runtime production-idle оставлен без изменений.

* [Dragon](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/renew-Dragon.json>) — 0 → 8 ответов, исследования на 474 / 596 с. В воздушной ветке снабжение 68/72, 104/112, 136/136.
* [Human](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/renew-Human.json>) — 26 → 27, на 418 / 418 с. Снабжение 56/60, 84/92, 104/108. Прирост ограничен заменой одного героя.
* [Synd](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/renew-Synd.json>) — 0 → 3 по фильтрам, 0 → 0 по подтверждённому прямому урону. Исследования на 450 / 475 с. Снабжение 63/78, 98/102, 150/166.

## Тибериум

[Независимая сверка](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/yard-three.json>) прошла для трёх пар. Общий [экспорт](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/commands.json>), запуск под WASM с 0 до 600 с. Вторая ветка получает на 240 с сигнал об авиации. Учитываются новые бойцы с прямым уроном по цели с характеристиками GDIOrca. Противник в этой проверке не атакует.

| Фракция | Готовые ответы земля → воздух | Завершение исследования, с | Снабжение на 6, 8 и 10 мин при авиации |
|---|---|---|---|
| [Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/renew-Nod.json>) | 10 → 19 | 465 / 465 | 44/48, 62/72, 80/88 |
| [GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/renew-GDI.json>) | 12 → 17 | 385 / 385 | 41/56, 56/64, 75/88 |
| [Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/renew-Scrin.json>) | 3 → 4 | 520 / 585 | 37/50, 50/50, 60/74 |

Подготовка Stasis Chamber занимает 40 с, строительство после размещения 2 с. Раньше предстоящая трата на исследование становилась видна только на последнем этапе. Теперь порт различает оплаченный заказ в работе и готовое к размещению здание. Оба могут участвовать в планировании расхода газа, ни одно не даёт права начать исследование. Для предварительной оценки требуется команда без дополнительных условий, доступные минералы и накопленные две трети цены газа. При локальной обороне, прямом воздушном контакте или отсутствии первого ответа армия сохраняет приоритет. Во время ожидания налёта разрешён короткий резерв при стоимости своей армии от 90% известной стоимости противника и достаточном запасе газа.

В [промежуточном прогоне](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/holding-Scrin.json>) на 420 с в наличии 94 газа, а на 423 с накопленная цена освобождалась до очередной проверки и уходила на Gun Walker. После исправления на 425 с доступно 195/106, начинается ScrinGroundWeaponsLevel1 за 100/100, завершается на 585 с. В [исходном прогоне](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/gates-Scrin.json>) расчётное завершение было на 650 с. Первый Gun Walker в обоих случаях готов на 384 с, второй на 478 с вместо 441 с. Всего четыре к 600 с в обоих случаях. В новом варианте на одного Buzzer меньше и на 480 с нет свободного снабжения. Устойчивость против реального налёта в период задержки второго защитника не проверена.

Воспроизведение из tools/ai с новым каталогом вывода

```powershell
$pr='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study'
$out='C:/Temp/crossover-library/production-study/yard-repeat'
New-Item -ItemType Directory -Path $out -ErrorAction Stop
$env:TEMP=$env:TMP=$out
$env:MULTIVERSE_KERNEL_WASM='C:/Projects/ModKit/multiverse/runtime/provider/dist/kernel.wasm'
$tsx='C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD'
$env:VISE_TRACE_PRODUCTION='1'
$group='Nod','GDI','Scrin'
foreach($race in $group){
  & $tsx sim/runtime-map.ts --production-campaign "$pr/commands.json" "$out/renew-$race.json" "--race=$race"
  if(!(Test-Path "$out/renew-$race.json")){throw $race}
}
$trials=@($group|ForEach-Object {"$out/renew-$_.json"})
node sim/production-checkpoints.mjs "$out/yard-three.json" "--catalog=$pr/commands.json" --target=GDIOrca @trials
```

## Передача Runtime

Сохранены [манифест](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/runtime/manifest.json>), [исходники](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/runtime/source>), [пакеты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/runtime/packages>), [заказы](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/runtime/batches.json>), [готовность партий](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/runtime/completion.json>), [начальные планы](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/runtime/opening.json>) и [проверка сборки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/runtime/galaxy-check.log>). SHA-256 манифеста `7edf4b5b67578c4b56af31a8f1938865b57cc53a75de1fae61d6915c2aba8aff`. Идентификатор packageSet `ac73e6e99b7b65801c5ae1bea495052488aa08599525626d26e79c180d6878b0`.

Снимок из 61 входа восстанавливается независимо от текущих изменений в Git. Из него повторены сборка 59 файлов и два журнала WASM. Сверены байты по манифесту. Контроль заказа и выпуска включает Marine, Reaper, NodMilitant, GDIMissileTrooper и ScrinShockTrooper. Для повтора по [рецепту S168](VISE_RUNTIME_S168.md) использовать этот runtime как $ev, а вместо $ev/catalog.json брать поле catalog манифеста, указывающее на [стенд партий S168](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-s168/catalog.json>).

Комплект для дальнейшего подключения, установленный Runtime не менялся. При смене версии учитывать новый запрос UnitPreparing отдельно от UnitHolding. Экономика и производство остаются в Galaxy. Контроль S173 на прежнем комплекте нужен для воспроизведения budget-exceeded на цикле 3730. Сверка партий не подтверждает исправление этого сбоя или полный автономный матч.

## Synd

В [каталоге с альтернативой](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/candidate.json>) для SynoidGriffon прослежены три CEffectSwitch и шесть вариантов позиции выстрела. Во всех шести начальный эффект один, SynoidBioBatteryDamage. Он даёт 7 урона и ещё 7 по лёгким целям, период атаки 1,26 с. В модели общий удар учитывается однократно, если все варианты ведут к одному немедленному урону по выбранному юниту. Изменение счётчика позиций у источника не моделируется. Циклы, отсутствующие ветви, неодинаковый урон или неопределённая цель исключают зачёт.

### На согласование владельцу фракции

Единственный предлагаемый файл — [Synoid-Data.SC2Mod/Base.SC2Data/GameData/EffectData.xml, строка 123](<C:/Apps/StarCraft II/Mods/crossover-allraces/mods/Synoid-Data.SC2Mod/Base.SC2Data/GameData/EffectData.xml:123>). В Synoid@BioBatteryRight у WhichLocation заданы Effect="TargetUnit" и Value="TargetUnit". В полном каталоге нет эффекта с этим именем. Предложение — оставить только Value="TargetUnit", как у остальных пяти позиций. Это сохраняет назначение и параметры перехватчика. Реакция SC2 на исходную ссылку не проверена. Не считать это доказанным отказом стрельбы.

В [условном сравнении](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/position-probe.json>) применена только эта гипотеза. Использованы [каталог атакующих](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/impact.json>) и неизменённый simulateRaid. Три противника появляются на расстоянии 12, оборона в точке (3, 0) уже готова. Цель — MycoChoir. Показан суммарный урон базе.

| Налёт | Без обороны | Один Griffon | Три Griffon |
|---|---|---|---|
| Три NodVenom | 1650 | 405 | 185 |
| Три NodBlade | 1650 | 500 | 235 |

Для GDIOrca оценена только скорость прямого урона по цели 5,56 ед/с до брони. Атака самой Orca не разрешена в этом экспорте. Ни один результат гипотезы не меняет зачёт Synd. Боевая проверка должна охватить смену всех позиций и переключение GriffonWeaponSwapDefense.

### Воспроизведение сравнения

Из tools/ai в свободной папке. Используются сохранённые входы для проверки SHA-256 и текущий код модели.

```powershell
$pr='C:/Temp/crossover-library/production-study/position-repeat'
New-Item -ItemType Directory -Force $pr
$env:TEMP=$env:TMP=$pr
Copy-Item 'C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/impact.json','C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/candidate.json' -Destination $pr
node -e '
const fs=require("node:fs"),crypto=require("node:crypto"),f=require("./sim/air-raid-outcome.mts")
const [data,trial,output]=process.argv.slice(1),hash=p=>crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex")
const a=require(data),b=require(trial),home=b.Synd.types.find(t=>t.dropOff),g=b.Synd.types.find(t=>t.id==="SynoidGriffon")
const [candidate]=g.battle.candidateLocations
const proposed={...g,battle:{...g.battle,weapons:[...g.battle.weapons,candidate.weapon]}}
const rows=["NodVenom","NodBlade","GDIOrca"].map(id=>{
 const t=(id==="GDIOrca"?a.GDI:a.Nod).types.find(t=>t.id===id)
 const rates={current:f.raidWeaponStats(g,t)??null,conditional:f.raidWeaponStats(proposed,t)}
 const trials=f.raidWeaponStats(t,home)?[0,1,3].map(count=>{
 const r=f.simulateRaid(t,home,count?{unit:proposed,count,readyAt:0,position:[3,0]}:undefined)
 return {count,inflicted:r.inflicted,baseDamage:r.baseDamage,enemyLosses:r.enemyLosses}
 }):null
 return {id,rates,trials}
})
fs.writeFileSync(output,JSON.stringify({verdict:"conditional",input:[hash(data),hash(trial)],home:home.id,candidate,rows},null,2),{flag:"wx"})
' "$pr/impact.json" "$pr/candidate.json" "$pr/position-probe.json"
```
