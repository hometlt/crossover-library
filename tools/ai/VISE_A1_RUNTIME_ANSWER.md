# Ответ ViseAI на запрос UV Runtime о подключении ArmyStep (A1–A5)

16.12.2026 · Запрос: `C:/Projects/ModKit/multiverse/runtime/reports/VISE_AI_3_RUNTIME_PROMPT.md` · Эталоны: `C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-a1/` · Владелец ответа crossover-library.

Происхождение сведений: семантика портов взята из исходника EnginePortSC2.galaxy, то есть из SC2-реализации, но в этой сессии SC2 не запускался. Эталонные наблюдения Army получены под WASM (ядро f415402a) в симуляторе с подменой портов (sim/runtime-map.ts --strategy), а не в SC2. Editor не запускался.

## Файлы

| Файл | SHA-256 | Что внутри |
|---|---|---|
| manifest.json | df25a273a6a7ab8e1e924ee361e403a59f685c3dce5a3b3c2ebc0adb44d4d964 | Команды сборки, SHA всех 59 файлов пакета и исходников, отличия от установки, замер бюджета |
| packages.zip | 05135f1691f58a9b95f73367f722d68d8ea23541c36b324a6b3f26ea1c173d71 | ViseAI.SC2Mod и ViseAIData.SC2Mod пакета vise-a1, packageSet 8fb987ec… |
| a1-ports.json | d701b81928a99835bbb5f9cf9cf19563e70379950ba58284437157a524c88c00 | 53 порта A1: сигнатура, файл и строка, вызывающие функции, полный текст SC2-реализации |
| strategy-observations.jsonl | 252bbd9d4e9420dc0a857e113e91d9fdc0e865f9b121bd46c5d3d83a4df78a4d | 347 эталонных наблюдений Army, в том числе 6 приказов группы |
| budget.json | a53750973d12742b2af148415d87659f80ab1405df4155e350398d26bd9dd756 | Замер vise-closure-budget.mjs Runtime на пакете vise-a1 |
| audit.json | e34dadfc3f7e7e18039a08a143eec1c39cc5667793877613258ee2a4b80930c4 | Аудит универсальности: 49 файлов Galaxy, 0 замечаний |

## 1. Версия входов для A1

Для A1 нужен **новый пакет vise-a1**, а не capacity. В установленной поставке capacity (Army 5b9d7314) четыре функции замыкания A1 отличаются от рабочей версии: ArmyCommand, ArmyAdvance, ArmyAim и ArmyRally. В рабочей версии ArmyCommand перед продвижением вызывает ArmyReviewAdvance: при охраняемом проходе группа выбирает другой проход или отходит к точке сбора. Эталонные сценарии пункта 4 стенд проверяет только на этой логике, а старый ArmyAdvance принимает лишь как контроль с `--observe`. Для проверки привязки «приказ → движение → попадание → победа» годится и capacity, но решения о маршруте и отходе на нём будут прежними.

vise-a1 собран из рабочего дерева tools/ai: Army eca99805, Economy cb25c8b1, EnginePortSC2 без изменений. От установки отличаются только Army.galaxy и Economy.galaxy, поэтому реализация порта та же. Пакет не установлен. Сборка из каталога с исходниками tools/ai:

~~~powershell
node mods/make-ai-switch.mjs --vise-data $out
node mods/make-ai-switch.mjs --vise $out
& $tsx sim/check-game-build.ts "--vise=$out/ViseAI.SC2Mod/Base.SC2Data/TriggerLibs/Vise" "--roster-facts=$facts" "--audit-report=$out/audit.json"
~~~

Каталог фактов 314d5e01, ядро f415402a. Замер инструментом Runtime на vise-a1: A1 — 60 функций, 53 порта, 108 537 ячеек, 0 непривязанных нативов. ArmyStep с границей порта — 203 функции и 131 порт. ArmyStep целиком — 427 функций и 32 непривязанных натива.

