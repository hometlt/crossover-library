# Интервал исследований в Production600, 14.12.2026

Владелец crossover-library. [Контроль при 5 с](SUPPLY_WINDOW.md) · [Каталог](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-window/facts.json>) · [211 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/tests.log>) · [Манифест](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/study-cadence-release/manifest.json>).

## Причина задержки

Параметр --study-period=3 или 5 управляет пересмотром одного выбранного исследования. По умолчанию 5 с для совместимости с прежними отчётами. Полный контроллер в игре сравнивает несколько улучшений. При VISE_TRACE_PRODUCTION=1 массив studyReviews фиксирует бюджет на пересмотре до выполнения экономики, после появления подходящего бойца и до начала исследования. Решение build означает попытку вызвать TechDo. Готовность здания проверяется по events. Пятисекундные снимки dispatch сохраняют прежний интервал. Проверка отчёта сверяет шаг между ветками, метаданными и фракциями, а также время начала исследования. Старые отчёты без шага читаются с периодом 5 с.

[Dragon, шаг 3](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/Dragon3.json>) и [шаг 5](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/Dragon5.json>). При 3 с резерв 75 газа выставлялся на 402 с. На 405 и 408 с производители были заняты, резерв сбрасывался. На 408 с при бюджете 505/51 оставалось две секунды до готовности Flamespitter у производителя 41. На 410 с тот же производитель получал заказ DragonHunter за 50 газа. На 420 с осталось 25 газа. Лаборатория готова на 504 с, исследование занимает 105 с. При 5 с пересмотр приходился на 410 с, резерв сохранял газ и на 420 с лаборатория оплачивалась.

В Army.galaxy поиск производителя для резерва учитывает ближайшие 3 секунды, если доступно не менее двух третей цены в газе. Проверяются готовность здания, единственный заказ с известным остатком и требования конкретного рецепта. При выдаче приказов окно равно нулю. Сохранены ограничения по военному приоритету, числу бойцов и недавнему притоку газа.

## Результат

[Новая ветка Dragon](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/three/Dragon.json>). Резерв срабатывает уже на 399 с и снова на 408 с. На 410 с заказан Flamespitter, на 420 с есть 75 газа. Лаборатория готова на 483 с, исследование завершено на 588 с вместо 609 с, готово 55 бойцов вместо 56, из них по 9 могут атаковать воздух. При шаге 5 с прежний срок 590 с сохранился. У Scrin на 3 с сроки 535 и 598 с, на 5 с 540 и 600 с. Снижение с 24 до 21 бойца на земле воспроизведено ещё до изменения резерва. Сборка из 74 входов воспроизводит 59 файлов пакетов и оба отчёта о партиях. SHA-256 набора eda40c33fc8a993bdaa78391c21508fe1b2fdc72189974dac919f3925e78cf8d.

## Проверка всей очереди на шаге 3 с

[Первый прогон](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/three/panel.json>) · [Сравнение с предыдущими данными](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/comparison.json>). Старая логика с параметризованным интервалом воспроизвела все поля восьми прежних веток Dragon и Scrin после исключения нового шага и трассы. По остальным фракциям comparison.json одновременно меняет период и версию ИИ. Отдельно повторены [UPLL](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/UPLL3.json>) и [GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/GDI3.json>) без изменения резерва на шаге 3 с. Все поля строк совпадают с первым прогоном. У UPLL в воздухе на шаге 3 с к 600 с 34 бойца ПВО из 54, на прежнем шаге 39 из 56.

Первый прогон прошли 20 из 21 пар. У GDI против воздуха на 294 с было 135 минералов из 150 для лаборатории. Между пересмотрами начался выпуск рабочего за 100 минералов. Лаборатория готова только на 552 с, исследование не начато. В установке с развёртываемым двором, одной базой, как минимум четырьмя бойцами и готовым производителем новая функция TechStudyReview позволяет один раз отложить найм рабочих на три секунды. Проверяются газ, доступность команды и прогноз минералов по фактическому доходу. Восстановление рабочих с нуля и приоритет армии сохраняются. В тактике Upgrades выбор лаборатории остаётся за ug_BuildChoice. В стенде передаётся единственная выбранная лаборатория. При повторе GDI платит за здание на 297 с, получает его на 334 с и заканчивает GDITiberiumFieldSuits на 381 с. К 600 с 26 бойцов, из них 21 с ПВО. Без исследования было 31 и 23.

У Scrin на земле аванпост готов на 555 с, но к 720 с вторая база отсутствовала. [Вариант удержания минералов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/fund-Scrin3.json>) не помог и исключён. При активной точке расширения и назначенном аванпосте EcoStep теперь проверяет расширение перед дополнительным газом. Приоритет первого экстрактора и снабжения сохранён. На 624 с двор получает заказ ScrinExtractor, на 664 с размещает, на 666 с база готова. К 720 с те же 34 бойца, один газовый объект вместо двух. [Продление до 900 с](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/extension-Scrin.json>) совпало по хешу Galaxy, всем полям основного результата за 600 с и срезам 660 и 720 с. К 780 с в обеих ветках уже два газовых объекта. На земле суммарно добыто 948 газа на 780 с и 1416 на 900 с. По отдельным источникам добыча не измерялась. Для повторения диагностики в копии итогового source заменить только границу цикла second <= 720 на second <= 900 и имя expansion720 на diagnostic900 в sim/runtime-map.ts. Выполнить команду для Scrin с теми же переменными трассировки. Диагностика в основной зачёт не входит.

