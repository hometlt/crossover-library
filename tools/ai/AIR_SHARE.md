# Состав армии при обнаружении авиации, 13.12.2026

15.12.2026 · [Резерв по цене партии](VISE_AIR_PRICE.md) заменил фиксированный порог 150. Ниже сохранены исходное правило и измерения 13.12.2026.


Владелец crossover-library. [Исходная серия и экспорт](YARD_RELEASE.md) · [Снимок для Runtime](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/modest-release/manifest.json>) · [Три пары по общим входам](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/modest-check.json>) · [194 теста](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/modest-tests.log>).

## Зачем менять заказ наземной армии

У Scrin при воздушном сигнале Warp Sphere уже работала. Портал продолжал заказывать Buzzers и Disintegrator сверх целевой доли, пока первый Gun Walker ждал денег. Бюджет исследования при проверках с 315 по 420 с доходил лишь до 120 минералов при цене Stasis Chamber 150/100. К 600 с лаборатории не было. Длительность исследования ScrinGroundWeaponsLevel1 составляет 160 с. В список улучшения входит Gun Walker.

В ArmyDispatch ограничили заказы сверх плановой доли для бойца с атакой только по земле. Условия действуют вместе. Вся известная боевая стоимость врага приходится на авиацию, есть минимум четыре бойца, свободно менее 150 минералов и существует вариант ПВО с доступным рецептом и газом. Накопление не требует, чтобы минералов уже хватало на сам заказ ПВО. Не менялись веса глоссария, цены и характеристики модов. В runtime-army-mix проверяются четыре случая, включая смешанную угрозу, нехватку газа и малую армию.

Если ждать [оплаты или уже заказанной ПВО](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/share-Scrin.json>), исследование завершается на 655 с. Если снять ограничение [с первым заказом ПВО](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/firstair-Scrin.json>), оно завершается на 680 с. [Порог 400](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/gasready-Scrin.json>) и 150 дают завершение на 600 с и семь Gun Walker. С порогом 150 в строю 15 бойцов вместо 12.

## Воздушная ветка на 600 с

| Фракция | Первый заказ ПВО, с | Армия / ПВО до → после | Снабжение 6, 8, 10 мин | Исследование, с | Вторая база, с |
|---|---:|---|---|---:|---:|
| [Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/modest-Nod.json>) | 282 → 241 | 39 / 21 → 32 / 24 | 44/48, 65/72, 80/80 | 450 | 603 |
| [GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/modest-GDI.json>) | 248 → 248 | 29 / 17 → 26 / 21 | 44/56, 63/72, 79/88 | 380 | 653 |
| [Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/modest-Scrin.json>) | 336 → 329 | 22 / 7 → 15 / 7 | 37/50, 48/62, 62/74 | 600 | 652 |

У Scrin оплата лаборатории на 375 с, готовность на 417 с, начало исследования на 440 с. Запаса времени нет. Пустая очередь Портала выросла с 80 до 235 производственных секунд. У Nod двор занят второй базой с 526 по 601 с. С 572 с до конца основного замера лимит 80 заполнен. У GDI число пустых производственных секунд снизилось с 189 до 158. Во всех шести ветках засчитан рост армии, исследование и сверка списаний. Для трёх пар отдельно подтверждён рост количества и доли ответов на GDIOrca даже при неопределённости отдельных атак. Здесь проверялся состав армии в WASM. Боевое применение, выбор исследования среди всех возможных в игровой тактике и выигрыш матча этим не проверялись.

## Основная серия 21 фракции

[Все 42 симуляции](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/modest-roster.json>) используют каталог profiles.json, один WASM, общий запуск и зависимости. Из снимка modest-release воспроизведены составы исходников Galaxy. У 16 фракций 13 файлов, у UED добавлен SimBuilderCall, у четырёх Hyperwar добавлен SimProductionMorph. Пакеты, пять партий и 72 исходных файла сверены по SHA-256.

Обе ветки по маскам прошли 17/21, с проверкой прямой атаки 16/21. У Synd после сигнала появились шесть SynoidGriffon. У Synoifbiobattery не разобран CEffectSwitch, поэтому прямой урон не засчитан. У Human в обеих ветках по 27 hrif. У NightElf, Orc и Undead ни одного боевого выпуска. Кроме Hyperwar крупный остаток минералов к 600 с есть у Keir на земле (2405), BWZe в обеих ветках (2405 и 2230), Dragon против воздуха (1705 при 136/136).

В [условной серии Hyperwar](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/modest-conditional.json>) использован только отдельный режим стенда, порядок проверки и список ID в [PRODUCTION_QUEUE.md](PRODUCTION_QUEUE.md). Если разрешить отсутствующие требования, у Human получается 55 и 57 бойцов, у NightElf 17 и 17, у Orc 15 и 16. У всех трёх выросли и число, и доля прямых ответов. У Undead 7 и 6, исследование против воздуха на 645 с. Ни одна гипотеза не повышает основной зачёт. [Файл на согласование с владельцем Hyperwar](FACTION_BALANCE_FINDINGS.md) остаётся прежним. Моды фракций не менялись.

## Повтор

Использовать переменные и каталог из [процедуры запуска](YARD_RELEASE.md), чистую папку повтора и текущие исходники tools/ai. Срез на 600 с сохраняется до продления наблюдения для дворов.

```powershell
$env:VISE_TRACE_PRODUCTION='1'
$env:VISE_TRACE_EXPANSION='1'
foreach($race in $phase) {
  & $tsx sim/runtime-map.ts --production-campaign "$pr/profiles.json" "$p/modest-$race.json" "--race=$race"
  if(!(Test-Path "$p/modest-$race.json")) {throw $race}
}
$files=$phase | ForEach-Object {"$p/modest-$_.json"}
node sim/production-checkpoints.mjs "$p/roster.json" "--catalog=$pr/profiles.json" --target=GDIOrca @files
& $tsx sim/runtime-army-mix.mts
```