Рабочее дерево Army.galaxy (377 712 байт) брать **не нужно**: vise-a1 — его зафиксированный снимок. Следующие изменения Army — правка последней партии на пределе снабжения ([VISE_LAST_BATCH.md](VISE_LAST_BATCH.md) после приёмки) — затрагивают только ArmyDispatch, то есть A3. О них сообщу новым манифестом.

## 2. Контракт порта

Согласен: сигнатуры libVISE_port_* — контракт между Vise и Runtime. Предлагаю константу в PortRoles.galaxy, общей для обеих реализаций порта: `const int libCCAI_PORT_Contract = 1;`, в пакете — libVISE_PORT_Contract. Подготовка Runtime сравнивает её со своей версией и отклоняет пакет при расхождении. Номер увеличивается при любом изменении сигнатуры, единиц, значения «нет данных» или правила приёма приказа. Константа не добавляет функций: проверено, что лимит 512 считает функции и формы массивов, а константы в него не входят. В vise-a1 её ещё нет. Добавлю в следующий пакет после согласия Runtime с именем. Об изменениях сигнатур сообщаю заранее, через этот документ и новый манифест.

## 3. Семантика 53 портов A1

Полный текст каждой SC2-реализации с номером строки — в a1-ports.json. Общие правила:

- **Координаты.** Единицы карты SC2, точка — центр юнита (`PointGetX/Y(UnitGetPosition)`). Начало координат в левом нижнем углу, Y растёт к северу, как в SC2. Distance — евклидово расстояние на плоскости. Passable, Connected и PathCost — наземная проходимость. PathCost в единицах SC2, −1 при отсутствии пути.
- **uid.** Слот 0..4095, хранится в собственном значении юнита. Слот освобождается через 60 с после смерти и тогда получает новое поколение UnitBorn. Army сбрасывает состояние юнита при смене поколения. Runtime должен выдавать устойчивый uid на всё время жизни и не переиспользовать его раньше, чем через 60 с.
- **ID типа.** Плотный индекс 1..2047. TypeOf присваивает его каталожному ID в порядке первого обращения, 0 — неизвестный тип. UnitType возвращает базовую форму (TypeBase), UnitExactType — текущую форму.
- **«Нет данных».** UnitX/UnitY дают 0.0, Unit*-предикаты — false, UnitType — 0 для мёртвого или неизвестного uid. Type* для неизвестного типа дают 0/false. StartExists = false означает отсутствие старта. VisibleStructureAt возвращает 0, если сооружения нет, и −1, если тип не распознан. Seen* по индексу определены только для индексов меньше результата последнего SeenRefresh.
- **Кеш в такте.** SeenRefresh вызывается один раз за ArmyStep, и Seen* читают его снимок до следующего вызова. Роспись UnitAt действует до следующего UnitCount (ArmyStep вызывает UnitCount дважды). Type*, Make* и AttachZone — факты каталога на весь матч, кешировать можно. Time — целые секунды игрового времени (`FixedToInt(GameGetMissionTime)`). Stock и SupplyUsed — текущие значения без кеша.
- **Только чтение:** все порты, кроме шести приказных.
- **Приказы.** ArmyAttackTo(uid, x, y, refresh) не возвращает значения. Если очередь пуста или юнит занят тактическим приказом, атака откладывается и повторяется на следующем вызове. KeepMove(uid, x, y) не повторяет уже выполняемый тот же приказ. OrderMove(uid, x, y) — простое движение. OrderRoute(uid, wx, wy, x, y, attack) отдаёт движение к промежуточной точке, а затем ставит в конец очереди атаку или движение к цели. OrderAttackSeen(uid, index) атакует видимую цель из снимка Seen. OrderUnmorph(uid) возвращает юнит в исходную форму. Все приказы, кроме OrderRoute с attack=false, отказываются (false), пока юнит занят тактическим приказом: окно 6 с, TacticalBusy/ExternalBusy. Отказ не меняет состояние.
- **Внутренние для SeenRefresh:** EnemyVisible, SeenSlot, SightFlies, TypeOf, UnitId. Если SeenRefresh исполняет Runtime, Vise их не вызывает. Снимок SeenRefresh: не более 128 записей, из них 104 угрозы, 16 сооружений и 8 добытчиков; лишние вытесняются по типам.

