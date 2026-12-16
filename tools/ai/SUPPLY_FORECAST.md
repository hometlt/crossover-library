# Economy600 и задержки снабжения, 14.12.2026

Владелец crossover-library. Тихий сценарий использует EcoStep и производственную часть ArmyStep. Вызовы приказов армии, разведчиков, наблюдателей и расчистки удаляются из графа кампаний стенда. Их нет и в графе Production600. Проверки условий рецептов подключаются в технологических сценариях. У UPLL и Human граф сократился с 522 до 467 функций при лимите 512.

Economy600 прошли 21 из 21. У каждой фракции к 600 с две активные площадки с готовой базой, добыт газ. За 60 интервалов у Undead набралось 19 с задержки найма по снабжению (6, 3, 9 и 1 с в интервалах, заканчивающихся на 70, 80, 390 и 400 с), у остальных 20 фракций — 0 с. Последний интервал у всех без задержки. Сверены SHA-256 каталога, стенда, ядра WASM и графы зависимостей. [Сводка экономики с исходными отчётами](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/economy-roster.json>).

Общий Production600 на `economy-validated-release` дал 21 из 21 пары и 399 из 399 оценок состава против авиации. Вторые базы у Nod, GDI и Scrin готовы в обеих ветках. Относительно air-gas совпали 35 из 42 веток после исключения новых счётчиков и идентификатора графа. Все семь отличий в воздушных ветках. UPLL добавил одного бойца ПВО. Orc потерял одного бойца ПВО, Human одного наземного бойца. У остальных изменившихся фракций итоговая численность бойцов и ПВО совпала. Сроки выбранного исследования сохранились во всех семи ветках. [Панель 21 пары](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/completed/panel.json>) · [Сравнение с air-gas](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/comparison.json>).

## Nod, GDI и Scrin

Обе ветки каждой из трёх фракций прошли Production600 при проверке исследования раз в три секунды. Подтверждены 57 сравнений ответа на авиацию и шесть готовых вторых баз к 720 с. Nod получил вторые базы на 672 и 611 с, GDI на 645 и 653 с, Scrin на 666 и 652 с. [Сводка с командами подготовки, оплаты и размещения](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/tiberium-verified.json>).

В наземной ветке Scrin лимит 62 заполнен с 561 по 585 с. Между 576 и 586 с в десяти секундах отмечено 25 проходов производителей с задержкой. На 555 с началось накопление 400 минералов на вторую базу, а суммарный прогноз на очереди оставался на двух единицах снабжения. На 580 с прогноз вырос до пяти. Это случай для проверки прогноза и конкуренции за двор. [Хронология Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/completed/Scrin.json>).

Эксперимент с дополнительным запасом снабжения перед оплатой базы сохранил число бойцов, ПВО, задержки, сроки исследования и готовности базы во всех шести ветках. У Scrin в наземной ветке сохранились 25 задержек. Правка осталась в экспериментальной копии, C:/Temp/crossover-library/supply-forecast/yard-supply-pilot. [Повтор Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/yard-pilot-Nod.json>) · [Повтор GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/yard-pilot-GDI.json>) · [Повтор Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/yard-pilot-Scrin.json>).

213 тестов Node прошли. Тест контроллера Upgrades проверил выбор из двух доступных исследований на подстановках. При 100 газа контроллер выбирает исследование с большей пользой для состава, при 50 газа выбирает доступную команду. [Отчёт тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/completed-tests.log>).

Сборка `economy-validated-release` прошла статическую проверку Galaxy. Повтор из 74 сохранённых входов воспроизвёл 59 файлов пакетов и результаты проверки оплаты и завершения партий. SHA-256 набора пакетов `7ab75e455b8ce167d64f8e13f4dd056f7b1895349d441e478e1a699c0701556d`. [Манифест Runtime](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/economy-validated-release/manifest.json>).

## Раздельные очереди исследований

Порт WASM хранит факт оплаты по игроку и улучшению, а время занятости по лаборатории. Контроль GDI использует `GDITiberiumFieldSuits` и `GDIArmourPiercingAmmo`. Контроль Nod использует `NodLightWeaponsLevel1` и `NodInfantryArmorsLevel1`. Контроль Scrin использует `ScrinGroundWeaponsLevel1` и `ScrinLightArmorsLevel1`. Во всех тестах проверены два одновременных исследования за 100/100 каждое, отказ повторного заказа и независимость второго игрока. Лаборатории освобождаются на заданном цикле, оплаченная технология учитывается после завершения. Для Nod отдельно проверен отказ второго улучшения на занятой лаборатории в присутствии свободной лаборатории того же типа. Контроллер Upgrades здесь ещё не выбирает между двумя командами автономно. [GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/research-gdi.json>) · [Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/research-Nod-busy.json>) · [Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/research-Scrin.json>).

После замены порта результаты обеих веток [GDI в Production600](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/research-compat-GDI.json>) и [Human в Economy600](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/research-quiet-Human.json>) совпали по всем строкам с итоговым контролем. Полная панель 21 фракции относится к снимку `economy-validated-release`. Исходники нового порта и повтора находятся в sim/SimProduction.galaxy и sim/runtime-map.ts.

После включения раздельных очередей снова прошли все 213 тестов Node. [Журнал тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/research-tests.log>).

### Выбор исследовательским контроллером под WASM

Режим `--ranked` исполняет `libCCAI_ug_Player` из `tactics/Upgrades.galaxy`. Стенд подаёт идентификаторы затронутых юнитов из каталога, выставляет два доступных исследования и создаёт лаборатории и армию. Порт записывает реальные списания и занятость очередей. Для прохождения лимита проекции стенд берёт достижимые функции через анализатор ModKit. В проверке Nod исходный набор содержал 516 функций Galaxy, из которых проекции потребовались 196.

| Фракция | Первый заказ по составу | Второй заказ |
|---|---|---|
| Nod | Avatar выбирает улучшение лёгкого вооружения, Black Hand выбирает броню пехоты | Та же лаборатория принимает заказ после освобождения |
| GDI | Grenadier выбирает защитные костюмы, APC выбирает бронебойные боеприпасы | Другая лаборатория принимает заказ через три секунды |
| Scrin | Annihilator выбирает наземное вооружение | Та же лаборатория затем принимает улучшение лёгкой брони |

В каждом случае в армии есть юнит, которому полезны оба исследования. Для обратного выбора Scrin в этой паре требуется проверка юнитов поддержки. В проекции нет вооружённого бойца, которому полезна лёгкая броня, но бесполезно наземное вооружение. Стартовые лаборатории и армия заданы сценарием. Применение характеристик улучшений в бою и выбор нескольких исследований при самостоятельной постройке лабораторий остаются открыты. [Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/ranked-timing-Nod.json>) · [GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/ranked-timing-GDI.json>) · [Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/ranked-timing-Scrin.json>).

После подключения проекции результаты [обеих веток GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/ranked-control-production.json>) и [тихого сценария Human](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/ranked-control-economy.json>) совпали с контролем по всем строкам. [213 тестов Node](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/ranked-tests.log>).

### Исследования при самостоятельном развитии

В `--production-campaign --ranked-research` контроллер Upgrades действует в обычном мире Production600 с исходной экономикой фракции. Лаборатории и бойцы появляются из приказов ИИ. Оплаченные исследования учитываются в балансе наряду с производством и строительством. Суммы сошлись во всех шести ветках проверки. Длительный срез исследования продолжается отдельно от зачёта на 600 с.

| Фракция и ветка | Первое улучшение, старт → готовность | Второе улучшение, старт → готовность по таймеру | Вторая база |
|---|---:|---:|---:|
| Nod, земля | Броня пехоты, 420 → 580 с | Лёгкое вооружение, 618 → 778 с | 628 с |
| Nod, воздух | Броня пехоты, 291 → 451 с | Лёгкое вооружение, 570 → 730 с | 611 с |
| GDI, земля | Защитные костюмы, 390 → 435 с | Бронебойные боеприпасы, 660 → 705 с | 645 с |
| GDI, воздух | Защитные костюмы, 372 → 417 с | К 720 с отсутствует | 651 с |
| Scrin, земля | К 720 с лаборатория отсутствует | К 720 с отсутствует | 709 с |
| Scrin, воздух | Наземное вооружение, 438 → 598 с | Лёгкая броня, 621 → 781 с | 652 с |

В этой проверке Nod и GDI прошли обе ветки. Scrin не прошёл пару из-за наземного исследования. В упрощённом контроллере наземный Scrin оплатил Stasis Chamber на 333 с, получил на 375 с и завершил исследование на 535 с. В автономном варианте на 353 с был оплачен второй Portal, за ним Reactor и Warp Sphere. К 600 с стало 23 бойца вместо 21, но улучшение отсутствовало. Для определения причины добавлена трасса сроков повторной попытки лаборатории и бюджета исследований.

[Nod до 720 с](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/autonomous-ranked-Nod.json>) · [GDI до 720 с](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/autonomous-ranked-GDI.json>) · [Scrin до 720 с](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/autonomous-ranked-Scrin.json>).

На отдельном срезе 840 с у Nod и GDI обе ветки завершили оба исследования. Вторая работа GDI против воздуха началась на 792 с и завершилась на 837 с. К 840 с у Nod 67 и 51 бойцов, у GDI 43 и 48 в наземной и воздушной ветках соответственно. [Nod до 840 с](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/autonomous-portfolio-Nod.json>) · [GDI до 840 с](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/autonomous-portfolio-GDI.json>).

Продление Scrin выявило лишнее ограничение проверяющего скрипта. Он требовал для любой дворовой постройки идентификатор исходного двора, хотя после появления второй базы готовое здание может происходить от второго двора. Проверка теперь сверяет производителя с фактической записью двора, его рецептом, длительностью подготовки и временем размещения. Обычные строки [Production600 у Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/autonomous-single-Nod.json>) совпали с контролем.

