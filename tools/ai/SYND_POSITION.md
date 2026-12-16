# Synd и проверка ПВО по нескольким целям 13.12.2026

14.12.2026. [Согласованные исправления Hyperwar и Synoid внесены в моды и проверены на свежем экспорте](ROSTER_REPAIRS.md). Упоминания копий и согласования ниже относятся к предыдущим проверкам.

Владелец стенда crossover-library. [21 пара Production600 и 19 целей](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/synd-position/panel.json>) · [204 теста](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/synd-position/tests.log>) · [Исходный замер worth](NOD_CONTACT.md). Использованы 42 сохранённые ветки worth. Повторяется оценка уже готовых бойцов, а не исполнение 399 отдельных матчей.

## Зачёт

В sim/production-checkpoints.mjs можно повторять --target. Неоднозначный ID требует явной расы, например Terr/Liberator вместо Liberator, который есть и у Synd. Первичная цель в direct, остальные в additionalTargets. Для зачёта требуются обе успешные ветки и положительная нижняя граница роста числа и доли подходящих бойцов после сигнала по каждой цели. Ранее итоговый passed проверял только рост в известной части состава, хотя нижние границы уже вычислялись. Теперь при возможной смене знака проверка отклоняет пару. Гипотезы об исправлении ссылок сохраняются только в диагностике.

В sim/air-raid-outcome.mts оценка прямой атаки теперь использует те же валидаторы попаданий, что и расчёт налёта. Дальность по краям переводится в расстояние между центрами с учётом радиусов. Проверяются пороги и открытые интервалы между ними. Максимум возможного урона за период не суммирует попадания с несовместимыми условиями дистанции. Это номинальная оценка до брони, движения и потерь. После этой правки сводки panel и check воспроизведены побайтово.

В исходном каталоге 16 из 21 фракции прошли проверку по GDIOrca и всем 18 штатным воздушным типам из экспорта. Все цели считаются видимыми, в том числе Observer. Засчитывается рост пригодного состава, без доказательства обнаружения, победы или экономически выгодного размена. Открыты Synd и четыре фракции [Hyperwar](HYPERWAR_INPUT.md). В проверке по маске остаётся 17/21.

## Один файл на согласование crossover-allraces

[EffectData.xml, строка 123](<C:/Apps/StarCraft II/Mods/crossover-allraces/mods/Synoid-Data.SC2Mod/Base.SC2Data/GameData/EffectData.xml:123>) · [Патч](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/synd-position/position.patch>) · [Сравнение входов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/synd-position/source.json>) · [Экспорт копии](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/synd-position/facts.json>) · [WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/synd-position/Synd.json>) · [GDIOrca](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/synd-position/check.json>) · [Сравнение со штатными целями](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/synd-position/stock.json>).

У Synoid@BioBatteryRight в WhichLocation предлагается убрать только Effect="TargetUnit", сохранив Value="TargetUnit". В каталоге эффекта с таким именем нет. На физической копии изменён один из 90 файлов пакета и один из 15 графов очереди. После нового экспорта GDI совпал полностью, у Synd изменилась только battle у SynoidGriffon. Все шесть путей через три переключателя приводят к одному немедленному SynoidBioBatteryDamage. Номинально 7 урона плюс 7 по лёгким целям за 1,26 с. Управление счётчиком анимации не моделируется.

В двух новых ветках под WASM все поля строк, кроме идентификатора графа, совпали с исходным замером, включая приказы и списания. К 600 с против наземной угрозы 86 бойцов и ни одного Griffon, против воздушной 72 бойца, в том числе шесть Griffon. На копии зачтены все 19 целей. Для stock.json использованы заказы из копии, характеристики 18 штатных целей взяты из исходного profiles.json. Установленный пакет не изменён. Поведение исходной ссылки в SC2 не проверено, оснований корректировать характеристики нет.

## Повтор

Исходный временный каталог C:/Temp/crossover-library/synd-position. Переменные окружения и путь к каталогу взять из [YARD_RELEASE](YARD_RELEASE.md). Для повтора подготовить свободную папку с runtime по [PROFILE_CONTACT](PROFILE_CONTACT.md). В runtime/Mods/crossover-allraces создать физические каталоги корня и mods. Скопировать Synoid-Data.SC2Mod, остальные пакеты и assets подключить ссылками для чтения. Патч применять только к физической копии из корня crossover-allraces. Запускать из tools/ai. Сводка panel возвращает код 1 при незачтённых фракциях, файл результата обязателен.

```powershell
$w='C:/Temp/crossover-library/synd-position-repeat'
$out=$w
$rt="$w/runtime"
$src='C:/Temp/crossover-library/contact/current.json'
$env:TEMP=$env:TMP=$w
node game/refresh-match-queue.mjs $src "$w/queue.json" $rt
if($LASTEXITCODE){throw 'queue'}
node game/build-tech-targets.mjs "$w/queue.json" "$out/facts.json" '--casc=C:/Apps/StarCraft II' --battle-facts --trace-requirements --race=Synd --race=GDI --profile-fixture=GDI *> "$w/export.log"
Get-Content "$w/export.log" -Tail 6
if($LASTEXITCODE){throw 'export'}
$env:VISE_TRACE_EXPANSION='1';$env:VISE_TRACE_PRODUCTION='1'
& $tsx sim/runtime-map.ts --production-campaign "$out/facts.json" "$out/Synd.json" --race=Synd *> "$w/prod.log"
Get-Content "$w/prod.log"|Select-String 'passed|unresolved|Error'
if(!(Test-Path "$out/Synd.json")){throw 'campaign'}
node sim/production-checkpoints.mjs "$out/check.json" "--catalog=$out/facts.json" --target=GDIOrca "$out/Synd.json"
$targets=@('--target=GDIOrca') + @(node -e 'let a=require(process.argv[1]);for(let r of ["Terr","Zerg","Prot"])for(let t of a[r].types)if(t.combat?.flies&&t.battle&&!t.structure)console.log("--target="+r+"/"+t.id)' "$pr/profiles.json")
$files=(Get-Content "$pr/worth-roster.json" -Raw|ConvertFrom-Json).rows.file
node sim/production-checkpoints.mjs "$out/panel.json" "--catalog=$pr/profiles.json" @targets @files
```

Для сравнения stock.json использовать checkTargetPanel из sim/production-checkpoints.mjs с rows отчёта Synd.json, facts.Synd из копии и массивом целей. Первую цель GDIOrca разрешить через resolveAirTarget по facts.json, остальные по селекторам panel.rows[0].additionalTargets через resolveAirTarget по profiles.json. Сравнить с check.json и проверить отсутствие изменений исходных приказов.