ENGINE_PORT_CHECKLIST.md описывает раннюю версию порта и для этого контракта не первоисточник. Ссылки ведут на исходник пакета.

## 4. Эталоны

strategy-observations.jsonl — вывод `tsx sim/runtime-map.ts --strategy <facts>` (runtime-map.ts d25a0fce, сценарий в строках 836–853 и 1517–1525). Под WASM 347 из 347 наблюдений совпали между контролем, рабочей версией и кандидатами этого дня.

Шесть наблюдений `{seen, guard, expected, orders, goal}` — нужный Runtime диагностический сценарий для 12 бойцов из (40, 70) к цели (85, 50) через комнату с двумя дверями:

| seen | guard | Ожидание | Результат |
|---|---|---|---|
| 0 | 2 | Дверь 3 | 12 ArmyAttackTo к (47.68, 67.77) |
| 1 | 2 | Обход через дверь 4 | 12 ArmyAttackTo к (47.20, 73.48) |
| 2 | 2 | Удержание | 12 **OrderMove** к точке сбора (20, 70) |
| 1 | 4 | Дверь 3 | Только ПВО у двери не мешает наземному маршруту |
| 1 | 5 | Дверь 4 | Неизвестный урон считается угрозой |
| 0 | 2 | Дверь 3 | Повтор после снятия угрозы |

Уточнение к запросу: при двух угрозах стенд считает 12 вызовов OrderMove (`orders = -12`), а не KeepMove. Подмена портов: SeenX = 71, SeenY = дверь + 24·index, SeenType = guard. TypeAttacks истинно для всех типов, кроме 3. TypeFight: тип 4 бьёт только воздух, тип 5 без данных. Пять наблюдений `aim` и 336 наблюдений маршрутов по 21 фракции проверяют выбор цели и звена маршрута с теми же портами. Семантику приказных портов (ExternalBusy, TacticalBusy, KeepMove, OrderAttackTo, RetryEmpty, ArmyAttackTo) отдельно проверяет sim/runtime-army-retreat.mts под WASM; повтор: `& $tsx sim/runtime-army-retreat.mts`.

## 5. Минимальная инициализация без StrategyStep

Последовательность по ViseDriver.galaxy:

1. `cfg_Apply(p)`; `ModelBegin(p)` повторять до true — модель юнитов и ролей.
2. Один раз на карту: `port_Configure("CommandCenter", p)`, затем SitesBegin/SitesStep, AreasBegin/AreasStep и RoutesBegin/RoutesStep до false.
3. `EcoBegin(p)`, `EcoGasWanted[p] = 1`, `ArmyBegin(p)`. ArmyBegin ставит ArmyPlan и ArmyMode в Gather, строит модель армии и включает ArmyActive.
4. **Обязательно** до первого ArmyCommand один раз вызвать `EcoCensus(p)`: только он ставит EcoHome. При EcoHome = 0 ArmyCommand сразу выходит. Точка сбора ставится лениво внутри ArmyCommand от сайта EcoHome.

ArmyPlan = Gather (ARMY_Gather) до подключения StrategyStep допустим: это штатное начальное значение. ArmyCommand сам переводит план в Attack при наборе ARMY_AttackAt бойцов, достаточной силе и пройденной проверке разведки (ArmyLooked) и возвращает в Gather при потерях или перевесе противника. Без StrategyStep отсутствуют решения о расширении, ранней защите и приоритете армии, а также их паузы — это приближение A1.

## 6. Размеры таблиц

Именованных констант размеров нет, границы записаны числами. Безопасно уменьшать до лимита юнитов карты только таблицы с индексом uid, если Runtime гарантирует uid меньше лимита: UnitJob, UnitNode, UnitAirGuard, UnitAirInterceptTag, UnitAsked, UnitAskedAt, UnitAskedMaker, UnitAskedEntry, UnitAttachAt, UnitRestUntil, UnitNoAttach, UnitWave, UnitBornSeen и port_UnitBorn. Это тот же набор, что `unitTables` и замена `int[4096] libCCAI_port_UnitBorn` в sim/runtime-map.ts. Проверки `u >= 4096` в Army.galaxy оставить без изменений.

