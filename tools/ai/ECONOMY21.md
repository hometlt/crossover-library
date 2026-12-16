# Автономное развитие ViseAI, 15.12.2026

[Устройство и установка](../../mods/ViseAI.README.md) · [Аудит пакета](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/economy21/installed-build.log>) · [Изменение хешей](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/economy21/installation.json>) · [Все 59 файлов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/economy21/sha256.json>)

## Снабжение

В [контроле до правки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/economy21/verified21.json>) все 60 замеров каждой из 21 фракции совпали с предыдущей проверкой, где часть профилей подставлялась стендом. Здесь профили прочитаны из модов владельцев. У Undead за 600 с было 19 с задержки найма из-за снабжения. [Архив](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/economy21/economy.zip>) включает исходную экономику, исходную трассу Undead и промежуточный вариант выбора площадки. [Финальная трасса](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/economy21/candidate/first.json>) показывает оба изменения в [Economy.galaxy](Economy.galaxy).

- Для отдельного мобильного строителя снабжения ИИ ищет готовую безопасную базу ближе к нему. В промежуточном варианте приказ на 339 с привёл к началу строительства на 342 с вместо 362 с. Вторая задержка в 10 с исчезла.
- Первого специалиста можно обучать, пока копятся ресурсы на снабжение. Учитывается уже начатое обучение. Вариант без этой проверки нанял второго специалиста, потратил лишние 50 минералов и дал 19 с задержки. Его отклонили.

[Итог Economy600](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/economy21/economy-installed.json>) и [полные данные](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/economy21/eco21.zip>) подтверждают 21/21, две работающие базы и добычу газа. По счётчикам стенда у всех 0 с задержки найма и 0 рабочих-секунд простоя. У Undead 35 рабочих на 490 с вместо 510 с. Добыто 8570/392 вместо 8385/388. У Luxoria раньше завершилось одно здание снабжения, к 380 с замеры сравнялись. У остальных 19 фракций совпали все 60 замеров. SHA-256 сверен по десяти исходникам Galaxy, стенду и фактам. Сценарий отключает управление боевыми группами и разведку, см. [описание ограничений](SUPPLY_FORECAST.md).

## Армия и авиация

Базовая версия до замены Economy.galaxy прошла [21 пару](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/economy21/verified-production21.json>) и [399 оценок состава](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/economy21/all-targets.json>). У BWPr 14 Dragoon и один Corsair при сигнале об авиации против 12 Dragoon и одного Scout в контроле. Даже если учесть Scout и исключить Corsair, число и доля бойцов против Banshee, Mutalisk и Void Ray выше. Исполнение боевых эффектов Scout и Corsair ещё не проверено.

[Вторая база при выпуске армии](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/economy21/yards-installed.json>) в обновлённой версии. После общего сигнала на 241 с проверяются число и доля бойцов, способных атаковать воздух. Для каждой фракции используется одна пара прогонов. Цели проверяются по каталогу, фактические попадания и размены в этом сценарии не измеряются.

| Фракция | Готовность второй базы, контроль / авиация, с | Новые бойцы с ПВО / все после 240 с, контроль | С авиацией |
|---|---:|---:|---:|
| Nod | 628 / 604 | 12/32 | 25/25 |
| GDI | 657 / 665 | 6/25 | 21/23 |
| Scrin | 664 / 623 | 0/17 | 7/12 |

### Установленная версия

[Результаты 21 пары и 399 оценок](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/economy21/production-installed.json>). У каждой фракции выпуск продолжался и хотя бы одно выбранное исследование завершилось в обеих ветках к 600 с. Проверены хеши реальных наборов Galaxy, среды выполнения и каталога. Положительный результат допускает перерывы между бойцами. В таблице слева контроль, справа сигнал об авиации. Банк дан как минералы+газ на 600 с. Пауза измерена после первого бойца. Время найма в блокировке учитывает снабжение рабочих.