### Повтор заказа лаборатории у двора

Наземный Scrin впервые пытался заказать Stasis Chamber на 309 с, пока двор готовил Reactor. Обычная задержка повторной попытки на 60 с оставила окно для Portal, затем ситуация повторилась. Исследований не было до 840 с. В Upgrades ожидание подготовки или размещения другого здания при единственной базе теперь переносит проверку на три секунды. Когда свободный двор отклоняет приказ, сохраняется обычная задержка. [Контроль до 840 с](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/autonomous-trace-v2-Scrin.json>) · [214 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/first-lab-tests.log>).

С правкой наземный Scrin оплатил Stasis Chamber на 333 с, получил на 375 с, завершил наземное вооружение на 535 с и лёгкую броню на 697 с. Вторая база готова на 666 с вместо 709 с. К 600 с выпущено 20 бойцов вместо 23. Воздушная ветка сохранила 15 бойцов, включая семь с ПВО, и сроки обоих улучшений. Зачтены обе ветки RankedProduction600. [Повтор с исправлением](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/autonomous-first-lab-retry-Scrin.json>).

На том же коде Nod и GDI повторили прежний выпуск, исследования и экспансию во всех четырёх ветках. У всех трёх фракций подтверждены шесть вторых баз к 720 с, сходящийся баланс к 600 с и двенадцать завершённых исследований к 840 с. Остальные 18 фракций проверяются тем же сценарием. [Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/first-lab-retry-Nod.json>) · [GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/first-lab-retry-GDI.json>).

Набор `ranked-research-release` с исправлением Upgrades воспроизведён из 74 входов. Сверены 59 файлов пакетов и результаты повтора выпуска партий. SHA-256 набора `eb5cbe08efe84b58155d3dbbf9b484c80bb893836e84af2695fbf06eedd28d49`. [Манифест для Runtime](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/ranked-research-release/manifest.json>).

В установленном моде через ModKit `data.entities` проверены все шесть исследований. У наземного вооружения Scrin 92 конкретных записи `EffectArray`, у лёгкой брони 18. Среди них прибавка 1 к урону Gun Walker и прибавка 1 к броне Buzzers. У брони Nod и обоих улучшений GDI изменения заданы в `EffectArrayTemplate`. У лёгкого вооружения Nod есть 11 конкретных записей и 12 шаблонов. Эти данные задают ожидаемые изменения для боевого сценария до и после исследования. Исполнение этих изменений в бою ещё предстоит подтвердить. Повтор выгрузки через research-effects-audit.mts из папки задачи C:/Temp/crossover-library/supply-forecast. Скрипт принимает корень ModKit, корень игры, рабочую папку и путь свежего отчёта. [Выгрузка каталога с источниками полей](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/research-effects-verified.json>).

### Первый удар после изменения боевых данных

Для ScrinDisintegrator проверены две конкретные операции каталога. `ScrinGroundWeaponsLevel1` добавляет 1 к `Effect,ScrinDisintegratorWeapon@Damage,Amount`, `ScrinLightArmorsLevel1` добавляет 1 к `Unit,ScrinDisintegrator,LifeArmor`. В изолированном сценарии очередная операция применяется к входным данным до сборки боевой программы. Стенд сверяет, что в UVD меняется только `amount` или `armor` соответственно, а затем запускает существующую боевую программу Runtime под WASM.

В обоих положениях игроков первый удар Disintegrator по Marine вырос с 4 до 5 с улучшением оружия, а первый удар Marine по Disintegrator снизился с 6 до 5 с улучшением брони. Проверены точное значение Q32.32, момент первого попадания, отсутствие изменения урона противоположной стороны и повтор после восстановления снимка. Сценарий проверяет боевую программу с уже применённым изменением. Передача завершённого исследования из очереди в боевое состояние текущего матча остаётся открытой. [Четыре контроля](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/scrin-combat-research.json>) · [Скрипт повтора](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/scrin-combat-research.mts>).

Свежая сборка сценария из установленного каталога воспроизвела весь JSON отчёта. [Независимый повтор](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/scrin-combat-research-repeat.json>).

В боевой программе Amphion проверены изменения в рамках одной сессии. Сценарий создаёт две пары Disintegrator и Marine. После первого обмена ударами он выставляет два исследования одному владельцу штатной командой `mv.player.unlockTech`. При последующих попаданиях боевой код читает состояние `mv.player.techUnlocked`. У выбранного игрока исходящий урон меняется с 4 до 5, входящий с 6 до 5. Второй Disintegrator сохраняет оба прежних значения. Проверены обе расстановки владельцев, сохранение и восстановление перед открытием технологий. Отдельно проверено совпадение прямого вызова и вызова через сборщик Amphion. Оплата и завершение из очереди ИИ по-прежнему проверяются в RankedProduction600. Остаётся передать это завершение в состояние боя без вызова со стороны теста. [Боевой отчёт](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/scrin-live-research-amphion.json>) · [Сценарий повтора](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/scrin-live-research.mts>).

В боевой серии прошли 13 тестов, включая новый контроль смены технологии на уже созданных юнитах и повтор в Chrome. Использован установленный Chrome через `MULTIVERSE_BROWSER_EXECUTABLE`, поскольку Chromium Playwright отсутствовал. [Журнал тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/live-research-combat-tests.log>).

### Оплата и завершение исследования в боевой сессии

Владелец SC2 Runtime добавил очередь исследований поверх обычного состояния Runtime. Amphion соединяет её с боевой программой. Заказ оплачивается из ресурсов владельца, запоминается до срока завершения и освобождает лабораторию при открытии технологии в `player.tech`. Штатная очередь выпуска продолжает создавать юнитов. Исследование отклоняется, если лаборатория уже занята выпуском. Потеря лаборатории отменяет исследование без возврата ресурсов в текущем сценарии.

Отдельная проверка Scrin использует две команды из отчёта ViseAI, каждую за 100/100 и 2560 циклов. Она проверяет недостаток средств, дублирующий заказ, занятую лабораторию, потерю лаборатории, точный цикл готовности и повтор после восстановления снимка с оплаченной работой. После двух завершений у Disintegrator владельца сохраняются прибавки к урону и броне. У другого игрока значения остаются исходными. В тесте команды передаёт стенд. Привязка к `OrderResearchRecipe` в живом Galaxy и проверка того, что выпуск не занимает лабораторию после начала исследования, остаются открыты. [Очередь и боевой отчёт](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/scrin-queued-research-proof.json>) · [Сценарий повтора](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/scrin-queued-research.mts>).

После подключения очереди Amphion прошли 14 регрессионных тестов Runtime, включая обычный выпуск с отменой и возвратом ресурсов и проверки боя с повтором в Chrome. [Журнал](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/queued-research-regressions.log>).

```powershell
$proof='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast'
& $tsx "$proof/scrin-combat-research.mts" $env:MODKIT_ROOT $env:MODKITX_SC2_ROOT "$w/scrin-combat" $env:MULTIVERSE_KERNEL_WASM "$w/scrin-combat.json"
& $tsx "$proof/scrin-live-research.mts" $env:MODKIT_ROOT $env:MODKITX_SC2_ROOT "$w/scrin-combat" $env:MULTIVERSE_KERNEL_WASM "$w/scrin-live-research.json"
& $tsx "$proof/scrin-queued-research.mts" $env:MODKIT_ROOT $env:MODKITX_SC2_ROOT "$w/scrin-combat" $env:MULTIVERSE_KERNEL_WASM "$w/scrin-queued-research.json" "$proof/autonomous-first-lab-retry-Scrin.json"
```


### Приказ исследования через Galaxy

В WASM исполнены два приказа Scrin через `AbilityCommand → Order → UnitIssueOrder` с режимом Replace. Проекция использует тот же адаптер выпуска, что и другие сценарии SC2 Runtime. Путь исследования активируется только для явно переданных команд с привязкой к технологии. `UnitQueueGetProperty(Used)` возвращает 1 во время исследования, `TechTreeUpgradeCount` различает оплаченный заказ и готовую технологию. Выпуск и исследование блокируют друг друга, лишних списаний нет. Проверены отмена при потере лаборатории, обе расстановки игроков и повтор из снимка. За два исследования списано по 100 минералов и 100 газа, каждое завершилось через 2560 циклов. Прибавки к урону и броне применились только у оплатившего игрока.

Galaxy-фикстура использует команды из автономного отчёта Scrin. Полный `libCCAI_ug_Player → OrderResearchRecipe` пока исполнен только в автономном стенде. В Amphion ещё предстоит подключить этот вызов и передачу каталожных модификаторов для остальных исследований.

[Отчёт WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/scrin-galaxy-research-proof.json>) · [Сценарий](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/scrin-galaxy-research.mts>).

После подготовки `variants.json` командой `scrin-combat-research.mts` из предыдущего блока повторить на свободном пути.

```powershell
& $tsx "$proof/scrin-galaxy-research.mts" $env:MODKIT_ROOT $env:MODKITX_SC2_ROOT "$w/scrin-combat" $env:MULTIVERSE_KERNEL_WASM "$w/scrin-galaxy-research.json" "$proof/autonomous-first-lab-retry-Scrin.json"
```

В общей проверке адаптеров прошли 6 из 8 тестов, включая строительство Worm из Xayid Den и снабжение. Два теста выпуска останавливаются на инициализации ядра с `unsupported-behavior-subset`. Подстановка адаптера из HEAD в то же окружение воспроизвела обе ошибки. [Прогон](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/galaxy-research-regressions.log>) · [Контроль с адаптером HEAD](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/galaxy-train-head.log>).

### Штатный OrderResearchRecipe и удаление бойца

