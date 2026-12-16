# Выбор состава по глоссарию, 13.12.2026

Владелец crossover-library. [Пакеты и исходники](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/counter-fit/release/manifest.json>) · [Тесты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/counter-fit/catalog-tests.log>) · [Выпуск партиями](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/counter-fit/release/completion.json>) · [Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/counter-fit/run-Nod.json>) · [GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/counter-fit/run-GDI.json>) · [Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/counter-fit/run-Scrin.json>).

В ArmyDispatch добавлена экспериментальная поправка +4 или −4 к исходному весу 10 при совпадении точного ID противника с GlossaryStrongArray или GlossaryWeakArray в данных выпускаемого бойца. Требуется доступная плоскость атаки и строго больше половины суммарной оценки с учётом памяти и прогноза у одного видимого типа на одной плоскости. При конфликте, потере видимости и отсутствии данных поправка нулевая. Технологические допуски, приоритет срочной ПВО и AIEvaluateAlias сохранены. Кэш хранит последнюю пару на продукт, предполагает постоянство глоссария в матче.

В WASM на одной очереди с одинаковыми ценами первый заказ меняется с 84 на 85 при сильной стороне второго либо слабости первого. Контроли включают конфликт, другой ID, исчезновение и смену плоскости. Нативные обращения к каталогу заменены тестовыми данными. Отдельно проверены строковые пути на 12 996 парах из экспорта (361 × 36, 330 сильных и 340 слабых совпадений), а также [чтение Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ground-exchange/rocket-readback.json>). Это проверка чтения, экономические размены описаны в [отчёте о боях](MATCHUP_GROUND.md).

## Production600

На 241-й секунде задаётся оценка наземной либо воздушной угрозы без ID. Эти шесть прогонов проверяют общую логику и отсутствие регрессии. Эффект конкретной подсказки здесь измерить нельзя. Каталог предшествует правке NodMilitantRocket.

| Фракция и угроза | Снабжение 6 / 8 / 10 мин | Бойцы / из них ПВО | Первый заказ ПВО после контакта, с матча | Готово исследование, с | Остаток минералы / газ | Базы |
|---|---|---|---:|---:|---|---:|
| Nod земля | 43/48 · 58/80 · 77/96 | 29 / 12 | 244 | 465 | 150 / 53 | 2 |
| Nod воздух | 44/48 · 62/72 · 80/88 | 33 / 21 | 244 | 465 | 155 / 153 | 2 |
| GDI земля | 40/56 · 57/64 · 72/80 | 28 / 14 | 264 | 385 | 80 / 504 | 1 |
| GDI воздух | 41/56 · 56/64 · 75/88 | 31 / 21 | 264 | 385 | 150 / 375 | 2 |
| Scrin земля | 35/50 · 48/50 · 63/74 | 20 / 3 | 448 | 520 | 490 / 96 | 1 |
| Scrin воздух | 37/50 · 50/50 · 60/74 | 19 / 4 | 354 | 585 | 95 / 326 | 1 |

Во всех случаях учёт ресурсов сходится, исследование завершено, число бойцов растёт на минутных срезах с шестой минуты. В воздушном сценарии Scrin лимит 50/50 на 480 и 540 с. Последний приказ GunWalker на 479 с исполнился на 509 с. Двор завершил GrowthAccelerator на 502 с и Reactor на 542 с. Следующие два заказа армии только на 552 с. Portal пустовал 75 с с 477 с. Проверить резерв двора под Reactor до начала экспансии и точную длительность блокировки посекундно. Не считать всё время простоя следствием лимита. Для GDI проверить расход газа. Для Runtime сохранить S173 и сверить нативное чтение CUnit.

## Повтор из tools/ai в PowerShell с настроенными MODKIT_ROOT и MULTIVERSE_KERNEL_WASM

```powershell
$root = 'C:/Projects/ModKit/.temp/Owners/crossover-library/retained'
$work = 'C:/Temp/crossover-library/counter-fit'
$env:TEMP = $env:TMP = $work
$env:VISE_GLOSSARY_INVENTORY = "$root/matchup/inventory-fixed.json"
$env:VISE_GLOSSARY_NOD = "$root/ground-exchange/rocket-readback.json"
node --test game/test-glossary-fit.mjs game/test-air-contact-budget.mjs
$env:VISE_TRACE_PRODUCTION = '1'
tsx sim/runtime-army-mix.mts
foreach ($race in 'Nod','GDI','Scrin') {
    tsx sim/runtime-map.ts --production-campaign "$root/matchup/resolved.json" "$work/replay-$race.json" "--race=$race"
}
```

Пакет 52d72865293186fd2621238a46ec5a26367e0db21acdadc9a8a5407425c908d6 воспроизведён из release/source. Сверены 70 входов, пакеты, пять расчётов цены и завершений выпуска. Снимок содержит незакоммиченные изменения. SC2 не запускался.