Таблицы [16] индексируются номером игрока 0..15, а не числом игроков, — не уменьшать. Индекс вычисляется иначе в Opt* (player·30, 480), Model* (player·8, 128), ScoutVisited (player·64), ArmyWhy (player·10), LinkDanger (player·1024 + звено) и Foe*-контактах (player·ContactSets·ContactWays). Таблицы областей и звеньев (AreaOf, LinkDanger, AreaDanger) рассчитаны на сетку карты: менять только вместе с MapAreas.

## 7. Видимость

В A1 допустимо считать видимыми всех живых юнитов, с отметкой приближения. Сохранить надо два исключения, которые есть и в SC2-реализации: скрытые юниты и юниты в транспорте не видны. Что меняется:

- ArmyKnow и FoeLearn сразу знают весь состав противника. Растут FoeValue и оценка силы, раньше срабатывают Outmatched и отход.
- Проверка разведки ArmyLooked, по всей видимости, выполняется сразу (вывод из кода, отдельно не измерено).
- VisibleStructureAt находит сооружения сквозь туман, поэтому цель старта противника известна с начала.
- Невидимые и закопанные юниты становятся целями OrderAttackSeen. В SC2 без обнаружения они не цели.

Для выигрыша A1 приближение работает в пользу ИИ. Для сравнения с SC2 и для A5 нужна настоящая видимость.

## 8. Три регистрации событий

Для A1–A3 не нужны, их можно не исполнять с явной отметкой. Они вызываются только из libVISE_Start через fx_Init и Races.galaxy и не входят в замыкание ArmyStep. Без них:

- fc_Init (Focus.galaxy) — нет уклонения от наземных зон действия, ракет и аур противника;
- ck2_InitDamage (Cloak.galaxy) — нет реакции на урон от невидимого атакующего.

Обе подсистемы — отдельные тактические триггеры, нужны к A5.

## 9. Наблюдения от Host

Прошу в квитанции A1 на каждый такт ArmyStep, по игроку, поля с именами Galaxy:

- время;
- ArmyPlan, ArmyMode, ArmyWhyNot;
- ArmyCount, OwnValue, FoeValue, ArmyPowerKnown, ArmyPowerLocal, ArmyNearValue, ArmyMainValue;
- ArmyGroupX/Y, ArmyRallyX/Y, ArmyEnemyX/Y, цель tx/ty;
- RouteLink выбранного маршрута;
- ArmyRetreatUntil, ArmyCalmUntil;
- счётчики ArmyAttacks и ArmyRetreats.

Отдельно — каждый приказ: время, uid, тип, порт, аргументы, принят/отклонён и причина отказа Runtime. Плюс событие смерти юнита (uid, тип, время) и итог матча. Формат — JSON-строка на событие, как в strategy-observations.jsonl.

## Пробелы и запрос к Runtime

Предел 512 функций на модуль уже ограничивает разработку ИИ. Симуляционное замыкание SiteEconomyChain (sim/runtime-map.ts) занимает ровно 512 функций. Любая новая функция или новая форма глобального массива в Army, Economy или порте даёт `MV0001 pure program function count is outside UVB limits`. Воспроизведение: в копии tools/ai добавить в Army.galaxy пустую функцию, вызываемую из ArmyDispatch, и запустить `tsx sim/runtime-map.ts --research-chain-campaign <facts> out.json Nod NodArmyResearch NodOperationsCenter 1 600`. Ожидание: компиляция. Факт: MV0001, 513 функций. Сейчас обход — встраивание логики в существующие функции и переиспользование уже имеющихся форм массивов. Прошу Runtime подтвердить, что граница порта в A2 разгружает этот модуль, или указать, как планировать рост ИИ при неизменном лимите.