В сценарии Scrin под WASM выполняются исходные функции Galaxy `OrderResearchRecipe`, `UnitBy`, `MakeAt`, `MakeFind` и `Give`. Фикстура заполняет индекс двух рецептов из каталожных команд и связывает идентификатор производителя со штатными Runtime-операциями чтения типа, живого юнита и выдачи приказа. Проверены неверный индекс, несовместимый производитель, потеря лаборатории, точный срок завершения и повтор из снимка. Два исследования за 100/100 каждое изменяют урон и броню только у своего игрока. Полный каталог `ReadMakes`, отладочный `Issue` и автономный выбор исследования в общей сессии Amphion ещё требуют интеграции. [Отчёт](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/scrin-order-combat-cleanup.json>).

В том же воспроизведении Runtime возвращал `invalid-reference` при первом цикле после того, как внешний механизм удалял бойца. В боевом индексе оставалась ссылка на удалённого Marine. Владелец боевого цикла теперь проверяет существование бойца и освобождает его слот. Тест проверяет удаление через обычный `mv.entity.destroy`, сокращение числа занятых слотов и повтор в Chrome. [Журнал целевой проверки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/combat-cleanup-focused.log>). [Все 14 проверок боя, очереди выпуска и интеграции источников прошли](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/combat-cleanup-source-regressions.log>).

```powershell
& $tsx "$proof/scrin-order-recipe-combat-cleanup.mts" $env:MODKIT_ROOT $env:MODKITX_SC2_ROOT "$w/scrin-combat" $env:MULTIVERSE_KERNEL_WASM "$w/scrin-order-combat-cleanup.json" "$proof/autonomous-first-lab-retry-Scrin.json"
```

### Цена и срок исследования по каталожной команде

В выгрузке по 21 фракции 744 записи исследований и 462 технологии в разрезе фракций. У 122 технологий несколько форм производителя. У UPLL и UED по три технологии с альтернативными сроками или ценой. Например, UED `UpgradeBeataniumGenerator` в команде Munitions Factory стоит 100/100 и длится 100 с, а команда Tactics Academy задаёт 150/150 и 48 с. Time 72,8 с у варианта UPLL требует привязки к циклам при публикации профиля. Из этих примеров не следует, что скрытая команда доступна в обычном матче. [Выгрузка расхождений](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/ranked-research-command-variants.json>).

Очередь SC2 Runtime берёт экономику из конкретной пары способность и индекс. Статус и право начать исследование общие на технологию и игрока. Контроль UED в двух расстановках подтвердил правильную оплату, разные сроки, привязку к своему производителю и отказ дублирующего приказа. Обе команды поданы стендом с подготовленными условиями, включая скрытый вариант Tactics Academy. Тот же прогон использует исходные `Upgrades.Request` и `Resolve` у Scrin. Первый опрос после заказа подтверждает исследование, повторный не меняет счётчик. Режимы Replace и AddToEnd проходят через общий диспетчер Runtime. Неподдерживаемый режим восстанавливает прежнее состояние. [Отчёт](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/research-command-variants.json>) · [Регрессия привязки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/runtime-queue-combined-bindings.log>).

```powershell
& $tsx "$proof/research-command-variants.mts" $env:MODKIT_ROOT $env:MODKITX_SC2_ROOT "$w/scrin-combat" $env:MULTIVERSE_KERNEL_WASM "$w/research-command-variants.json" "$proof/autonomous-first-lab-retry-Scrin.json" "$base/review-graphs/updated/facts.json"
node "$proof/audit-research-command-variants.cjs" "$base/review-graphs/updated/facts.json" "$w/ranked-research-command-variants.json" @phase
```

### Сборка профиля Amphion из строк каталога

Владелец SC2 Runtime готовит список Galaxy-команд и рецепты очереди одним вызовом из строк, которые разрешил загрузчик ViseAI. При построении используются адреса юнита и технологии из композиции. Одна команда может быть у нескольких производителей, но её цена и срок должны совпасть. Разные команды одного исследования продолжают делить статус технологии. Профиль из каталога проходит через сборщик боевого Amphion. Его WASM-повтор сохранил обе проверки Scrin и две цены и длительности UED. В тесте условия доступны по сценарию. Автономный выбор в полной сессии Amphion ещё требует исполнения графа требований.

```powershell
& $tsx "$proof/amphion-research-profile-expanded.mts" $env:MODKIT_ROOT $env:MODKITX_SC2_ROOT "$w/scrin-combat" $env:MULTIVERSE_KERNEL_WASM "$w/amphion-research-profile-expanded.json" "$proof/autonomous-first-lab-retry-Scrin.json" "$proof/complete-research-facts.json"
```

[Сценарий и результаты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/amphion-research-profile-expanded.json>). На исходной выгрузке собраны профили всех 21 кастомных фракций. Из 744 строк получено 469 команд для 462 технологий в разрезе фракций. В названии некоторых команд и технологий ZHBR есть символ @, профили сохраняют его. В существующем каталожном адаптере теперь сохраняется `Button.Requirements` для `CAbilResearch`. Проверены запись поля и привязка Galaxy. Отдельный WASM-тест чтения на прежнем ядре остановился при инициализации с `unsupported-behavior-subset`. На свежей сборке проход по ссылке требования подтверждён. Исполнение самого графа требований в Amphion пока открыто. [Профили](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/amphion-catalog-profiles-baseline.json>) · [Проверки привязки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/research-profile-and-catalog-bindings.log>).

У UPLL команда `UPLForwardOperatingBaseResearch,Research2` ссылается на `LearnCSVSupplyLineManagement`, отсутствующий в разрешённом каталоге. У всех трёх производителей в выгрузке `card=false`: Headquarters, Forward Operating Base и Manufacturing Facility. Команда стоит 200/200 и длится 175 с, а запись `CSVSupplyLineManagement` содержит ссылки на CSV и CSVDeployed без массива эффектов улучшения. Эти юниты имеют отдельную кнопку активной способности `LotCUPLCSVSupplyLineManagement,Execute` за 150 энергии. Владельцу данных нужно определить, предусмотрена ли покупка этого исследования в текущем дизайне, прежде чем назначать ему условие и кнопку. [Команда исследования](<C:/Apps/StarCraft II/Mods/crossover-allraces/mods/UPL-Data.SC2Mod/Base.SC2Data/GameLotcData/UPL_Buildings.xml:424>) · [Определение улучшения](<C:/Apps/StarCraft II/Mods/crossover-allraces/mods/UPL-Data.SC2Mod/Base.SC2Data/GameLotcData/UPL_Vehicles.xml:7170>) · [Активная способность](<C:/Apps/StarCraft II/Mods/crossover-allraces/mods/UPL-Data.SC2Mod/Base.SC2Data/GameData/AbilData.xml:42>).

Повторная выгрузка ModKit добавила 171 запись исследования без списка затронутых бойцов. У 21 кастомной фракции теперь 915 строк, 606 разных команд и 596 технологий в разрезе фракций. Все 21 профиль очереди скомпилированы в UVB. Сравнение выгрузок по 24 расам подтвердило совпадение всех остальных данных и прежних строк исследований. В отборе исследований для армейского состава сохраняется проверка применимости к его юнитам. [Расширенные данные](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/complete-research-facts.json>) · [Проверка команд и компиляции](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/amphion-catalog-profiles-compiled.json>). [11 тестов технологий](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/complete-research-technology-test.log>).

Повтор экспорта и проверки профилей из `tools/ai`. Очередь подготовлена на той же рабочей копии модов, что и автономный прогон.

```powershell
$scope=$phase | ForEach-Object { "--race=$_" }
$queue='C:/Temp/crossover-library/review-graphs/updated/queue.json'
node game/build-tech-targets.mjs $queue "$w/complete-research-facts.json" '--casc=C:/Apps/StarCraft II' --battle-facts --trace-requirements --race=Terr --race=Prot --race=Zerg @scope --profile-fixture=UED --profile-fixture=Dragon --profile-fixture=Nod --profile-fixture=GDI --profile-fixture=Scrin
& $tsx "$proof/check-amphion-research-catalog.mts" $env:MODKIT_ROOT "$w/complete-research-facts.json" "$w/amphion-catalog-profiles-compiled.json" @phase
```

Трасса чтения требований локализовала отказы старых WASM-сборок. Провайдер отклоняет состав даже для существующего поиска страницы каталога. Сборка S173 принимает этот поиск, но отклоняет `string.token-at`. Поиск поля в данных UVD прошёл на тех же ядрах. При проверке графов всех 21 фракции найден один отсутствующий корень UPLL и ни одной оборванной вложенной ссылки. [Узлы графов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/complete-research-requirement-closure.json>) · [Трасса S173](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/catalog-research-wasm-s173.log>).

Свежий Rust/WASM успешно исполнил чтение `Button.Requirements` по исходному вызову Galaxy и контроль разбора пути `InfoArray[Research2]`. Повтор Scrin и UED дал те же результаты оплаты, длительности, владельца и боя в обеих расстановках. Артефакт собран из рабочего дерева Runtime на базе `b67771a23a280ae6b96bb94ef197b3539b2f2312` с локальными изменениями исходников. SHA-256 WASM `71650d4bfc9ff12a802d2519840224a3373c818c4da254b07b4f30b0e055f042`. Владелец сохранённого ядра multiverse, общий provider/dist не менялся. [Ядро](<C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm>) · [Журнал сборки](<C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-catalog-wasm/build.log>) · [Чтение полей](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/catalog-research-wasm-current.log>) · [Повтор сценария](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/amphion-research-current-wasm.json>). На этом ядре прошли два теста чтения каталога и все три теста Galaxy-выпуска. Два сценария выпуска, прежде падавшие при инициализации старого ядра, воспроизведены с обычным и ранним стартом очереди. [Каталог](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/catalog-research-current-kernel-test.log>) · [Выпуск](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/galaxy-train-current-kernel-test.log>).