## Сборка для Runtime

[Манифест study-review-release](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/study-review-release/manifest.json>) · [212 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/review-tests.log>). SHA-256 набора b76ae57dfa5c82d9d3a3fa8ac97d39cd95daa8557be1db976ea1a247018b90ae. Сверены все 74 входа, 59 файлов пакетов, batches.json и completion.json. Проверка Galaxy по 42 файлам сборки и 114 файлам библиотек дала 0 замечаний. Пакеты не установлены. Для воспроизведения итогового варианта в команде ниже заменить study-cadence-release на study-review-release, использовать свободную папку вывода. Для шага 5 изменить --study-period. Временные данные задачи в C:/Temp/crossover-library/study-cadence.

## Итоговый прогон

[Production600](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/review/panel.json>) · [Вторые базы](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/review/yards.json>) · [Сравнение с первым прогоном на 3 с](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/review-comparison.json>) · [Проверка сравнения](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/study-cadence/verify-review.mjs>).

Все 21 пары прошли. В 42 мирах сверены производство, экономика и одно исследование на ветку. В 399 из 399 оценок улучшилась доля ответа на доступные воздушные цели. Это 19 оценок двух составов каждой фракции, без моделирования боёв с каждой целью. От предыдущего прогона на 3 с отличаются три строки из 42, обе ветки Scrin и GDI против воздуха. У остальных 39 полностью совпали записи строк. Для игры остаются открыты автономные матчи, полный контроллер технологий и проверка эффективности улучшений. Этап Hard не начат.

| Фракция | Исследование, земля / воздух, с | Вторая база, земля / воздух, с | Бойцов на 600 с, земля / воздух | Из них ПВО, земля / воздух |
|---|---:|---:|---:|---:|
| Nod | 481 / 451 | 672 / 611 | 35 / 32 | 12 / 24 |
| GDI | 435 / 381 | 645 / 653 | 28 / 26 | 8 / 21 |
| Scrin | 535 / 598 | 666 / 652 | 21 / 15 | 1 / 7 |
| Dragon | 465 / 588 | — | 52 / 55 | 0 / 9 |

## Повтор

В PowerShell из tools/ai с окружением [JOINT_AIR](JOINT_AIR.md). Для контрольной версии взять source из study-window-release в отдельную папку задачи и скопировать в её sim только runtime-map.ts и ProductionAccess.galaxy из study-cadence-release. Исходный каталог сохранён для сравнения. В нём графы charge-release и временные исправления Synd и Hyperwar. SC2 не запускался.

```powershell
$base='C:/Projects/ModKit/.temp/Owners/crossover-library/retained'
$ai="$base/yard-release/study-cadence-release/source"
$facts="$base/supply-window/facts.json"
$w='C:/Temp/crossover-library/study-cadence/repeat'
$out="$w/results"
$env:TEMP=$env:TMP=$w
$phase='UED,UPLL,Gen,Orc,Scrin,Nod,GDI,Dragon,Keir,Undead,TerU,PrTD,ZHBR,Xayi,Synd,BWTe,BWPr,BWZe,Luxoria,Human,NightElf'.Split(',')
Set-Location $ai
$env:VISE_TRACE_PRODUCTION='1';$env:VISE_TRACE_EXPANSION='1'
$folder="$out/three";$logs="$w/three"
New-Item -ItemType Directory $folder,$logs -ErrorAction Stop|Out-Null
$phase=@('Dragon','Scrin','Gen','Orc','UED','UPLL')+@($phase|Where-Object {$_ -notin 'Dragon','Scrin','Gen','Orc','UED','UPLL'})
$phase|ForEach-Object -Parallel {
 Set-Location $using:ai;$r=$_;$log="$using:logs/$r.log"
 & $using:tsx sim/runtime-map.ts --production-campaign $using:facts "$using:folder/$r.json" "--race=$r" --study-period=3 *> $log
 "$r $LASTEXITCODE $(Get-Date -Format T)"
 if(!(Test-Path "$using:folder/$r.json")){Get-Content $log -Tail 8}
} -ThrottleLimit 6
$targets=@('--target=GDIOrca') + @(node -e 'let a=require(process.argv[1]);for(let r of ["Terr","Zerg","Prot"])for(let t of a[r].types)if(t.combat?.flies&&t.battle&&!t.structure)console.log("--target="+r+"/"+t.id)' $facts)
if($targets.Count -ne 19){throw "Unexpected target roster"}
$files=@($phase|ForEach-Object {"$folder/$_.json"})
node sim/production-checkpoints.mjs "$folder/panel.json" "--catalog=$facts" "--roster=$($phase -join ',')" @targets @files
"panel $LASTEXITCODE"
$yards=@('Nod','GDI','Scrin'|ForEach-Object {"$folder/$_.json"})
node sim/production-checkpoints.mjs "$folder/yards.json" "--catalog=$facts" --roster=Nod,GDI,Scrin --require-yard-expansion @targets @yards
"yards $LASTEXITCODE"

```
