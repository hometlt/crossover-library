# Проверка выпуска ПВО по прямому урону, 13.12.2026

Владелец crossover-library. [Сводка 21 пары с SHA-256](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/direct-effects/direct-21.json>). Из 21 фракции 18 прошли проверку выпуска, одного исследования и реакции по фильтрам. У 17 выросли и количество, и доля новых бойцов с подтверждённым положительным номинальным уроном по GDI Orca. Этот вывод устойчив при любом одинаковом в двух ветках допущении о неразобранных атаках каждого типа.

Повторно запущены четыре пары WASM. Для остальных 17 использованы [сохранённые пары](PRODUCTION_21.md). Сигнал на 240 с, конец на 600 с. В восьми повторных мирах приказы, события и контрольные точки совпали с предыдущим прогоном. Изменился способ проверки результатов. Galaxy и снимок Runtime прежние.

| Фракция | Новые бойцы ПВО при наземном → воздушном сигнале | Основание |
|---|---|---|
| [Keir](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/direct-effects/hit-Keir.json>) | 23 → 31 | Volt, 7 без отскока, плюс Cataract |
| [Luxoria](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/direct-effects/hit-Luxoria.json>) | 1 → 26 | У SkirmisherLU 7 без сопутствующих эффектов |
| [BWPr](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/direct-effects/bound-BWPr.json>) | 17 → 20 | Dragoon, нижняя граница 0,5. Scout не засчитан |
| [BWZe](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/direct-effects/bound-BWZe.json>) | 21 → 24 | Hydralisk, нижняя граница 0,5 |

Для однозначного набора эффектов directHits сохраняет прямое попадание отдельно от неполной модели атаки, с исходными фильтрами и проверками. У Brood War учитывается максимум динамической величины и положительной константы SCBW_DamageFormula@Minimum. В отчёте minimumRate обозначает нижнюю границу номинальной скорости нанесения урона. Фактический урон, броня, щиты, вероятность попадания и исход боя здесь не проверяются. Полные атаки в боевой симулятор по этому признаку не добавляются.

Сводка возвращает код 1. Открыты Synd и три фракции Hyperwar (NightElf, Orc, Undead). См. [список для согласования](FACTION_BALANCE_FINDINGS.md). Следом разобрать накопление ресурсов у BWZe и Keir. Игровой допуск остаётся открытым.

Для повторной проверки из tools/ai взять $phase из [контроля 21](PRODUCTION_21.md), $tsx и ядро из [окружения](PRODUCTION_YARD_STUDY.md). Указать свободные имена результатов.

```powershell
$root='C:/Projects/ModKit/.temp/Owners/crossover-library/retained'
$prior="$root/production-study"
$pr="$root/direct-effects"
$out='C:/Temp/crossover-library/direct-effects'
$env:TMP=$env:TEMP=$out
$four='Keir','Luxoria','BWPr','BWZe'
$trials=@($phase|ForEach-Object {if($_ -in 'BWPr','BWZe'){"$pr/bound-$_.json"}elseif($_ -in $four){"$pr/hit-$_.json"}else{"$prior/renew-$_.json"}})
node sim/production-checkpoints.mjs "$out/recheck.json" "--catalog=$prior/commands.json" "--catalog=$prior/battle21.json" "--catalog=$pr/direct.json" "--catalog=$pr/floor.json" --target=GDIOrca @trials
```

Для нового экспорта и запуска четырёх пар на одном каталоге использовать следующие команды. В сводке заменить четыре файла hit и bound на новые и передать новый каталог вместо direct.json и floor.json.

```powershell
$dev='C:/MKTEMP/viseai-mcv-21'
node game/build-tech-targets.mjs "$dev/catalog-source.json" "$out/fresh.json" '--casc=C:/Apps/StarCraft II' --battle-facts --trace-requirements --race=Keir --race=Luxoria --race=GDI --race=BWPr --race=BWZe
if($LASTEXITCODE){throw 'export'}
foreach($race in $four){
  & $tsx sim/runtime-map.ts --production-campaign "$out/fresh.json" "$out/hit-$race.json" "--race=$race"
  if(!(Test-Path "$out/hit-$race.json")){throw $race}
}
```