```powershell
$task='C:/Temp/multiverse/vise-catalog-wasm'
$bin='C:/Temp/multiverse/amphion-s100/rustup/toolchains/1.88.0-x86_64-pc-windows-gnu/bin'
$env:RUSTC="$bin/rustc.exe"
$env:CARGO_TARGET_DIR="$task/target"
$env:CARGO_HOME="$task/cargo"
$env:TEMP=$env:TMP=$task
Set-Location C:/Projects/ModKit/multiverse
& "$bin/cargo.exe" build --manifest-path runtime/kernel/Cargo.toml --target wasm32-unknown-unknown --release --locked --offline
```

### Диагностика первой лаборатории Dragon

В воздушной ветке первая лаборатория стоит 25 минералов и 75 газа. На попытках 291, 357, 423, 486 и 549 с свободного газа было 52, 1, 33, 56 и 29 соответственно. После отказа тип лаборатории выпадал из рассмотрения на 60 с. Первое исследование началось на 696 с и завершилось на 801 с. ПВО при этом прошло критерий. Повтор через 9 с оставил наземную ветку прежней. Против авиации первое исследование началось на 504 с и завершилось на 609 с, второе завершилось на 758 с. На 600 с состав вырос с 55 до 56 бойцов, а число бойцов с ПВО снизилось с 10 до 9. Воздушная ветка сохранила зачёт ответа на авиацию и пропустила срок исследования. Вариант с повтором через 3 с прошёл обе ветки Dragon. Первое воздушное исследование готово на 588 с, второе на 740 с. Наземная ветка совпала, в воздушной 55 бойцов и 9 с ПВО при исходных 55 и 10. Критерий реакции на авиацию выполнен. Запущен контроль Nod, GDI, Scrin и UPLL. Код варианта в C:/Temp/crossover-library/supply-forecast/dragon-lab-retry-3s. [Вариант 3 с](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/ranked-dragon-lab-retry-3s.json>). [Вариант 9 с](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/ranked-dragon-lab-retry-9s.json>). [Трасса контрольного прогона](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/ranked-dragon-trace.json>).

### Длинная проверка остальных фракций

14.12.2026. Правило повтора перенесено в общие исходники. При нехватке газа на достижимую первую лабораторию ИИ повторяет проверку через 3 с. Для прочих отказов остаётся интервал 60 с по типу здания. Порт WASM сохраняет оба значения из исходного Galaxy. На актуальной выгрузке Dragon прошёл обе ветки. Против авиации первое исследование готово на 588 с, второе на 734 с. К 600 с выпущены 55 бойцов, 9 с ПВО. Зачёт получили также Human и UPLL, по две ветки у каждого. [Dragon](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/Dragon.json) · [Human](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/Human.json) · [UPLL](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/UPLL.json) · [29 регрессионных тестов](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/regressions.log) · [Статика Galaxy](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/galaxy-static.log).

Повтор запускается из tools/ai с окружением из [AIR_GAS](AIR_GAS.md). Для проверки всей очереди добавить остальные фракции первой очереди и три штатных контроля к этому же циклу.

```powershell
$facts='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/complete-research-facts.json'
$w='C:/Temp/crossover-library/ranked-openings/repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TMP=$env:TEMP=$w
$env:VISE_TRACE_PRODUCTION='1'
foreach ($race in 'Dragon','BWPr','Human','UPLL') {
    & $tsx sim/runtime-map.ts --production-campaign $facts "$w/$race.json" "--race=$race" --ranked-research --study-period=3
    if (!(Test-Path -LiteralPath "$w/$race.json")) { throw "Missing report for $race" }
}
```

UPLL, UED и Keir в первом запуске исчерпали таблицу юнитов после 600 с. У длинного сценария теперь 384 слота. Стенд удаляет из его проекции глобальное состояние, к которому нет обращений, сохраняя поля, которые заполняет профиль фракции. Это позволило UPLL продолжить наземную ветку до 840 с. Повтор UED прошёл инициализацию с сохранённым полем разведчика.

Прогон ranked-full-v2.ps1 заменил первую общую серию ranked-roster.ps1. Контроли ranked-capacity-v2-UPLL.ps1 и ranked-capacity-v3-UED.ps1 выполняются отдельно. Журналы и скрипт inspect-ranked-roster.cjs находятся в C:/Temp/crossover-library/supply-forecast. Отчёты длинного сценария и манифест игрового пакета имеют разные хеши стенда. Изменение ёмкости относится к симулятору.

Обе ветки до 840 с уже прошли UPLL, UED, Gen, Orc и Scrin. Повтор окончательного состава продолжается. [Отдельный повтор UED](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/ranked-capacity-v3-UED.json>).

В следующих отчётах обе ветки прошли также Nod, GDI, Undead, Keir, TerU, PrTD и ZHBR. У Dragon наземная ветка прошла, против воздуха первое исследование завершилось на 801 с, за пределами зачёта на 600 с. Второе началось на 792 с и было в очереди на 840 с. Трасса лаборатории запущена через ranked-dragon-trace.ps1. [Отчёт Dragon](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/ranked-full-v2/Dragon.json>).

### BWPr против воздуха

Повтор на общей версии воспроизвёл 17 Dragoon и один Scout на земле, 16 Dragoon и два Corsair против авиации. Проверены Banshee, Mutalisk и Void Ray. Для каждого подтверждён нижний предел урона Dragoon в каталоге. Боевые эффекты Scout и Corsair остаются открыты, поэтому доказанного улучшения состава по этому сценарию нет. Восемь файлов оружия и формул совпали по SHA-256 с выгрузкой. Amphion загружает `scevo-core` и `scevo-multi`. Вариант `scevo-balance` с прямыми переопределениями урона Scout и Corsair отсутствует в графе Amphion. [Повтор BWPr](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/BWPr.json) · [Проверка трёх целей и графа](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/BWPr-air-panel.json) · [Скрипт проверки](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/check-bwpr.mjs).

Текущий боевой контур Runtime отказал в полном исполнении оружия у всех девяти проверенных боевых типов BWPr. У Dragoon остановка на `blendType` фазы снаряда. У Scout экспорт отметил поле `Movers` у `ScoutSCBWWeaponAir@LMLeft` и `@LMRight`. У Corsair отмечены класс `CEffectUserData` в `CorsairSCBWWeapon@DamageApply` и выражения `Amount` в трёх ветках урона. Эти воспроизведения относятся к экспорту и компиляции боевой программы. [Квитанция Runtime](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/bwpr-runtime.json) · [Поля отказов Scout и Corsair](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/ScoutSCBW-CorsairSCBW.json).

### Сверка RankedProduction600 по каталогу

Общий проверяющий скрипт принимает `--ranked-research`. Он сверяет фактические наборы Galaxy по хешам и оба выбора исследований по одному набору каталожных кандидатов. Для принятого исследования проверяются интервалы, готовность производителя, его форма к моменту заказа и отсутствие одновременно занятых интервалов на одном производителе. Реакция выпуском и подтверждённые команды атаки на каждую цель показаны в отдельных полях отчёта.

На восьми завершённых парах шесть прошли сверку производства и команд атаки против Banshee, Mutalisk и Void Ray. У штатного Protoss реакция выпуском зачтена, но `StalkerTargetFilters` пока не разрешён в боевой выгрузке и 12 выпущенных Stalker остаются без подтверждения для этих целей. У BWPr открыты изменение состава и исполнение оружия. [Первые восемь пар](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/ranked-panel-8.json) · [30 тестов](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/ranked-verifier-final.log).

В следующих 15 готовых парах прошло 13. К прежним зачётам добавились GDI, Scrin, UED, TerU, PrTD, ZHBR и Keir. Чтение установленного CASC подтвердило явную ссылку `StalkerTargetFilters` из `ParticleDisruptors` в Liberty. Определения нет в цепочке Amphion и в пробе с добавленным VoidMulti. VoidMulti меняет период оружия с 1,44 на 1,87 с и основной урон с 10 на 13. Эта проба фиксирует различие слоёв, правило обхода валидатора не добавлено. [15 пар](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/ranked-panel-15-verified.json) · [Поля и происхождение](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/stalker-casc.json) · [Повтор чтения CASC](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/audit-stalker.mjs).

К 21 сверенной паре добавились зачёты Gen, Xayi, Synd, BWTe, BWZe и Undead. Из 18 проверенных кастомных фракций прошли 17. Из трёх штатных контролей прошли Terran и Zerg. [Сводка 21 пары](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/ranked-panel-21-verified.json).

Полный повтор завершён. NightElf, Orc и Luxoria прошли. Из 21 кастомной фракции прошли 20, открыта BWPr. Все три штатные расы прошли автономный критерий выпуска, а проверку подтверждённых атак по трём целям прошли Terran и Zerg. Сверены фактические исходники Galaxy по всем 24 парам, в том числе варианты морфов и вызова строителя. [Полная сводка 24 пар](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings/ranked-panel-24-verified.json).

```powershell
$checked='Terr,Prot,Zerg,Nod,GDI,Scrin,UED,UPLL,TerU,PrTD,ZHBR,Dragon,Keir,Gen,Xayi,Synd,BWTe,BWPr,BWZe,NightElf,Orc,Undead,Luxoria,Human'.Split(',')
$ret='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/ranked-openings'
$reports=@($checked | ForEach-Object { "$ret/$_.json" })
node sim/production-checkpoints.mjs "$w/ranked-panel.json" --ranked-research "--catalog=$facts" "--roster=$($checked -join ',')" --target=Banshee --target=Mutalisk --target=VoidRay @reports
```

