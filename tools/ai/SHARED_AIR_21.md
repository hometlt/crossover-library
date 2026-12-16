# Общая проверка ПВО 21 фракции

12.12.2026 · crossover-library · WASM для приказов Galaxy, расчёт боя в sim/air-raid-outcome.mts. Сохранены [строительство](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/shared21/static.json>), [приказы и бюджет](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/shared21/mobile.json>), [резерв](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/shared21/reserve.json>), [исходный бой](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/shared21/outcome.json>) и [повтор с предупреждением](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/shared21/warning.json>).

Во всех 21 случаях прошла проверка приказа на статическую оборону при подготовленных технологиях. У готовых мобильных защитников 19 зачётов, для BWPr и BWZe недостаёт моделируемой атаки. Например, у DragoonSCBW эффект CEffectUserData. Для Keir отдельно прошла проверка расхода зарядов производства. У Nod приказ размещения NodMissileTurret от узла имеет нулевое время в каталоге. Срок подготовки не установлен, совместный бюджет остаётся открытым.

## Три Banshee против главного здания

Одни и те же приказы проверяются в трёх независимых вариантах — один мобильный заказ, статическая защита или распределение заказов по производителям. Время готовности сдвинуто на 0, 15, 30 и 60 секунд, максимум до начала боя. Количество, стоимость и позиции сохранены. Это оценка чувствительности к сроку готовности. Реальная разведка, самостоятельное развитие и дополнительные заказы за время предупреждения здесь не проверяются.

Плюс означает, что хотя бы в одном варианте база выжила, защитники нанесли урон и уничтожили минимум одного атакующего сверх контроля. Минус означает проигрыш по критерию во всех трёх вариантах. Вопрос означает отсутствие зачёта при неполных данных хотя бы одного варианта. Исходная оценка сценария сохранена отдельно и по-прежнему возвращает код 1 при незачтённых фракциях.

| Фракция | 0 с | 15 с | 30 с | 60 с |
|---|---|---|---|---|
| UED | − | + | + | + |
| UPLL | − | + | + | + |
| TerU | + | + | + | + |
| PrTD | − | ? | ? | ? |
| ZHBR | − | + | + | + |
| Dragon | + | + | + | + |
| Keir | ? | + | + | + |
| Gen | − | + | + | + |
| Xayi | − | + | + | + |
| Luxoria | ? | ? | ? | + |
| Synd | − | − | − | − |
| Nod | ? | ? | + | + |
| GDI | ? | + | + | + |
| Scrin | − | − | − | − |
| Human | − | − | − | − |
| NightElf | − | − | − | ? |
| Orc | − | − | − | − |
| Undead | ? | ? | ? | ? |
| BWTe | ? | ? | ? | ? |
| BWPr | − | − | + | + |
| BWZe | ? | ? | + | + |
| Всего зачётов | 2 | 9 | 12 | 13 |

Повтор с нулём воспроизвёл статусы исходных вариантов. Все поля исходного отчёта по каждой фракции совпали после исключения добавленного warningControl. Пройдено 150 тестов Node. Отдельный автономный Production600 пока требует строительного двора. Его результаты на другие способы строительства не переносить.

## Следующие проверки

- Для Human и Orc даже за 60 с распределённый выпуск уничтожил только одну цель и база погибла. Проверить набор доступных альтернатив и суммарный урон, затем Synd и Scrin. У NightElf не разрешено оружие etrp, у Undead отсутствуют параметры Ucrl. Проверить модель до выводов о балансе.
- Разделить способ старта, строительства и экспансии и общую проверку выпуска, исследований, резервов и снабжения. Сценарий должен принимать обычного рабочего, расходуемого строителя, личинку, производство с зарядом и развёртывание MCV через данные профиля и каталога.
- В RTSAircraft.SC2Mod/Base.SC2Data/GameData/Air.xml уже есть RTSAirplaneAutoLand → RTSAirplaneRetreat. Проверить, что общие приказы не перебивают возврат, посадку и пополнение, а готовый самолёт возвращается в группу. В данных Nod Banshee, Vertigo, GDI Orca и Firehawk найдены варианты ReloadWhileLanded. У Scrin Stormrider наличие AutoLand само по себе не доказывает расход боезапаса. Это задачи проверки, игровой прогон не проводился.

## Повтор из tools/ai

Использован сохранённый каталог, фильтр исключает Esch и LuxoriaCoop. Запускать по очереди, при незачёте проверять наличие полного отчёта перед следующей командой.

```powershell
$r21='C:/Temp/crossover-library/shared21/repeat'
New-Item -ItemType Directory $r21
$env:TEMP=$env:TMP=$r21
$env:MULTIVERSE_KERNEL_WASM='C:/Projects/ModKit/multiverse/runtime/provider/dist/kernel.wasm'
$tsx='C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD'
$facts='C:/MKTEMP/viseai-economy600-20261212/tech-catalog.json'
$phase='UED','UPLL','TerU','PrTD','ZHBR','Dragon','Keir','Gen','Xayi','Synd','BWTe','BWPr','BWZe','Luxoria','Human','NightElf','Orc','Undead','Nod','GDI','Scrin'
$scope=$phase | ForEach-Object { '--race='+$_ }
$static="$r21/static.json"
$mobile="$r21/mobile.json"
$reserve="$r21/reserve.json"
& $tsx sim/runtime-static-air-defence.mts $facts $static --approach --air-memory --air-guards @scope
& $tsx sim/runtime-army-mix.mts $facts $mobile --ready-tech --dispatch --air-lifecycle --warp-lifecycle "--shared-static=$static" @scope
& $tsx sim/runtime-static-air-defence.mts $facts $reserve --approach --air-memory --air-guards "--retained-mobile=$mobile" @scope
& $tsx sim/air-raid-outcome.mts $facts $mobile $static "$r21/warning.json" "--retained=$reserve" @scope
```