| Фракция | Бойцы к 600 с | Первое исследование, с | Блокировка найма, с | Макс. пауза, с | Банк |
|---|---:|---:|---:|---:|---:|
| UED | 43 / 40 | 487 / 493 | 6 / 6 | 30 / 30 | 180+14 / 835+85 |
| UPLL | 42 / 47 | 549 / 489 | 0 / 0 | 37 / 30 | 220+44 / 320+39 |
| TerU | 30 / 30 | 484 / 484 | 0 / 4 | 44 / 44 | 195+115 / 505+112 |
| PrTD | 44 / 45 | 457 / 469 | 0 / 0 | 38 / 42 | 550+49 / 585+199 |
| ZHBR | 27 / 29 | 574 / 568 | 0 / 0 | 38 / 38 | 35+16 / 115+82 |
| Dragon | 51 / 53 | 465 / 588 | 1 / 2 | 49 / 49 | 50+79 / 615+104 |
| Keir | 50 / 49 | 484 / 484 | 0 / 0 | 23 / 23 | 2535+111 / 320+26 |
| Gen | 37 / 39 | 529 / 529 | 0 / 0 | 45 / 45 | 90+65 / 135+24 |
| Xayi | 38 / 45 | 451 / 454 | 0 / 0 | 35 / 37 | 795+120 / 330+220 |
| Synd | 74 / 71 | 448 / 449 | 0 / 0 | 22 / 22 | 70+51 / 475+45 |
| BWTe | 74 / 75 | 398 / 398 | 0 / 0 | 25 / 25 | 140+166 / 80+440 |
| BWPr | 40 / 39 | 450 / 453 | 0 / 0 | 38 / 38 | 175+74 / 100+124 |
| BWZe | 55 / 44 | 367 / 367 | 0 / 0 | 69 / 69 | 1860+460 / 1560+210 |
| Luxoria | 25 / 27 | 495 / 555 | 2 / 2 | 78 / 78 | 1365+70 / 1215+58 |
| Human | 56 / 55 | 439 / 439 | 0 / 0 | 28 / 28 | 30+352 / 20+52 |
| NightElf | 47 / 51 | 442 / 457 | 1 / 1 | 25 / 26 | 45+203 / 220+621 |
| Orc | 47 / 49 | 460 / 460 | 0 / 0 | 30 / 30 | 310+165 / 230+99 |
| Undead | 7 / 6 | 580 / 553 | 0 / 0 | 54 / 86 | 265+485 / 380+371 |
| Nod | 38 / 31 | 580 / 451 | 0 / 0 | 48 / 38 | 235+68 / 350+168 |
| GDI | 29 / 27 | 435 / 417 | 0 / 0 | 44 / 47 | 125+164 / 55+215 |
| Scrin | 17 / 12 | 535 / 598 | 0 / 0 | 30 / 46 | 305+194 / 105+108 |

Длиннее всего перерыв у Undead против авиации, 86 с. При выпуске армии задержки найма есть у UED, TerU, Dragon, Luxoria и NightElf. Газ и минералы учтены отдельно. На 840 с у Keir в контроле банк снижается до 710 минералов, у BWZe растёт до 3020. Чтобы получить выборки доступных команд каждые пять секунд, перед повтором production-campaign задайте `$env:VISE_TRACE_PRODUCTION='1'`.

## Повтор без SC2

Запускайте из tools/ai в свободной рабочей папке. [Входные данные](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/facts.zip>) фиксируют каталог проверки. При изменении модов заново соберите факты по README. Для сравнения используйте один и тот же файл фактов. VISE_TRACE_EXPANSION включает дополнительную запись для фракций с двором.

```powershell
$env:MODKIT_ROOT='C:/Projects/ModKit'
$w='C:/Temp/crossover-library/vise-economy21-repeat'
$env:TEMP=$env:TMP=$env:MODKIT_TEST_SCRATCH="$w/tmp"
New-Item -ItemType Directory "$w/tmp" | Out-Null
$owner="$env:MODKIT_ROOT/.temp/Owners/crossover-library/retained"
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm"
$loader="file:///$owner/flight-orders/types.mjs"
$races=Get-Content game/phase-one.json -Raw | ConvertFrom-Json
$opts=$races | ForEach-Object { "--race=$_" }
Expand-Archive "$owner/vise-universality/facts.zip" $w
$facts="$w/facts.json"
$targets=@('--target=GDIOrca')+@(node -e 'const c=require(process.argv[1]);for(const r of ["Terr","Zerg","Prot"])for(const t of c[r].types)if(t.combat?.flies&&t.battle&&!t.structure)console.log("--target="+r+"/"+t.id)' $facts);
node --import $loader sim/runtime-map.ts --economy-campaign $facts "$w/eco.json" @opts
if ($LASTEXITCODE) { throw 'economy' }
Expand-Archive "$owner/vise-universality/economy21/economy.zip" "$w/baseline"
node sim/economy-checkpoints.mjs "$w/eco-check.json" "$w/baseline/all21.json" "$w/eco.json"
if ($LASTEXITCODE) { throw 'checkpoints' }
$env:VISE_TRACE_EXPANSION='1'
try {
  foreach ($race in $races) {
    node --import $loader sim/runtime-map.ts --production-campaign $facts "$w/$race.json" "--race=$race" --ranked-research --study-period=3
    if ($LASTEXITCODE) { throw $race }
  }
} finally { $env:VISE_TRACE_EXPANSION=$null }
$reports=$races | ForEach-Object { "$w/$_.json" }
node --import $loader sim/production-checkpoints.mjs "$w/panel.json" --ranked-research "--catalog=$facts" "--roster=$($races -join ',')" @targets @reports
if ($LASTEXITCODE) { throw 'panel' }
$yards='Nod','GDI','Scrin' | ForEach-Object { "$w/$_.json" }
node --import $loader sim/production-checkpoints.mjs "$w/yards.json" --ranked-research "--catalog=$facts" --roster=Nod,GDI,Scrin --require-yard-expansion @targets @yards
if ($LASTEXITCODE) { throw 'yards' }
```

Владелец отчётов crossover-library. SC2 не запускался.