На 600 с в наземной ветке 18 бойцов с ПВО из 41, из них 17 Dragoon и 1 Scout. В воздушной ветке 18 из 40, из них 16 Dragoon и 2 Corsair. Оба исследования завершены в обеих ветках. Критерий требует одновременно роста числа и доли бойцов с ПВО, поэтому замена Scout на Corsair пока остаётся без зачёта. Данные цепочек `CEffectUserData` для этих трёх типов в боевом стенде исполнены частично, поэтому по составу нельзя утверждать, что он наносит больше или меньше урона. Трасса подтвердила Stargate к 463 с и выпуск Corsair к 498 и 568 с. В этой автономной постановке до 600 с нет готовых Templar Archive и Arbiter Tribunal, а Arbiter за 100/300 оставался недоступен. Целевой технологический сценарий отдельно подтвердил `Train3` и готового Arbiter к 469 с. [Трасса](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/ranked-bwpr-trace.json>) · [Технологический контроль](TECH_COVERAGE_TESTS.md) · [Сравнение двух веток](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/ranked-full-v2/BWPr.json>).

```powershell
$env:VISE_TRACE_PRODUCTION='1'
& $tsx sim/runtime-map.ts --production-campaign "$base/review-graphs/updated/facts.json" "$w/ranked-bwpr-trace.json" --race=BWPr --ranked-research --study-period=3
```

## Снабжение

В Production600 счётчик отмечает проход производителя, если у него был доступный рецепт, средств хватало, снабжения не хватило и за этот проход ничего не заказано. Помимо проходов сохраняются число рассмотренных рецептов и секунды задержек. Заполненный лимит и задержка найма рабочих измеряются отдельно.

При обнаружении воздушного состава и выборе доступного газового ответа на авиацию прогноз расхода снабжения учитывает одновременный выпуск при остатке сверх резерва от трёх цен здания снабжения. Во всех остальных случаях порог равен шести ценам.

| Ветка | Бойцы к 600 с | Бойцы с ПВО | Проходы с задержкой снабжения |
|---|---:|---:|---:|
| UPLL, воздух | 59 → 60 | 45 → 46 | 6 → 0 |
| UPLL, земля | 52 → 52 | 27 → 27 | 2 → 2 |
| NightElf, воздух | 52 → 52 | 49 → 49 | 22 → 22 |
| TerU, земля | 33 → 33 | 27 → 27 | 9 → 9 |

[Контроль UPLL](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/meter-UPLL.json>) · [Проба UPLL](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/airwave-UPLL.json>) · [Проба NightElf](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/airwave-NightElf.json>) · [Проба TerU](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/airwave-TerU.json>).

Проба прогноза от недостроенных производителей сократила у NightElf задержки с 19 до 7 на земле и с 22 до 0 против воздуха. У наземного UPLL осталось 49 бойцов вместо 52. Правка осталась экспериментом. У TerU против авиации четыре секунды ожидания найма рабочего при нуле задержек армейских производителей.

## Поля условий исследований Amphion

Владелец экспорта карты — multiverse, упаковки и вызовов Galaxy — ModKit Blizzard. Через штатный сборщик каталога Amphion получены 600 записей Requirement и 1868 RequirementNode. Граф узлов превысил лимит Runtime на 1024 ссылки в одном поле. Для графа узлов упаковка автоматически включает индекс и укладывается в лимит ссылок. WASM прочитал `LearnXayidFlyerWeaponsLevel2`. Ветка Use требует предыдущий уровень и Sunken Warren, ветка Show проверяет число заказов второго уровня. В Use прочитаны два операнда. Прошёл 41 тест каталожных и прочих Galaxy-нативов, браузерные проверки выполнены с установленным Chrome. Следующий контроль — прогнать штатный ReadConds с выполненными и невыполненными условиями.

[Результат WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/amphion-requirement-data-proof.json>) · [Проверка 13 графов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/requirement-catalog-native-ids-final.json>) · [41 тест](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/requirement-native-all-chrome.log>) · [Сохранённый вход WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/amphion-requirement-catalog.json>).

Из tools/ai с настроенным `$tsx` и переменными ModKit из [AIR_GAS](AIR_GAS.md).

```powershell
$mk='C:/Projects/ModKit'
$w='C:/Temp/crossover-library/supply-forecast/amphion-fields-repeat'
$ret="$mk/.temp/Owners/crossover-library/retained/supply-forecast"
$stage="$mk/.temp/ModKit/amphion-s59"
$map="$stage/stage/C/MKTEMP/viseai-configurable-opening/spawn-maker-release/Xayid/Amphion.SC2Map"
$headers='C:/Temp/multiverse/amphion-s138/graph/sources/TriggerLibs/GameData'
$wasm="$mk/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm"
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TMP=$env:TEMP=$w
& $tsx "$mk/multiverse/runtime/tools/read-amphion-catalog-ids.mjs" $env:MODKITX_SC2_ROOT "$stage/native-game/Mods" $map "$w/catalog" "--entry-classes=$headers" --requirement-fields
& $tsx "$ret/check-amphion-requirement-data.mts" $mk "$w/catalog/catalog.json" $wasm "$w/proof.json"
```

## Условия исследования Xayid в очереди Runtime

Владелец проверки crossover-library. Из каталога Amphion взята команда `CatalystPitResearch,Research2` с требованием `LearnXayidFlyerWeaponsLevel2`. Galaxy-функции ReadConds, CondMet и TechCan скомпилированы из EnginePortSC2.galaxy и Army.galaxy. TechTreeUnitCount и TechTreeUpgradeCount читают реальные объекты и очередь тестовой сцены WASM через существующие нативы Runtime.

Прошли 19 проверок. Первый заказ списал 100 минералов и 100 газа, второй 175 и 175. Исследования длились 160 и 190 секунд, оба завершились ровно на сроке. Пока первый уровень в очереди, второй недоступен. Чужое здание и чужое исследование не удовлетворяют условию. Потеря своего Sunken Warren закрывает доступ, восстановление возвращает. Повтор команды в очереди и после завершения отклоняется.

Сцена задаёт двух игроков, лабораторию, расположение зданий и момент заказа первого уровня. Проверены прямые условия по ID здания и улучшения. Ветки пристроек, поведений и алиасов, а также самостоятельный выбор команды в матче ещё требуют допуска. [Живой прогон WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/amphion-readconds/live-conditions.json>) · [Проверка с заданными счётчиками](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/amphion-readconds/readconds.json>).

Из tools/ai с настроенным `$tsx` из [AIR_GAS](AIR_GAS.md).

```powershell
$mk='C:/Projects/ModKit'
$ai='C:/Apps/StarCraft II/Mods/crossover-library/tools/ai'
$data="$mk/.temp/Owners/crossover-library/retained/supply-forecast"
$wasm="$mk/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm"
$w='C:/Temp/crossover-library/amphion-readconds/repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TMP=$env:TEMP=$w
& $tsx sim/check-amphion-live-conditions.mts $mk "$data/amphion-requirement-catalog.json" $wasm "$w/live-conditions.json" $ai "$data/complete-research-facts.json"
```

## Технологические алиасы в Amphion

ModKit Blizzard подключил `TechTreeUnitAliasCount` с маской CompleteOnly к общему счётчику готовых объектов Runtime. Членство определяется по эффективному `TechAliasArray`. Исторический контроль V12 проверил эту маску для Alias_Barracks. Счётчик доступен игрокам без запущенного штатного ИИ. Экспорт multiverse с `--tech-alias-fields` добавляет список в Unit того же каталога Amphion. В выгрузке 74 записи с алиасами, в Alias_Lair входят Lair и Hive. [Контроль V12](README.md#technology-graph-checkpoint--04112026).

Для штатного Zerg исходные ReadConds, CondMet и TechCan прошли 20 проверок на `SpireResearch,Research2`. Чужой Lair не даёт допуск. При готовом первом уровне гибель своего Lair запрещает заказ, готовый Hive восстанавливает допуск. Второй уровень списывает 175 минералов и 175 газа и завершается через 190 секунд. Xayid повторил все 19 проверок прямого требования Sunken Warren. В сценах готовые здания размещены сценарием. Самостоятельное строительство, морф Lair в Hive и запуск планировщика в полном матче остаются отдельными проверками.

[Каталог](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/amphion-tech-aliases/catalog.json>) · [Zerg](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/amphion-tech-aliases/Zerg.json>) · [Xayi](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/amphion-tech-aliases/Xayi.json>) · [Шесть тестов нативов](<C:/Projects/ModKit/.temp/Owners/modkit-extensions-blizzard/retained/tech-alias-count/tech-alias-native-suite.log>).

В повторе из tools/ai использовать `$mk`, `$ai`, `$data`, `$wasm` и настроенный `$tsx` из предыдущего раздела.

```powershell
$w='C:/Temp/crossover-library/amphion-tech-aliases/repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TMP=$env:TEMP=$w
$catalog="$mk/.temp/Owners/crossover-library/retained/amphion-tech-aliases/catalog.json"
foreach($race in 'Xayi','Zerg') {
    & $tsx sim/check-amphion-live-conditions.mts $mk $catalog $wasm "$w/$race.json" $ai "$data/complete-research-facts.json" $race
    if($LASTEXITCODE) { throw "Failed research conditions for $race" }
}
```

## Три уровня исследований Тибериума

Порт Production600 использует общий реестр условий для готовых зданий и завершённых исследований. Срок улучшения хранится на пару «игрок, улучшение» отдельно от занятой очереди лаборатории. Поэтому поздний заказ в той же лаборатории сохраняет срок предыдущего. Проверка `QueuedOrBetter` по-прежнему включает и ожидающее, и завершённое исследование.

Каталожная проверка подтвердила все три уровня лёгкого оружия Nod, пехотного оружия GDI и наземного оружия Scrin. Второй и третий уровни требуют завершённого предыдущего и готового своего здания. Проверены отказы на свободной лаборатории, пока предыдущее улучшение ещё идёт, изоляция игроков, списание ровно по каталогу и завершение на требуемом такте. Для каждой цепочки суммарно списаны 450 минералов и 450 газа, длительности 160, 190 и 220 секунд. Сделано два прогона каждой цепочки с одинаковыми итогами. Все 29 проверок сценариев технологии и выпуска прошли.

Из 915 строк «команда и производитель» по 21 фракции у 618 пустая ветка Use в разрешённом требовании, у 291 есть дерево Use. Ещё три команды без ссылки на требование относятся к BWTe и Luxoria. Три строки UPLL ссылаются на одну отсутствующую запись `LearnCSVSupplyLineManagement`. Это сводка формы данных. Фактическую доступность команды дополнительно определяют Show, карточка и состояние матча.

| Фракция | Подтверждённая карточка | Требуемый тип здания |
|---|---|---|
| Nod | NodOperationsCenter | NodShrine |
| GDI | GDIArmoury | GDIArmoury |
| Scrin | ScrinStasisChamber | ScrinStasisChamber |

Выгрузка содержит команды GDICommandPost и ScrinNerveCenter со ссылками на те же способности. Карточки этих команд в них не подтверждены. Сценарий использует производителя с подтверждённой карточкой и задаёт лаборатории и ресурсы.

Автономный Nod до 840 с подтвердил запуск первого уровня в обеих ветках. В наземной ветке Shrine оплачен на 512 с и готов на 549 с. Первый уровень завершён на 580 с, второй поставлен в очередь на 831 с с ожидаемым завершением на 1021 с. Против воздуха первый уровень завершён на 451 с, ответ ПВО зачтён. Следующий повтор расширил журнал событий и подтвердил отсутствие готового Shrine к 840 с в воздушной ветке. Цепочка пока не получила зачёт. [Поздний журнал](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-demand/Nod-demand.json).

[Контроль Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/tiered-research/Nod.json>) · [GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/tiered-research/GDI.json>) · [Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/tiered-research/Scrin.json>) · [Автономный Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/tiered-research/Nod-autonomous-chain.json>) · [29 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/tiered-research/regressions-final.log>).

Из tools/ai с настроенным `$tsx` из [AIR_GAS](AIR_GAS.md).

```powershell
$facts='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/complete-research-facts.json'
$w='C:/Temp/crossover-library/tiered-research/repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TMP=$env:TEMP=$w
foreach($entry in 'Nod NodArmyResearch NodOperationsCenter','GDI GDIArmyResearch GDIArmoury','Scrin ScrinArmyResearch ScrinStasisChamber'){
    $race,$ability,$maker=$entry.Split(' ')
    & $tsx sim/runtime-map.ts --research-chain-replay $facts "$w/$race.json" $race $ability $maker
    if($LASTEXITCODE){throw "Research chain failed for $race"}
}
& $tsx sim/runtime-map.ts --research-chain-campaign $facts "$w/Nod-autonomous.json" Nod NodArmyResearch NodOperationsCenter
```

## Газ для исследований и состав Nod

Готовое и полезное для армии исследование сообщает экономике требуемый газ, даже когда минералов для заказа пока не хватает. Условия, при которых армия действительно резервирует газ, сохранены. В двух контролях GDI с пустым банком прежний исходник давал 0, исправленный дал запрос на 100 газа. Приказы не принимались, банк оставался пустым. При полном финансировании сохранился выбор улучшения по составу. [Исправленный повтор](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-demand/GDI-short-both.json>) · [Тот же тест до правки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-demand/GDI-short-both-old.log>).

В контрольной армии Nod против авиации к 600 с из 32 бойцов восемь получали пользу от лёгкого оружия, 20 от тяжёлого оружия и 28 от брони пехоты. На земле лёгкое оружие покрывало 24 из 38. Тяжёлое оружие охватывает Rocket Militant и Mantis, а его второй и третий уровни требуют Nod Tech Lab. Лёгкое оружие и пехотная броня требуют Shrine. Сценарий принимает начальный номер слота и проверяет три последовательных команды одной ветки, сохраняя их исходные условия и длительность. Под WASM отдельно прошли ещё девять уровней трёх веток Nod. [Тяжёлое оружие](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-demand/Nod-slots-7.json>) · [Броня пехоты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-demand/Nod-slots-4.json>) · [Броня техники](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-demand/Nod-slots-10.json>).

В наземной ветке число проверок с положительной целью по газу выросло с 5 до 77. Сроки Shrine и исследований, выпуск войск и ответ на авиацию совпали в контрольной и исправленной версиях. Против воздуха к 600 с Nod выпустил 32 бойца, в том числе 24 с ПВО. Первый заказ ПВО принят на 241 с. [Итог сравнения](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-demand/Nod-demand-compare.json) · [Контрольный журнал](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-demand/Nod-baseline-late.json) · [Скрипт сравнения](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-demand/compare.mjs).

В автономном прогоне тяжёлого оружия первый уровень завершён на 580 с на земле и на 451 с против авиации. На земле к 840 с нет готового Tech Lab. Против авиации он оплачен на 775 с и готов на 822 с. На проверке в 837 с второй уровень требует 150 газа, в банке 84. Выпуск ПВО к 600 с и время первого заказа совпали с ветками лёгкого оружия. Второй уровень остался вне очереди в каждой ветке. [Отчёт](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-demand/Nod-heavy-autonomous.json).

Для повтора использовать `$facts` и `$tsx` из предыдущего раздела.

```powershell
$w='C:/Temp/crossover-library/research-demand/repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TMP=$env:TEMP=$w
& $tsx sim/runtime-map.ts --research-replay $facts "$w/GDI-short-both.json" GDI --ranked
foreach($slot in 1,4,7,10) {
    & $tsx sim/runtime-map.ts --research-chain-replay $facts "$w/Nod-$slot.json" Nod NodArmyResearch NodOperationsCenter $slot
    if($LASTEXITCODE){throw "Nod research slot $slot failed"}
}
$env:VISE_TRACE_PRODUCTION='1'
& $tsx sim/runtime-map.ts --research-chain-campaign $facts "$w/Nod-demand.json" Nod NodArmyResearch NodOperationsCenter 1
& $tsx sim/runtime-map.ts --research-chain-campaign $facts "$w/Nod-heavy.json" Nod NodArmyResearch NodOperationsCenter 7
```

Код завершения автономного прогона отражает зачёт цепочки. Отчёт сохраняется и для открытой цепочки. Для сравнения с контролем использовать исходный отчёт `tiered-research/Nod-autonomous-chain.json`, расширенный контроль `research-demand/Nod-baseline-late.json` и новый `Nod-demand.json` как первые три аргумента `compare.mjs`, затем указать свободный путь выходного JSON.

## Автономные исследования до 20 минут

Последний аргумент `--research-chain-campaign` задаёт горизонт наблюдения в секундах. При 1200 с отдельный раздел `researchExtended` содержит историю исследований, поздние заказы выпуска и поминутные срезы. Сохраняются исходный зачёт Production600 и отчёт `research840`. Зачёт цепочки проверяет завершение всех трёх уровней к выбранному горизонту. Это автономное развитие с сигналом об авиации на 240 с в воздушной ветке и без потерь от сражений.

Scrin завершил все три уровня наземного оружия в обеих ветках. Третий уровень готов на 1000 с на земле и на 1093 с против авиации. Воздушная ветка к 1200 с дала 76 бойцов, в том числе 29 с ПВО. За последние шесть минут принято 46 заказов выпуска, из них 15 с ПВО. Финальный банк 1600 минералов и 90 газа при снабжении 179/196. Счётчик ожиданий выпуска из-за снабжения вырос на 10. [Отчёт Scrin](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-horizon/Scrin-1200.json).

GDI завершил три уровня пехотного оружия на 1195 с на земле и на 1024 с против авиации. В воздушной ветке к 1200 с было 89 бойцов, из них 79 с ПВО. К концу наземной ветки достигнуто 198/200 снабжения и накоплено 3810 минералов. Против авиации достигнуто 200/200 при банке 2350 минералов. [Отчёт GDI](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-horizon/GDI-1200.json).

У Nod на земле Tech Lab оплачен на 951 с и готов на 998 с. Второй уровень тяжёлого оружия заказан на 1011 с с расчётным завершением на 1201 с. Против авиации Tech Lab готов на 822 с, второй уровень заказан на 855 с и готов на 1045 с. Третий заказан на 1131 с с расчётным завершением на 1351 с. К 1200 с выполнен критерий реакции на авиацию и выпущен 91 боец, из них 77 с ПВО. Обе ветки завершили наблюдение на 199/200 снабжения, с банком 3285 и 3510 минералов. Срезы, приказы, события и журнал исследований до 840 с совпали с предыдущим прогоном. [Отчёт Nod](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-horizon/Nod-heavy-1200.json).

Сводка содержит принятые поздние заказы, расходы по движению банка, снабжение и накопленное время пустых очередей. Для оценки восстановления производства нужен бой с потерями либо контролируемое снятие армии после насыщения. [Сводка шести веток](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-horizon/summary.json) · [Скрипт проверки](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/research-horizon/summarize.mjs).

```powershell
$facts='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/complete-research-facts.json'
$w='C:/Temp/crossover-library/research-horizon/repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TMP=$env:TEMP=$w
$env:VISE_TRACE_PRODUCTION='1'
foreach($entry in 'Nod NodArmyResearch NodOperationsCenter 7','GDI GDIArmyResearch GDIArmoury 1','Scrin ScrinArmyResearch ScrinStasisChamber 1'){
    $race,$ability,$maker,$slot=$entry.Split(' ')
    & $tsx sim/runtime-map.ts --research-chain-campaign $facts "$w/$race-1200.json" $race $ability $maker $slot 1200
    if (!(Test-Path -LiteralPath "$w/$race-1200.json")) { throw "Missing report for $race" }
}
```

## Восстановление выпуска после потерь

Флаг `--loss-drill` продолжает сценарий исследований после среза на 1200 с. Стенд снимает 12 последних готовых бойцов. В воздушной ветке он выбирает только бойцов с ПВО. Перед следующим решением ИИ проверяется фактически освобождённое снабжение, уменьшение ценности армии и сохранение банка. После потерь наблюдаем новые принятые приказы и восстановление числа бойцов и ПВО к 1440 с. Потери задаются сценарием, поэтому этот повтор измеряет восстановление макроэкономики и выпуска.

Все шесть веток совпали с предыдущим прогоном до момента снятия бойцов. Каждая приняла первый заказ выпуска в пределах двух секунд. Из шести веток четыре выполнили критерий восстановления к 1440 с. [Сводка и время первых заказов](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/loss-drill/summary.json) · [Скрипт сверки](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/loss-drill/compare.mjs).

| Фракция | Восстановление числа бойцов на земле | Восстановление ПВО против авиации |
|---|---|---|
| Nod | 94 из исходных 98 при снабжении 200/200 | 77 из 77 за 59 с |
| GDI | Исходные 71 за 158 с | 79 из 79 за 45 с |
| Scrin | Исходные 106 за 39 с | 19 из исходных 29 к 1440 с |

Наземный Nod восполнил часть потерь более дорогими типами. Среди готовых к концу замещений появились шесть Enlightened, Vertigo и Avatar. Второй уровень тяжёлого оружия завершился на 1201 с, третий заказан на 1290 с и ожидается на 1510 с. В воздушной ветке третий завершён на 1351 с. [Отчёт Nod](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/loss-drill/Nod-1440.json).

Scrin против авиации потерял по шесть Gun Walker и Stormrider. Приказ Stormrider принят через три секунды. После него принято 42 заказа Shock Trooper, а новых заказов ПВО в журнале нет. Gun Walker требует 50 газа, Stormrider 100, Shock Trooper 15. С 1260 по 1440 с в поминутных срезах запас газа составляет 10–30 при положительном доходе. К 1380 с достигнуто 200/200 снабжения. Это воспроизводимый случай, где наземные траты опережают восстановление ПВО. Для правки нужно проверить резерв газа и снабжения на один доступный заказ ПВО при сохраняющемся воздушном контакте. [Отчёт Scrin](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/loss-drill/Scrin-1440.json).

Тихий Economy600 с той же версией стенда прошли UPLL и Human. Обе фракции достигли двух баз и 35 рабочих, без задержек рабочих из-за снабжения. [Отчёт Economy600](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/loss-drill/quiet-UPLL-Human.json) · [Журнал сборки](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/loss-drill/quiet-UPLL-Human.log).

### Резерв на один заказ ПВО

При известном полностью воздушном составе и нехватке ПВО развитая армия сохраняет газ и снабжение на одну партию. Цена и размер партии берутся из самой дешёвой допустимой команды на открытом производителе при наличии минералов и недавнем поступлении газа. Наземные заказы могут использовать газ сверх резерва и свободное снабжение сверх этой партии. Резерв пересчитывается при каждом проходе и снимается в текущем проходе после принятого заказа ПВО.

Изолированный контроль запустил наземный заказ за 15 газа при отключённом резерве. С резервом он сохранил банк 35, принял следующее поступление 15 и запустил ПВО за 50. Отдельно проверены смешанный состав противника, закончившаяся добыча и недоступная команда. На 24 профилях первой очереди и штатного контроля совпали все исходы каталожного сценария выпуска, включая 17 зачётов и семь открытых профилей. Измерение времени локального ответа совпало в десяти зачтённых и 14 открытых профилях. [Сценарии WASM](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-recovery/army-mix.log) · [Отключённый резерв](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-recovery/without-hold.log) · [Каталожный повтор](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-recovery/dispatch-roster.json) · [Каталожный контроль](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-recovery/dispatch-roster-control.json).

Scrin до 20:00 пришёл с прежней армией, бюджетом и снабжением. После потерь принял 11 заказов ПВО вместо одного, в том числе семь Gun Walker. К 24:00 у него было 28 бойцов с ПВО вместо 19, при цели 29. Последний Gun Walker заказан в 23:45, длительность выпуска 30 секунд. Общая армия к 24:00 составила 85 бойцов вместо 114, снабжение 182/200 вместо 200/200. Наземная ветка совпала с контролем по приказам, исследованиям, событиям и срезам. [Сравнение](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-recovery/comparison.json) · [Полный повтор](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-recovery/Scrin-1440.json).

В продолженном повторе Scrin первые 1440 с совпали по приказам, событиям и поминутным срезам. Gun Walker вышел в 24:15 и довёл число бойцов с ПВО до исходных 29. К 25:00 было 30 бойцов с ПВО из 87, снабжение 186/200. В обеих ветках пройдены оружейная цепочка и критерий восстановления. Для повтора в приведённой ниже команде заменить горизонт 1440 на 1500. [Отчёт до 25:00](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-recovery/Scrin-1500.json).

Обе ветки Nod и обе ветки GDI до 24:00 совпали со своими отчётами до правки. Против авиации Nod вернул исходные 77 бойцов с ПВО в 20:59, GDI исходные 79 в 20:45. Наземный Nod остаётся на 94 из исходных 98 бойцов при 200/200. [Сводка повторов](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-recovery/followups.json) · [Nod](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-recovery/Nod-1440.json) · [GDI](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/air-recovery/GDI-1440.json).

```powershell
$facts='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/supply-forecast/complete-research-facts.json'
$w='C:/Temp/crossover-library/loss-drill/repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TMP=$env:TEMP=$w
$env:VISE_TRACE_PRODUCTION='1'
foreach($entry in 'Nod NodArmyResearch NodOperationsCenter 7','GDI GDIArmyResearch GDIArmoury 1','Scrin ScrinArmyResearch ScrinStasisChamber 1'){
    $race,$ability,$maker,$slot=$entry.Split(' ')
    & $tsx sim/runtime-map.ts --research-chain-campaign $facts "$w/$race-1440.json" $race $ability $maker $slot 1440 --loss-drill
    if (!(Test-Path -LiteralPath "$w/$race-1440.json")) { throw "Missing loss drill report for $race" }
}
```

## Предпроверка игрового пакета на Amphion

Владелец crossover-library. Кандидат в `C:/Temp/crossover-library/amphion-ranked-candidate/runtime`. Клиент и соседние пакеты подключены ссылками из `C:/Temp/crossover-library/review-graphs/updated/runtime`. Для `Mods/crossover-library` и `Mods/crossover-library/mods` созданы отдельные каталоги кандидата, `ViseAI.SC2Mod` собран в последний каталог. Повторная сборка воспроизвела все 54 файла пакета. Проверены 43 файла Galaxy и 114 штатных библиотек. В предпроверках общий рельеф Amphion, исходный Base98745 и тот же граф зависимостей с обновлённым ViseAI. В Terran Medium включена метка запуска ViseAI. [Сводка](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/amphion-ranked-candidate/preflight-summary.json) · [Хеши 54 файлов](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/amphion-ranked-candidate/package-members.json) · [Статическая проверка](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/amphion-ranked-candidate/check-package.log) · [Проверка карт и графов](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/amphion-ranked-candidate/verify-preflight.mjs).

Из tools/ai с окружением из [AIR_GAS](AIR_GAS.md). На уже подготовленном runtime отчёты повтора писать в новые подпапки, рабочая карта одна для всех четырёх сценариев.

```powershell
$stage='C:/Temp/crossover-library/amphion-ranked-candidate'
$env:MODKITX_SC2_ROOT="$stage/runtime"
$env:TMP=$env:TEMP=$stage
node mods/make-ai-switch.mjs "$env:MODKITX_SC2_ROOT/Mods/crossover-library/mods" --vise
$common=@('C:/Apps/StarCraft II/Maps/Amphion.SC2Map','Terran',
  '--installed-vise','--observer','--difficulty=Medium','--seed=5','--pause=0',
  '--package-evidence','--expect-base-build=98745',"--shared-map=$stage/Amphion.Working.SC2Map")
node game/run-factions.mjs "$stage/repeat/Terran-Medium" @common --opponent=Protoss --opponent-ai=native --to-end --seconds=3600 --prove-vise-execution --build-only
foreach($scenario in 'C1Battle','C2Battle','C6GuardGap') {
    node game/run-factions.mjs "$stage/repeat/$scenario" @common --opponent=Terran --opponent-ai=universal "--scenario=$scenario" --seconds=150 --build-only
}
```

Подтверждены сборка, отпечатки и параметры сценариев. Игровые результаты остаются открыты. [Terran Medium](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/amphion-ranked-candidate/Terran-Medium.json) · [C1](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/amphion-ranked-candidate/C1Battle.json) · [C2](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/amphion-ranked-candidate/C2Battle.json) · [C6GuardGap](C:/Projects/ModKit/.temp/Owners/crossover-library/retained/amphion-ranked-candidate/C6GuardGap.json).

## Воспроизведение

Из tools/ai с окружением из [AIR_GAS](AIR_GAS.md). Прогоны используют каталог air-gas. Для Synd и Hyperwar в нём задействованы временные копии. Production600 запускает экономику и выпуск и подаёт сигнал об авиации на 240 с. Успех Production600 проверяет выбранное исследование и ответ составом. Для приёмки нужны также исполнение боя и ранжирование нескольких исследований.

```powershell
$w='C:/Temp/crossover-library/supply-forecast/repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TEMP=$env:TMP=$w
$facts='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/review-graphs/updated/facts.json'
foreach($race in 'Nod','GDI','Scrin') {
    & $tsx sim/runtime-map.ts --research-replay $facts "$w/research-$race.json" $race
    & $tsx sim/runtime-map.ts --research-replay $facts "$w/ranked-$race.json" $race --ranked
}
& $tsx sim/runtime-map.ts --economy-campaign $facts "$w/economy.json" --race=UPLL --race=Human
$races='Nod,GDI,Scrin,Human,UPLL,UED,TerU,PrTD,ZHBR,Dragon,Keir,Gen,Xayi,Synd,BWTe,BWPr,BWZe,NightElf,Orc,Undead,Luxoria'.Split(',')
foreach($race in $races) {
    & $tsx sim/runtime-map.ts --economy-campaign $facts "$w/quiet-$race.json" "--race=$race"
}
$env:VISE_TRACE_PRODUCTION='1'
$env:VISE_TRACE_EXPANSION='1'
foreach($race in $races) {
    & $tsx sim/runtime-map.ts --production-campaign $facts "$w/$race.json" "--race=$race" --study-period=3
}
foreach($race in 'Nod','GDI','Scrin') {
    & $tsx sim/runtime-map.ts --production-campaign $facts "$w/autonomous-ranked-$race.json" "--race=$race" --study-period=3 --ranked-research
}
$targets=@('--target=GDIOrca')+@(node -e 'const c=require(process.argv[1]);for(const r of ["Terr","Zerg","Prot"])for(const t of c[r].types)if(t.combat?.flies&&t.battle&&!t.structure)console.log("--target="+r+"/"+t.id)' $facts)
$reports=@($races | ForEach-Object {"$w/$_.json"})
node sim/production-checkpoints.mjs "$w/panel.json" "--catalog=$facts" "--roster=$($races -join ',')" @targets @reports
$yards=@('Nod','GDI','Scrin' | ForEach-Object {"$w/$_.json"})
node sim/production-checkpoints.mjs "$w/yards.json" "--catalog=$facts" --roster=Nod,GDI,Scrin --require-yard-expansion @targets @yards
```

## Ранний ответ BWPr и запуск первой серии

Владелец crossover-library. `sim/production-checkpoints.mjs` проверяет подтверждённый прирост числа и доли ответов на каждом из трёх срезов относительно состава на 240 с. В панели Banshee, Mutalisk и Void Ray прошли 16 из 24 пар на 6:00 и 21 на 8:00. По исходному критерию 10:00 остаются 22 из 24. Прошли 19 тестов проверяющего скрипта. [Сводка 24 пар](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/bwpr-ranked-response/verified-panel.json>) · [Тесты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/bwpr-ranked-response/checkpoints-tests.log>).

Для BWPr на 6:00 обе ветки выпустили по шесть бойцов после сигнала, из них 3 Dragoon в контроле и 5 против авиации. На 8:00 это 11 из 20 против 13 из 18. К 10:00 наземный состав включает 17 Dragoon и одного Scout, воздушный 16 Dragoon и два Corsair. Обновлённый Data читает одиночный mover без условий. У Scout две записи `IfRangeLTE` на каждый пуск с порогами 1 и 4, а полная боевая программа Corsair требует `CEffectUserData` и расчёта урона с накопителями. У Dragoon ранняя оценка использует каталожный нижний предел урона. Повтор полного компилятора сохраняет отдельный отказ по `BlendType=Linear` фазы снаряда. Свежий прогон BWPr на другом проверенном ядре WASM воспроизвёл приказы, события, сроки исследований и срезы обеих веток до 14:00. [Сверка повтора](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/bwpr-ranked-response/repeat-receipt.json>). Штатный Protoss на 8:00 выпустил два Stalker в воздушной ветке, но для них остаётся открытым валидатор штатного оружия. [Отказы Runtime](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/bwpr-ranked-response/bwpr-runtime.json>) · [Данные Scout](<C:/Apps/StarCraft II/Mods/crossover-broodwar/mods/scevo-core.SC2Mod/Base.SC2Data/GameData/SCBW_03.Protoss/04.Stargate/01.ScoutSCBW.xml:46>).

**ЗАПРОС НА ТЕСТ**

Оператору. Общая параметризуемая Amphion, Base98745, seed 5. Сначала одна игра Terran ViseAI против штатного Protoss Medium до исхода или 3600 секунд движка. Сохранить реплей и отчёт. Для зачёта нужны старт ViseAI у Terran по `ViseAIStandExecutionV1`, развитие армии обеих сторон и победа Terran. Затем последовательно C1Battle, C2Battle и C6GuardGap, каждый по 150 секунд движка на том же рабочем файле. Для C1 подтвердить видимый Banshee, новый заказ ПВО и урон по цели. C2 проверяет наземный контроль с тем же бюджетом. C6GuardGap требует отдельной готовой защиты у базы при слишком далёкой готовой турели. Сохранить отчёты и реплеи всех трёх диагностик. Повторная предпроверка четырёх команд с `--build-only` сверила сохранённые хеши карты и пакетов. [Terran Medium](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/bwpr-ranked-response/terran-medium-preflight.json>) · [C1](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/bwpr-ranked-response/C1Battle-preflight.json>) · [C2](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/bwpr-ranked-response/C2Battle-preflight.json>) · [C6](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/bwpr-ranked-response/C6GuardGap-preflight.json>).

```powershell
$stage='C:/Temp/crossover-library/amphion-ranked-candidate'
$out="$stage/operator-first"
$receipts='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/amphion-ranked-candidate'
$env:MODKITX_SC2_ROOT="$stage/runtime"
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:TMP=$env:TEMP=$stage
$common=@('C:/Apps/StarCraft II/Maps/Amphion.SC2Map','Terran',
  '--installed-vise','--observer','--difficulty=Medium','--seed=5','--pause=0',
  '--package-evidence','--expect-base-build=98745',"--shared-map=$stage/Amphion.Working.SC2Map")
node game/run-factions.mjs "$out/Terran-Medium" @common --opponent=Protoss --opponent-ai=native --to-end --seconds=3600 --prove-vise-execution "--expect-preflight=$receipts/Terran-Medium.json"
foreach($scenario in 'C1Battle','C2Battle','C6GuardGap') {
    node game/run-factions.mjs "$out/$scenario" @common --opponent=Terran --opponent-ai=universal "--scenario=$scenario" --seconds=150 --save-replay "--expect-preflight=$receipts/$scenario.json"
    if ($LASTEXITCODE) { throw "$scenario failed" }
}
node game/verify-air-battle.mjs "$out/C1Battle/Terran/report.json" "$receipts/C1Battle.json" "$out/C2Battle/Terran/report.json" "$receipts/C2Battle.json"
node game/verify-air-battle.mjs "$out/C6GuardGap/Terran/report.json" "$receipts/C6GuardGap.json"
```

## Автоматический выбор исследований в такте Runtime, 14.12.2026

[Сценарий](sim/check-amphion-live-conditions.mts) запускает резервный планировщик TechSpend из Army.galaxy каждую секунду после обработки очереди. Приказы идут через OrderResearchRecipe, AbilityCommand и UnitIssueOrder. Используются текущие ресурсы, время, технологии и занятость лабораторий первого игрока. Доступность второго уровня определяют ReadConds и TechCan.

| Отчёт | Проверки | Вызовы WASM с совпадением в Chrome |
|---|---:|---:|
| [Xayid](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/live-spend/Xayi.json>) | 59 | 16 417 |
| [Zerg](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/live-spend/Zerg.json>) | 60 | 16 418 |

В списке намеренно первым стоит закрытый второй уровень атаки авиации. На такте 16 выбран первый уровень за 100/100. На такте его завершения выбран второй за 175/175. При потере Sunken Warren или Lair за такт до окончания выбран первый уровень брони за 150/150. Если потеряна сама лаборатория, исследование отменяется. Из отдельного снимка проверены резерв, параллельные исследования двух лабораторий, отсутствие двойного списания и допуск Hive по Alias_Lair.

Сценарий использует сохранённый каталог Amphion и тестовый мир с готовыми зданиями. В нём три заданных кандидата, один тип лаборатории, пустой список исключений и заданный резерв. Адаптер передаёт свободное здание по ссылке, подставляет его тип и не моделирует строительство, накопление газа или оценку полезности по составу армии. Прямые контрольные приказы сохранены. Для постоянного хоста очередь должна находиться в melee вместе с Galaxy, а combat должен читать открытую технологию владельца. Полная партия S168 с этой логикой ещё не проверена.

Владелец доказательств crossover-library. Повтор из tools/ai после освобождения каталога вывода по правилам рабочей области. Для старых команд этой проверки теперь также укажите MULTIVERSE_BROWSER_EXECUTABLE.

```powershell
$ai=(Get-Location).Path
$mk='C:/Projects/ModKit'
$data="$mk/.temp/Owners/crossover-library/retained"
$w='C:/Temp/crossover-library/live-spend'
New-Item -ItemType Directory -Force $w | Out-Null
$env:TMP=$env:TEMP=$w
$env:MULTIVERSE_BROWSER_EXECUTABLE='C:/Program Files/Google/Chrome/Application/chrome.exe'
$wasm="$mk/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm"
foreach($race in 'Xayi','Zerg'){
  node --import file:///C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/types.mjs sim/check-amphion-live-conditions.mts $mk "$data/amphion-tech-aliases/catalog.json" $wasm "$w/$race.json" $ai "$data/supply-forecast/complete-research-facts.json" $race
  if($LASTEXITCODE){throw $race}
}
```
