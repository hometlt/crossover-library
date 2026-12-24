# Порт для SC2: что проверить в игре

`EnginePortSC2.galaxy` написан по настоящему `natives.galaxy` и ни разу не исполнялся движком.
Без игры проверено только то, что игра проверяет при загрузке скрипта:

- синтаксис, имена и типы всех семи файлов игровой сборки (`sim/check-game-build.ts`, 0 замечаний);
- имена полей каталога, которые читает порт, есть в снимке настоящего каталога.

Ниже то, что может показать только движок. Пока пункт не подтверждён, поведение — предположение.

## 0. Сборка

- Новый ИИ не подключён ни к одному SC2Mod: файлы лежат в `tools/ai` и никем не включаются.
  Порядок включения: `PortRoles`, `EnginePortSC2`, `MapSites`, `MapAreas`, `MapRoutes`,
  `UnitModel`, `Economy`.
- Движок загружает все семь файлов без записей в `ScriptError.txt`. Проверяльщик считал
  `null` на месте строки ошибкой; движок его принимает (так делает и код Blizzard), но это тоже
  стоит увидеть.
- Глобальные массивы ядра занимают около 200 000 ячеек. Уложится ли это в память скриптов
  движка, не проверялось.

## 1. Карта

| Что | Предположение |
|---|---|
| `PointPathingCost` | Возвращает длину пути в единицах карты; отрицательное число, когда пути нет |
| `UnitTypePlacementFromPoint` | Возвращает `null`, когда в радиусе 1 места нет |
| `WorldHeight(c_heightMapGround)` | Один уровень обрыва — 2,0 единицы высоты; на рампе высота меняется плавно |
| Ресурсы карты | Все минералы и гейзеры принадлежат игроку 0 и находятся фильтрами `RawResource` и `HarvestableResource` |

## 2. Факты каталога

| Что | Предположение |
|---|---|
| Номер команды | Индекс записи `InfoArray` способности равен индексу команды (`Train1` и `Build1` — команда 0) |
| Продукт обучения | Читается как `InfoArray[k].Unit[0]`; у пустой записи счётчик `InfoArray[k].Unit` равен 0 |
| Продукт постройки | Читается как `InfoArray[k].Unit` (не массив) |
| Флаги | `Flags[KillOnFinish]` у обучения, `FlagArray[PeonKillFinish]` и `FlagArray[PeonMaintained]` у постройки читаются без ошибок и дают «1» или «0» |
| Требование | `InfoArray[k].Button.Requirements` — пустая строка, когда требования нет |
| Цена и снабжение | `CostResource[Minerals]`, `CostResource[Vespene]`, `Food` при игроке `c_playerAny` дают значения по умолчанию |

## 3. Юниты

| Что | Предположение |
|---|---|
| Пользовательское значение 63 | Индекс допустим и никем в моде не используется (в скриптах мода обращений к пользовательским значениям не найдено) |
| `UnitGroup` игрока | Включает недостроенные постройки, яйца и рабочих внутри газовой постройки |
| `c_unitStateUnderConstruction` | Истинно для строящейся постройки любой расы, включая превращение дрона |
| `UnitQueueItemGet(u, 1, 1)` | Первый предмет первой очереди; для яйца возвращает тип будущего юнита |
| Личинка и яйцо | Яйцо — тот же юнит, что и личинка (номер сохраняется) |
| `UnitQueueItemTime(u, c_unitQueueTimeRemaining, 1)` | Секунды до готовности первого предмета; нумерация предметов с 1 |
| `UnitGetProgressComplete(u, c_unitProgressTypeConstruct)` | Проценты от 0 до 100 |
| Простой | У стоящего рабочего и свободной личинки `UnitOrderCount` равен 0 |

## 4. Приказы

| Что | Предположение |
|---|---|
| Добыча | Команда 0 способности добычи — «добывать»; цель — узел минералов или газовая постройка на гейзере (не сам гейзер) |
| Обучение | Приказ без цели зданию или личинке ставит юнит в очередь и сразу списывает деньги |
| Постройка | Приказ с точкой; деньги списываются, когда строитель дошёл |
| Газовая постройка | Приказ с целью-гейзером (юнит), а не точкой |
| `UnitOrderIsValid` | Отказывает, когда не хватает денег, снабжения или технологии |

## 5. Чего в порте нет

- Цена, изменённая способностью, которая производит юнит, и улучшения игрока, меняющие цену.
- Расы C&C: постройка через сборочный цех в два шага (заказать, потом поставить).
- Номера погибших юнитов выдаются заново только после того, как израсходованы все 4096.

## Первый прогон в игре, 10.11.2026 (терраны, Newkirk)

Карта `game/PortCheckMap.galaxy`, запуск `game/run-port-check.mjs`, отчёт
`F:/MKTEMP/tib-universal-ai-next-20261110/game-port-check/run-terran-1/report.json`.

Подтверждено:
- движок загрузил и исполнил всю игровую сборку, все восемь этапов проверки дошли до конца;
- анализ карты: 14 мест баз, 12 годных, координаты совпали с имитацией; области и проходы построены,
  маршрут между стартами — 10 областей, 99 с (в имитации 10 областей, 101,7 с);
- приказы «добывать» и «обучить» принимаются; очередь и тип обучаемого юнита читаются;
- экономика за 300 игровых секунд: 12 → 30 рабочих, вторая ратуша готова к 240 с, третья строится,
  2 склада, газовая постройка с добычей; простоя рабочих после шага ИИ нет.

Найдено и исправлено, но повторным прогоном ещё не подтверждено:
- `PointPathingCost` возвращает 65536, когда пути нет или точка под зданием, а не отрицательное
  число; порт теперь переводит это в −1;
- канал вывода чисел портила добыча (минералы и газ продолжали поступать); теперь перед выводом
  юниты останавливаются. Из-за этой помехи числа первого прогона точны только до +5 и +10.

Не проверено: время производства и цены в чистых числах, высота земли (уровень обрыва),
протоссы и зерги (личинки, яйца), строительство газовой постройки дроном.

## Итог прогонов в игре, 10.11.2026

Терраны, протоссы, зерги (Newkirk, отчёты `game-port-check/run5-*`) и раса мода UPL
(`game-factions/smoke-upl2`) прошли все проверки `game/run-port-check.mjs`.

Подтверждено движком (пункты разделов 0–4):
- загрузка и исполнение всей игровой сборки; этапы анализа карты укладываются в лимит движка;
- `PointPathingCost` — длина пути в единицах карты; «нет пути» и точка под зданием дают 65536
  (порт переводит в −1);
- `UnitTypePlacementFromPoint` отказывает на занятом месте; места баз совпали с имитацией (14, из них 12 годных);
- один уровень обрыва — 2,0 единицы высоты (высоты баз 5,99 / 4,99 / 3,99 уровня);
- индекс записи `InfoArray` равен номеру команды; цена, снабжение, время, флаги читаются верно
  (рабочий 50 и 17 с; ратуша терранов 400, +15, 100 с; у зергов рабочий и оверлорд из личинки,
  создатель расходуется);
- яйцо — тот же юнит, что и личинка, и показывает в очереди будущего юнита;
- приказы «добывать», «обучить», «построить», «построить на гейзере» принимаются всеми тремя расами;
- пользовательское значение 63 держит номер юнита.

Опровергнуто и исправлено:
- «нет пути» не отрицательное число (см. выше);
- свободная личинка не всегда без приказа: создатель, не являющийся рабочим, теперь считается
  свободным, когда ничего не производит.

Найдено в экономике и исправлено по итогам игры: снабжение заказывалось на один цикл позже
нужного; для расы с личинками прогноз занижал расход снабжения (теперь учитывается измеренный расход).

Моды рас: зависимости карты игра берёт из двоичного `DocumentHeader`, не из `DocumentInfo`.
У `UED.SC2Mod` в заголовке ссылка на несуществующий `Assets\AllRaces-Assets.SC2Mod` — игра с ним не
стартует; у `Luxoria-Data.SC2Mod` ассеты только в Battle.net.

## Mod factions in the game, 10.11.2026 (batches 4-6, Newkirk, seed 1, pause at 5:00)

- A faction mod sleeps until the host sends "GAME START" and "GAME START <race>" (All Races: trigger Common Triggers of LibARMP). The test map sends them as the host does; the AI does not.
- `MeleeInitOptions()` ends the game in its first half second for a race that starts without a hall (Nod, GDI, Scrin: everyone reported as the winner at loop 8). The test map switches reveal, defeat, victory and stalemate off for all players.
- With tib-data among the dependencies the API race "Terran" is not Terran any more (the player got GDI units): the race is always set by `PlayerSetRace`.
- A build order aimed at the asked point is refused when the placeable spot lies beside it (Dragons: every order refused); `OrderBuild` now aims at the spot `UnitTypePlacementFromPoint` returns.
- A maker that does not walk reaches from its edge to the structure's edge: the Dragons hall (reach 7) does reach its geysers.
- A recipe behind a requirement is taken when the role has no other (Genetron: Node asks for a ProcessingCore).
- A builder can be called in instead of trained (UED: the headquarters drops a BeaconUED with WarpUEDBeacon; the beacon walks and builds) - from race-config.json.
- The game sizes its own window: client = render width + 256 (minimap strip) x render height, in a 16x39 frame; render 688x305 gives a 960x344 window.
- Results at 5:00: UED and Genetron pass every check (32 workers, 2 halls, supply, gas). Dragons build supply and gas, no second hall yet. Nod, GDI, Scrin only gather: their structures come from the construction yard (MCV deploys by CAbilMorphPlacement; the yard builds by CAbilSpecialize and triggers), not modelled yet.
- Every sample of a report now has `doing` (what each unit type's first order is), and the check publishes for hall, supply and extractor why the last one was not ordered (indices 188-193).

## C&C build flow and Dragons, 11.11.2026 (batches 7-9)

- Nod, GDI and Scrin put their MCV / drone ship down by the home refinery and build through the yard: at 5:00 Nod and GDI have the yard, 2 power plants (+1 unfinished), the gas refinery, 13 harvesters, supply 30/40; Scrin the platform, 2 reactors, gas, 12 harvesters. None of it is configured: the port reads it from the data (see MakePrepare and TypeDeployInto in EnginePortSC2.galaxy). They do not expand yet.
- `UnitOrderIsValid` refuses orders the engine takes (a Dragons worker told to build a hall: 216 refusals in a game; the same order through the API succeeds). The port gives the order and takes the engine's answer.
- `UnitTypePlacementFromPoint` answers from a unit's Footprint. The Dragons hall has none (only a PlacementFootprint), so every point "fitted", base sites landed among the minerals (130,19 for 132,26) and the hall could not be built there. A drop-off without a Footprint is asked about as "CommandCenter". Dragons at 5:00: 27 workers, 2 halls, 3 supply, gas, supply 30/40.
- Still failing for Dragons: the check "the worker type is the type of the starting workers" - `TechTreeUnitCount` counts 24 for 12 Plodders; a fault of the check, not of the AI.
- One launch in six sometimes fails with "SC2 API did not open port" or the connection drops (code 1006); a rerun passes.

## Army and scouting in the game, 11.11.2026 (runs army1-army10)

- The engine reads a script once, top to bottom: a function used above its definition makes it drop the whole script silently (all games "script did not run"). sim/check-game-build.ts now checks the order.
- `UnitIssueOrder` answers true for an order it then drops: a build entry whose requirement is not met (Dragons: LesserDeepOne asks for FrontierDeepOne), a place the engine will not take. The core therefore builds the asked-for structure first and only then the production structure.
- A worker whose build was dropped goes on gathering by itself and is not idle: left as a builder it is nobody's maker again. `UnitGathering` lets the economy take it back.
- Dragons structures take a walking shape ("<type>NoFootprint") by themselves once built. A type reached by a morph ability reads as the type it came from (`TypeFormOf`); what is put down to become a type (MCV) is its carrier, not a shape of it.
- C&C yard: two place abilities per yard (Place, PlaceGroup). The mod's trigger ConstructionStartSwitch - registry user data "ConstructionData" - clears "<unit>@ConstructionCompleted", frees the queue and resets the charge for PlaceGroup only. Placed with Place, the mark stays for good and a structure can be placed again every 30 s for nothing. The port passes over abilityPlace, and does not prepare at all in a yard the registry does not list.
- The Scrin drone platform is not in "ConstructionData" (Allied, Nod, GDI are): Scrin gathers and scouts, builds nothing through the platform.
- A held prepared structure is let out by its own orders (OrderPlace / OrderPlaceOn / OrderRelease), which never start a preparation.
- Results at 5:00 (Newkirk, seed 1, fog on): Terran 2 barracks 9 marines; Zerg pool 8 zerglings; Protoss 2 gateways 5 zealots; UED 2-3 teleportation nodes 7-9 Garmr; Dragons 2 lesser deep ones 6 Flamespitters; Nod 2 hands 32 militants, emissary scouting; GDI 3 barracks 18 riflemen, surveyor scouting. Scouts looked at 3-8 places, 2-5 enemy structures remembered. Nod and GDI were attacking at the end (army over 12).
- Not checked in a fight yet: defence and attack were only seen as orders given, not as battles won.

## Scrin in the construction registry, 11.11.2026 (run scrin1)

- "ConstructionData" in tib-data GameData/Support/Construction.xml now has a Scrin instance (Build, BuildAdvanced, Place, PlaceGroup of the drone platform; no abilityTrain: its train is an ordinary one). With it the mod's own triggers clear the prepared mark and free the queue for Scrin, and discarding a construction finds the right place ability (without an entry it fell through to GDI's).
- Scrin at 5:00: platform, 2 reactors, growth accelerator, 2 portals, 6 disintegrators, 12 harvesters, gas 400, explorer scouting 7 places. Nod and GDI unchanged (32 militants, 18 riflemen).
- Open: the platform held a third portal for 256 s without placing it (queue blocked, 75 s at the supply cap). Not understood yet.

## C&C construction time, harvesters, outposts, passages, 11.11.2026 (runs scrin2-3, window1-2, nodlike1-3)

- Correction to the entry above: no portal was stuck. The construction time of a yard's structure is the charge of its place command: preparing pays and starts the charge ("<unit>@ResetChargeTimeStart": 40 s for Scrin structures, 20 s power plant, 35 s hand of Nod / barracks, 75 s refinery), the "@ConstructionCompleted" mark is there from the first second and the engine takes the place order only when the charge is full. The port reads that time into the recipe (the model counted 2 s for a reactor; now 42) and asks `UnitAbilityChargeInfo(unit, command, c_unitAbilChargeCountLeft) >= 1` before placing. `UnitGetChargeRegen(unit, "<charge link>")` did not answer it (nothing was ever found ready: run scrin2).
- A yard can hold a structure and a unit at once (two queues); the port hands out whichever is finished.
- Harvesters per node are derived from the harvest ability (loads carried, time multiplier): stock workers 2 per mineral field and 3 per gas, C&C harvesters 1 and 1 (they carry 40 against 5). Nod, GDI and Scrin now stop at 9 harvesters on one base instead of 13.
- A hall with a power user behaviour (a C&C refinery must stand in a build radius) is asked about as "CommandCenter": by itself it fits nowhere away from home, all sites but the starts were invalid and the first outpost walked to the enemy's start.
- A new C&C base: the unit the yard hands out that is itself put down to become a structure (emissary, surveyor, explorer - found from the data) is sent to the site, put down 7 away from the site's centre on the side away from the resources, then the refinery is prepared and placed. Nod, GDI and Scrin have a second refinery / extractor at about 4:30.
- Structures are placed with a free step on each side (EcoFitsApart), as the Nod AI gets by asking room for a 5x5 dummy.
- The scout rests 90 s between rounds, at the watchtower nearest home when the map has one (Newkirk has 2).
- Test window: the mod switches its slim interface on for C&C players ("SlimUI_On", a second into the game), which moves and shrinks the minimap frame the stepped-game window is laid out by. The test map sends "SlimUI_Off" at 3 s; windows of C&C games now look like the others.
- Scrin still fails the check "a train order is accepted, queued and seen as the worker type" (queue 0 one second after the order); not looked into.

## Dragons' second hall, 11.11.2026 (runs dragons1-2)

- The engine takes an order to build the Dragons hall (a unit without a Footprint) at a place the player does not see, answers true and drops it; through the API the same order answers CantFindPlacementLocation although the placement query says Success. From a worker standing at the site the hall is built. Rule EcoLook: for a hall built by workers, a worker walks to a site that is not in sight (VisIsVisibleForPlayer) and is given the order when it is. Costs the other races nothing.
- The army leaves a share of a wanted hall's price that grows to all of it over 40 s (ARMY_SavingWindow), all of it at once with 6 units; none while it defends.
- Second hall started / standing: Dragons 2:30 / 4:10, Terran 2:20 / 4:00, Zerg 2:30 / 4:10, Protoss 2:10 / 3:50, UED 2:20 / 4:00, Genetron 2:10 / 3:50. Workers at 5:00: 26-32. Armies at 5:00: Dragons 2, Terran 2, Zerg 8, Protoss 2, UED 3, Genetron 2.
- The sites at (75,26) and (132,26) of Newkirk are invalid rightly: rocks stand where the hall goes.
- Reading the published numbers: every second loop, three reads each (was every loop, five reads: over ten minutes with 230 numbers).

## Army mix, 11.11.2026 (runs mix1-4, air1, dragons3; the check now runs 7 game minutes)

- The army lists up to 12 fighting units a race can get to and uses up to 4 at a time (one more every 5 army units); a free maker trains the kind furthest below its share. Anti-air kinds weigh more the more of what the enemy showed flies, and one is taken into use at once when fliers are seen and nothing in use reaches them.
- A train order whose requirement is not met (a research, an add-on) is taken by `UnitIssueOrder` and dropped, like a build order. Seen as: the maker told to train has an empty queue a step later. The kind is then set aside for 60 s and taken out of use after three drops. Before this a Dragons production structure was "ordered" a unit every second for minutes and trained nothing.
- Whether a seen enemy unit flies is asked of the unit (`UnitTestPlane`), not of the catalog.
- At 7:20 (Newkirk, seed 1): Terran 13 marines, 4 barracks (its next two kinds were dropped: they need add-ons); Zerg 11 zerglings, 6 queens, roach warren going up; Protoss 3 zealots, 6 stalkers, cybernetics core, 4 gateways; Nod 18 militants, 14 rocket militants, 8 fanatics, 3 black hands, operations centre; UED 8 strike troopers, 7 Garmr, tactics academy going up; Dragons 13 Flamespitters (run mix3); Genetron 9 Spitfires, 4 manufacturers (run mix3).
- Enemy air (run air1: three enemy Medivacs put by the base at 3:20): Protoss built a cybernetics core within 40 s and had 6 stalkers to 3 zealots at 7:20; Zerg had 7 queens to 16 zerglings.
- Money is left over at 7:20 (Terran 1865, UED 1805, Protoss 1490, Zerg 1310): production does not grow with income yet.
- One game of the last run (Dragons) started without its script and showed no units; the same map ran when started again. Like the "port did not open" launches: rerun.

## Requirement chains, spending, gas balance, 11.11.2026 (stage 1; runs stage1-a .. stage1-e)

- An entry's conditions are read by kind (have a unit / add-on on the maker / upgrade / behaviour on the maker); the core's `TechDo` follows the first missing one down to something that can be ordered: a structure, an add-on (`OrderAttach`), a research (`OrderResearch`), a change of shape (`OrderMorph`, Hatchery to Lair), a buff-giving structure the maker builds beside itself (Dragons' Augmentation Pit; race config `buffs`, else a structure of the maker whose id begins with the behaviour's id).
- `unit` is a Galaxy keyword: a parameter of that name breaks the whole file (344 findings in the build check).
- A requirement may name the shape a structure takes when finished (`LesserDeepOneNoFootprint`) or a dearer shape (`Lair`): `MakeCondWhat` gives the type it is counted as, `MakeCondForm` the shape itself; a shape that costs more than the plain type is ordered as a morph, one that costs the same comes by itself.
- An add-on order is taken and dropped when there is no room beside the structure (25 orders, 1 tech lab in run a). Structures that build add-ons are now placed only where the add-on fits too (`AttachRoom`, unit fields AddOnOffsetX/Y); a maker that did not start its add-on within 3 s is not asked again.
- A chain must not wait for a free maker: with all barracks training (or no larva at that moment) nothing was ever unlocked (Nod never built the Operations Center, Zerg never ordered the Lair). Only what hangs on the maker itself (add-on, buff) needs one; a morph makes the training leave that type alone until one is free.
- A builder that is called in (UED beacon) is not there until the economy calls it: `TechDo` leaves finding the builder to the economy.
- `EcoPlace` returns false when a standing maker is busy; the caller notes that as "no place" (the Nod count of 73 was a busy yard). When no place with passages is left, any place that fits is taken.
- Money held back for the next step of a chain is not spent on units (unless the base is under attack); minerals piling up with gas short bring a gas-free unit back into use; the cheapest unit gives way to a dearer one only when everything in use can be trained and gas is left over too.
- Opening new kinds only after 6 army units (run d) left 1000-2000 minerals unspent: taken back.
- At 7:20, run e (Newkirk, seed 1): Terran 5 reapers, 3 hellions, 2 marauders, 1 marine, ghost academy, 255 minerals left; Zerg Lair, hydralisk den, spire going up, 8 zerglings, 590 left; Protoss 5 units of 4 kinds, robotics, stargate going up, 570/486 left; Dragons 4 kinds incl. Horned Magus (pit) and Fleshrender, 65 left; Nod 10 fanatics, 4 black hands, 16 militia, air tower, 1095 left; UED 9 units of 6 kinds, 1670 minerals left with 17 gas.
- Open: armies at 7:20 are small (5-30 units) - production capacity, not money for most; UED, Nod, Zerg ended gas-starved with one gas structure (the balance looks every 10 s and gas ran out late - not seen reacting for them); Protoss idle-worker check 53 > 40; the Dragons check "worker type is the type of the starting workers" reads 24 against 12 (TechTreeUnitCount by name, not the AI); only the first branch of an "or" requirement is read; a third base is left to the strategy stage.

## Enemy knowledge, strength, attack decision, support units, 12.11.2026 (stage 2; runs stage2-a .. stage2-e, Terran vs Medium AI, 10 min)

- Runner options: `--seconds=860` (game seconds = loop/16 the AI plays), `--frames=5,10` (minutes of the game clock = loop/22.4: minimap, base and army frames through the API render interface, no screen capture), `--render=1024x640`, `--difficulty=Medium`, `--hide` (window hidden with ShowWindow(SW_HIDE); the API keeps rendering, frames arrive). The modkit-dev MCP of C:/MODDING/.mcp.json is an extension-repository scaffolder, not a game session; the modkit SC2 testing provider is unregistered.
- Graphics set to minimal in Documents/StarCraft II/Variables.txt for the tests; the user's settings are in F:/MKTEMP/tib-universal-ai-next-20261110/Variables.txt.before-lowgfx-20261112.
- `libCCAI_port_TypeGatherers` answers 2 for any type (a default for nodes): never use it to tell a worker; `TypeGathers` (has a harvest ability) does. With it, the enemy was never "seen" (known worth 0) in run b.
- What the enemy fights with: per type the most seen at one time over 240 s, worth = minerals + 2 * gas. Decision: go with >= 12 units and worth >= 1.5 x the enemy known; come back down to 4 units or when the enemy in sight around the front (14) is worth > 1.3 x what of the army is within 28 of the front; 45 s calm after a retreat. A log of the last 8 plan changes is published (300-316).
- Gather mode now recalls units on a plan change (before, only idle units were sent back: a retreat did not recall anybody).
- A maker that can train nothing in use (barracks without a tech lab) trains the cheapest thing it can while money lies unspent: before, 4 of 5 barracks stood idle with 2120 minerals at 10:28 (run c); after, 200 minerals at 10:28, supply 118/142, army up to 43, both bases held (runs d, e).
- Open: the army swings (5 attacks, 4 retreats in 7 minutes): fast units run ahead and meet the enemy alone, the rest is more than 28 away. That is stage 3 (move as a group, wait for stragglers). Gas piles up at the end (1000) with gas units held back by add-on conditions.

## Moving as a group, a look before an attack, 12.11.2026 (stage 3; runs stage3-a .. stage3-d, Terran vs Medium AI, 10 min)

- An attack is led by a group point: it moves on 8 along the route (next passage first) once 3/4 of the army's worth stands within 8 of it, or after 20 s; every unit attack-moves to the point. Met enemy (worth >= 200 within 14 of the point): the point goes to the nearest of it. Within 12 of the target everybody goes in.
- Before an attack, when no enemy fighting unit was seen for 90 s and no look was taken for 90 s, the cheapest army unit runs to the target (at most 45 s); the army waits (why 7).
- Only fighting enemy units worth >= 100 by a base call the army home: a single enemy flier by the main kept 43 units at home for minutes (run c).
- The shared modkit projection (`projectGalaxyRuntime`) takes at most 256 functions with bodies: the sim program reached 258 (all of core + SimEconomy stubs + ACCESSORS) and the sim refused to start. Merged the look step into ArmyLooked and dropped the unused UpgradeDone stub (256). Next additions to the core need room: drop unused accessors in runtime-map.ts or ask the owner about the bound.
- Two launches in a row "did not open port" while the machine was loaded (the sim compile took 56 s instead of 1.4 s); alone the game started.
- Results at 10:28: run b2/stage2-e (before): 5 attacks, 4 retreats, army never left home for long. Run c: 2 attacks, 1 retreat, 35 advances, 91 s waiting, then held at home by the flier. Run d: one attack at 504 s (6:00 on the clock) with 1900 vs 1200 known, no retreat, 32 advances, 161 s waiting, army of up to 65 in the enemy main at 10:00, supply 140/158, 10 enemy structures known.
- Open: units made after the army left walk to the group one by one across the map (seen on the 10:00 minimap); a reinforcement batch at the rally is the next step. Gas piles up (805).

## Reinforcements in batches, 12.11.2026 (runs reinf-a, reinf-b, Terran vs Medium AI)

- Every unit carries the number of its wave. The army that goes is one wave; what is made afterwards waits at the rally and goes as a batch of 6 (or whatever waited 45 s), one batch at a time, led by its own point under the same rule as the army (3/4 within 8, else on after 20 s), and joins the army within 12 of the army's point. The army's point moves on by the worth of the army proper, not of the batches.
- `wave` is a Galaxy type keyword (like `unit`): a local of that name breaks the file.
- ArmyAdvance now takes the point to move and leaves the new one in ArmyStepX/Y (no new function: the sim is at the bound of 256).
- Results at 10:28 (both runs alike): 2 attacks, 1 retreat, 47 advances, 6 batches sent, 37 units joined, 5 waiting; supply 115/134; the 10:00 minimap shows groups, not a string of single units across the map. The army frame now centres on the thickest group (the unit with most others within 10): 23 of 26 together at 8:00, 14 at 10:00.

## Gas no longer piles up, 12.11.2026 (run gas-a, Terran vs Medium AI)

- Workers were never taken off gas when the balance lowered the gas room: the economy moves a worker off an over-full node only when another node has room, and with the mineral lines full none had. A gas structure over its room now gives its workers back anyway (a mineral node takes one more, as EcoPick allows).
- Gas left over (> 300): one maker without the add-on its gas units ask for is held back from training (one at a time, every 30 s at most) until it gets the add-on (published 289).
- Result: gas 20-210 the whole game (was 500-1000 from 6:00), 207 at 10:28, minerals 25; supply 119/142, army up to 46. The hold-back rule never fired (gas stayed under 300): the gas went into reapers (25 of them) instead of tech labs, marauders and ghosts - what to make of the gas is the counter-pick stage's question.

## Counter-picking by armour, bonus, splash and air, 12.11.2026 (stage 4; run stage4-a, Terran vs Medium AI)

- `libCCAI_port_TypeHits` now returns a sum of bits: 1 hits ground, 2 hits air, 4 bonus vs armoured, 8 bonus vs light, 16 splash, 32 armoured, 64 light, 128 massive. Bonus and splash come from following each weapon's effects (DisplayEffect and Effect, then EffectArray, PeriodicEffectArray, AreaArray[].Effect, CaseArray[].Effect, Impact/Launch/Initial/Final/ExpireEffect, CaseDefault; 24 a weapon) to CEffectDamage `AttributeBonus[Armored|Light]` and `AreaArray[0].Radius > 0.3`, or any CEffectEnumArea. Stock: marauder vs armoured (PunisherGrenadesU), hellion vs light + area (InfernalFlameThrower via EnumArea), tank area (CrucioShockCannonBlast).
- The core knows what the enemy is made of (worth: armoured, light, flying, with a bonus vs armoured, vs light, and how many units). `ArmyFit(player, traits)` scores a unit -30..60 against that; it raises a unit's share of the army, picks the next kind to take into use (fit * 100 - OptScore / 10), and lets the worst-fitting kind in use give way to one waiting that fits 10 points better.
- Run stage4-a (enemy at the end: armoured 1250, light 1650, air 600, 28 units): kinds in use Ghost (vs light, fit 18), Thor (splash, air, fit 32), Hellion (vs light, splash, 22), Hellbat (splash, 9); 4 barracks tech labs and a factory tech lab built for them (one before); army of 47 at most, worth 7100 against 3550 known, in the enemy main at 10:00.
- The sim is at the 256-function bound again: Sim_AreaGround dropped from runtime-map.ts, ArmyKey inlined.
- The scout check read ScoutLegs, which starts again with every round: a round that ended just before the check read 0. The test publishes ScoutLooked (all places over the game) now.

## Map control, 12.11.2026 (stage 5; run stage5-a, Terran vs Medium AI)

- `WatchStep` (every 5 s): up to 8 places worked out once - the watchtowers, the two free bases nearest the enemy's start, the middle passage of the route between the starts. Watchers: a supply unit that is not a structure and does not fight (an overlord) first, else the cheapest army unit, one per 8 army units (none while defending). A place whose watcher died rests 90 s. Enemy fighting units worth >= 300 within 12 of a watched place: an alert (count, time, place; for the strategy stage). Enemy bases known: remembered structures that take resources in (TypeDropOff).
- Room under the sim's bound: ArmyOptionMaker and TechPrice inlined (the "no option of the maker ready" diagnostic, 261, is gone); 255 functions with bodies now.
- Run stage5-a: 5 places (2 towers, 2 enemy expansions, the middle), 8 watchers sent, 4 lost, 4 watching at 10:28, 3 alerts (last at 779 s), 2 enemy bases known, 14 places scouted; army 44 at most, 3 attacks, 2 retreats. The 10:00 minimap shows the centre and the top tower in sight (at 5:00 only the centre).
- Not done here (faction kit, stage 7): mines, creep tumors, units called for a while; no reaction to alerts yet (stage 6).

## Strategy: front base, more bases, defences, recall, 12.11.2026 (stage 6; runs stage6-a, stage6-b, Terran vs Medium AI)

- `StrategyStep` (every 5 s): the front base is the own base nearest the enemy's start; the army's rally moves to its passage when the front changes. Another base (4 at most) after 300 s when the workers fill the bases (workers + 2 >= capacity) or minerals > 800, the army is worth >= 80 % of the enemy known and it is not defending; 120 s between. Defences: a structure that fights and that a known type builds (hitting ground unless the enemy is mostly air), 2 at the front base while the enemy is known to be stronger (120 %) or an alert came in the last 90 s; placed at the front base through `ArmyPlaceSite`. Recall: an alert worth >= half the army nearer the front base than the army's point calls the attack back (why 8).
- The sim is at 256 functions with bodies (the bound) again.
- Runs stage6-a/b (identical): 4 bases at 7:51 (were 2 in every run before), 70 workers, supply 136/164 at 10:28; no defence type found for Terran against ground (the missile turret hits air only - right); 2 watchers only this time, no alerts, so no recall seen.
- Open: minerals pile up with 4 bases (1245-1560 from 8:30): 2 barracks and 2 factories stood idle at 10:28; 10 train orders were taken as dropped and their kinds set aside (469 "left alone"); a new maker waits until none is idle. Adding makers every 10 s while minerals pile changed nothing (the idle ones block it). Next: find why those orders count as dropped, and let options set aside come back after a while.

## Idle makers, 12.11.2026 (run idle-a)

- An add-on going up counted as "has an add-on" (UnitAddOnChild is there before it is finished): the hold on the barracks was let go, it was told to train, the engine dropped the order; three drops put the kind (marines) out for good. Now: a maker rests (UnitRestUntil) while its add-on goes up (the add-on's build time + 3 s) and 15 s after a dropped order; a kind is set aside 15 s per drop and 180 s after three in a row, a taken order wipes the count; resting makers do not block a new maker. Run idle-a: 0 dropped orders (were 10), 7 barracks and 4 factories at 10:28 (were 5 and 3), supply 149/172, 720 minerals left (were 1245). Every option's state is published (340-399).

## Elite opponents in mirror matches, 12.11.2026 (runs elite-mirror-a .. f)

- On these maps (Newkirk, Amphion) the game does NOT take the computer's race and difficulty from CreateGame: Newkirk always gave Random/Medium, Amphion Terran/Medium (probe: ResponseGameInfo playerInfo). Every earlier "Medium Terran" game was Medium with a random race (Zerg on seed 1).
- PlayerSetDifficulty(2, 7) in the map script before MeleeInitAI works (Elite Zerg played as Elite). PlayerSetRace(2, ...) does NOT: the game loads the melee AI scripts of the races the lobby gave out, and a computer turned into another race does nothing (an "Elite" Terran and Protoss that never built a thing). On Newkirk the seed picks the random race: 1 Zerg, 2 Zerg, 3 Terran, 4 Zerg, 5 Protoss, 6 Zerg, 7 Protoss, 8 Zerg (probed with player 1 Protoss). Runner: `--difficulty=VeryHard --opponent=same --seed=Terran:3,Zerg:1,Protoss:5`; the map reports the opponent as the game has it (published 108: difficulty * 10 + race).
- Reading report.json while the runner renames it fails the rename on Windows (EPERM) and ended two games; save() now swallows that. Do not poll report files during a run.
- Three games at once crashed while loading with "Core: out of memory" (GetLastError 1455, paging file) when the machine was busy; rerun worked.
- Results at 10:28 against Elite (VeryHard): TvT survived and traded - army up to 40, worth 7700 against 5050 known, 3 attacks, 2 retreats, fighting in the centre at 10:00. ZvZ lost: our army gone by 10:28, Elite on 5 bases against our 2 (38 spine crawler orders, little army). PvP lost: Elite came with 8 stalkers at 5:00; we had 3 nexuses by 4:45 with 4-5 units and one assimilator until 5:42; no workers left at 7:51.
- What Elite exposes: (1) the strategy takes bases as "safe" when no enemy army has been seen (FoeValue 0) - greedy against an unscouted timing; (2) gas starts at one structure (the test sets EcoGasWanted 1) and grows slowly; (3) the army is small until 5:00; (4) defence structures are ordered many times without standing (orders counted, not structures).

## Against Elite: safer bases, gas, makers; faction modules for Zerg queens and Protoss warp gates, 12.11.2026 (runs elite-fix-a .. d, elite-fx-a)

- A third and further base needs an army worth 1000 per base beyond the second; none while the army is behind an expected curve (8 worth a second from 240 s until 600 s) or behind the enemy known; minerals > 1500 buy a base anyway (a Zerg short of larvae). Holding workers back as well (tried: no workers beyond 16 while behind) starved every race (25 SCVs all game) and was taken out.
- Gas: one structure a base from the second base, two a base while the army uses gas and gas does not pile up.
- A maker going up no longer holds the next one back while money piles up (a Protoss had two gateways at 5:00 with 1300 minerals).
- Warp gate research turns gateways into warp gates (counted as gateways through the forms, but their train ability is a warp-in at a point): Protoss production stopped. Now a faction module runs them.
- Faction modules (`tools/ai/factions/`, game build only, not in the sim): each registers a trigger for the host's "GAME START <race>" and acts for players the core plays. `Factions.galaxy` (libCCAI_fx_Init, called at map init), `ZergQueens.galaxy` (an injector per hatchery, creep tumors towards the enemy, Transfusion of hurt units, defence on creep, follow the army only on creep, hatcheries + 2 queens up to 8; the core leaves support units to it: libCCAI_FxSupport), `ProtossWarp.galaxy` (warp gate research at a free core; every warp gate off cooldown warps in the gateway unit furthest below its share at a free spot by the pylon nearest where units are needed - the defended place, the army's point while attacking, else the rally; warp gates rest in the core).
- Run elite-fx-a at 10:28: TvT 146/164 supply, worth 4900 against 4250 known. ZvZ (was lost every time): 34 injects, 37 creep tumors, 11 queens, 66 drones, 15 mutalisks, supply 135/184, worth 4900 against 4375, minerals spent (125), creep across our half of the map. PvP still lost by 7:51: Elite came at 5:00, the warp gate research was ordered but no warp gate stood yet - the module is not yet seen working. Queens trained by both the core and the module (11 for 4 hatcheries): the core now leaves support units a module looks after.

## PvP against Elite, 13.11.2026 (runs elite-pvp-a, elite-pvp-b)

- Changes: a new maker may go up while another is still building when money is over ARMY_Spare (400), spaced 10 s; new kinds bought with spare money only once the army has AttackAt units or after STRAT_ArmyUntil; chrono boost in ProtossWarp (core while it researches the warp gate, else a busy gateway / robo / stargate / warp gate on cooldown, else a busy nexus); warp-ins skip pylons with enemies within 9 (units warped one by one by the fight all died); the army gathers at home when the enemy threat is worth over 130 % of it, instead of meeting the enemy where it stands.
- Run elite-pvp-b at 10:28 against Elite (VeryHard): PvP survived for the first time (lost by 7:51 in every run before): 88/134 supply, 7 warp gates, worth 3325 against 7500 known, 1 attack, 1 retreat, Elite pushing the natural at 10:00 and held there. TvT 128/180, 70 SCVs, worth 3450 against 4000, 3 attacks. ZvZ 112/146, 63 drones, 32 injects, 19 tumors, worth 2625 against 3600.
- Open: the Protoss is short of minerals (43 probes, 50 minerals at 10:28, 3461 "no minerals"), its natural nexus was still building at 10:00; pw_Warped counts 388 orders for at most ~100 possible warp-ins (7 gates, 20 s cooldown) - orders are taken and then fail (spot, cooldown check, or money spent by the core in the same second); zq_Trained counts 136 queen orders for 5 queens - same kind of count. Defence orders (38 cannons, 37 spines) still counted as orders, not structures.
- The Runtime sim could not run: the core compiled (388 functions, composition verified) but the kernel refused to start (`kernel-abi-unsupported`); multiverse/runtime/host has someone else's uncommitted changes. Rerun the sim once that settles.
- Protoss economy (run elite-pvp-c, 13.11.2026): the Protoss was held at two bases because the warp gate module spent every mineral as soon as a unit was affordable, past the money the core keeps for supply and for a base being saved for (EcoReserve + EcoSaving: the army's `keep`). The base limit was 3 from ~8:00, the third nexus went down only at 14:10 (published seconds). Now the core leaves its keep in `libCCAI_ArmyKeep[player]` (a global, no new function: the sim bound holds) and ProtossWarp and ZergQueens spend only above it. Result at 10:28: third nexus started at 700 s (was 850) and done by 790, a fourth under way at 850; 54 probes (were 43), capacity 74 (44), income 2027 (1921), supply 97/141 (88/134); warp orders 222 (388). Still open: Elite's stalker push at ~5:20 game clock kills the natural nexus in every PvP run (36 probes down to 30, rebuilt by ~6:30) - a defence matter, not money.

## Warp-in in the core, attack targets, routes, front base, 13.11.2026 (runs elite-core-a .. h)

- Warp-in makers are the game port's, for any race: a type with a CAbilWarpTrain ability (its warp form, e.g. WarpGate) is still counted as its first form (Gateway), and OrderTrain on it warps the unit in at a free place 3-4 from the finished power source (a unit whose type has a CBehaviorPowerSource behaviour, reach >= 4.5) nearest `libCCAI_port_WantX/Y[player]` (PortRoles; the core sets it every step: the defended place, the attacking army's point, else the rally), skipping sources with enemies within 9. The warp entries are NOT makes of the warp form (tried: the core took the warp gate for a maker of its own it cannot build; stalkers and adepts were never turned on). Busy while it cools down: the port remembers the order (WarpUntil by uid) for the entry's Cooldown.TimeUse or Charge.TimeUse (Legacy of the Void: Cooldown 0, Charge 28), at least the unit's train time; UnitAbilityGetCooldown read 0 and every warp-in counted as a dropped order, three drops turned the kind off. ProtossWarp keeps only the warp gate research and chrono boost. A structure with an order of its own (a morph, a lift) counts as busy (UnitQueue 1).
- Attack targets: ArmyAim scores known enemy structures by distance from the rally, a hall (drop-off) 40 nearer, every known enemy defence within 10 of it 30 farther: an unguarded base first. Enemy workers seen within ARMY_Final of the target draw the army's point to the nearest of them. Known defences and fighting units in sight are marked on the route graph (ThreatAdd, it existed but was never filled) and ArmyAdvance routes with caution 100.
- The next base is chosen by the engine's ground walk (PointPathingCost, round cliffs and rocks; a mineral walk is no way) from the own base's area; the route graph only where the engine gives none. The front base is the own base the enemy reaches first by that walk (was: straight distance, which made the main the front on Newkirk).
- A watch post more: a quarter of the way along the route from home to the enemy start. Xel'Naga towers: the port gives a standing spot 2 from the tower on its own cliff level (TowerCapture: Range 2.5, SameCliffLevel; a unit sent to the tower centre stopped below its platform); watchers keep within 1 of it.
- The army keeps a worker's price for the halls while the bases want workers, but not while outmatched. Outmatched by the enemy known (FoeValue > 130 % of own), the army falls back to the home base's hall instead of the front (held at the natural, a Protoss lost its army and then both nexuses to Elite's 8 stalkers at 5:20; held in the main it lost the natural only).
- Games with the same seed are deterministic: diffing samples of two runs finds the second the behaviour changed (here 270 s: the rally moved with the front base).
- Run elite-core-h at 10:28 against Elite: TvT 125/180, 69 SCVs, 4 bases, worth 2900 vs 4100; ZvZ 131/170, 58 drones, worth 3925 vs 4700; PvP 100/118, 41 probes, natural standing, 36 warp-ins, 0 dropped orders, worth 4175 vs 8075 (best PvP so far). Not seen in frames yet: a tower held, an attack going for workers (2 attacks in TvT and ZvZ, none in PvP).
- Towers and targets checked (run medium-targets-a, TvT and PvP against Medium, 13.11.2026): the check map counts, every second, an own ground unit within 1.5 of each tower spot and the tower's sight (a place 15 from the spot seen with no own unit within 11), and every enemy worker / structure / hall that died. Newkirk's two towers (106,64) and (106,110): held 317 and 399 s (Terran), 295 and 373 s (Protoss), with the tower's sight as long. Enemy losses: Terran 40 workers, 32 structures, 2 halls (the aim moved onto workers 98 times); Protoss 32 workers, 22 structures, 2 halls (67). Published at 74-79 (towers), 236-238 (kills), 321 (worker aims): 0-79 are the unit model by role * 10 (the first try at 10-25 overwrote it and failed the worker-type check).
- The Runtime sim was never broken by others: run without `CARGO_TARGET_DIR` the host takes the stale kernel in `runtime/kernel/target` (ABI 19, 02.10) and fails with a bare `kernel-abi-unsupported`. With `CARGO_TARGET_DIR=F:/MKTEMP/tib-universal-ai-next-20261110/cargo-target` (ABI 26) the sim passes with every change of 13.11 (388 functions, synthetic world, three races). Proposals to the Runtime owner: `C:/MODDING/HANDOFF_UV_RUNTIME_AI_SIM_2026-11-13.md`.

## P0 of the independent review (REVIEW_2026-11-13.md), 14.11.2026

- Telemetry (2.1): ck_Put records a writer for every number (each top-level publishing statement of ck_Check_Func is one, ck_Block); a number written by two writers is counted at 196 (must be 0), the first at 197. Moved: opponent 108 -> 179 and chrono 98 -> 178 (sites 80-111), kills 236-238 -> 118, 119, 128 and worker aims 321 -> 129 (the kinds in use at 235+a and 320+a). Publishing goes to 440 (ck_Value, reader); 400-405 new counters. Reports of earlier runs are read with their own saved MapScript, not with these numbers.
- Scouting (2.2): a look counts only when the unit got within 8 of the target alive; died or out of time is a failed look (400): retried after ARMY_LookRetry 20 s, after ARMY_LookGiveUp 2 failures in a row the army goes on what it knows and that is counted as a risk (401), as is going with nobody to send.
- Known targets (2.4): a known structure is struck off only when its own place is in sight and no structure stands there; "standing" is looked for at the structure's place, not at the army's point (the workers).
- Retreat (2.3): deciding to retreat starts ArmyRetreatUntil (30 s): units farther than 14 from the rally get move orders, not attack-moves; the retreat ends when none is out there (402) or when time runs out / the mode changes (403).
- Enemy memory (2.8): per type the most seen at once in the current and the previous half of ARMY_Memory (120 s halves); the count is the larger. No drop to what is in sight two seconds after an old peak expired.
- Warp (2.5, 2.6): an accepted warp-in order is no proof: the port waits up to 3 s for a unit of the type at the place (seen: started, 404; not seen: rejected, 405, and the maker is free again so the core sees the dropped order). Readiness: the warp's charge asked of the command (UnitAbilityChargeInfo) where the catalog gives a charge, else the cooldown natives, else the catalog time after a seen start (no train-time floor, no +2). WarpSpot tries the three power sources nearest the wanted place, and skips one only for enemies the player sees by it.
- Budget (2.7): ArmyProduce takes the money again after the tech steps (ArmyMoney: stock - keep - structures put down), one budget for the pass. Queens (2.11): the supply there is now (port SupplyCap), not the most a player may have.
- Upgrade ids (2.10): research entries are skipped where the unit model looks for a worker or a role among products.
- Runtime sim with CARGO_TARGET_DIR=F:/MKTEMP/tib-universal-ai-next-20261110/cargo-target: exit 0, "all checks passed" (388 functions).
- Not done yet (P0/P1 of the review): accepted/started/completed for ordinary training (UnitQueue still mixes an order of its own with production), unit id generations (2.12), multi-add-on (2.9), local battle estimate, typed recipes.
- P0 closed, 14.11.2026 (runs p0-close-elite, p0-close-zerg):
  - Telemetry: clearing and then filling the unit-in-use names is one writer (16 false collisions at 270). Collisions 0 in all three mirrors.
  - Production contract: UnitQueue is production only (the queue, a warp-in cooling down after a seen start); a maker not idle with nothing in production is busy with an order of its own (a morph, a lift, an add-on) and gets no training order. An order given is settled the next steps: started (it shows in the queue; counted at 406), dropped (the maker free and showing nothing), or not known while the maker is busy with an order of its own (up to ARMY_OrderConfirm 10 s, then dropped). Settled before the maker-type filter: a larva is an egg by then (ZvZ: 79 taken = 66 started + 13 dropped; it read 0 started before). The worker training in Economy keeps the queue check only: in the sim twin a larva with a parent is never idle, and the drones stopped.
  - Warp states: 0 ready, 1 asked for and not yet seen to start (busy, making nothing), 2 cooling down after a seen start (counted as making). PvP: 22 taken, 17 started, 5 rejected.
  - Unit numbers (2.12): the game twin gives a number to a new unit only 60 s after its old unit was first seen dead, and bumps libCCAI_port_UnitBorn[uid] (PortRoles); ArmyStep drops everything the core kept under a number of a newer generation (job, node, asked order, attach, rest, wave) and every player's scout / look / held maker / economy look / outpost / watcher reference to it. Not run past 4096 registrations.
  - Results at 10:28 against Elite: TvT 70 SCVs, worth 3000/3675, 98 orders all started, 1 retreat ended home; ZvZ 53-58 drones, worth 4600-5725 vs 4850-5025; PvP 24 probes (the natural and probes lost again: a defence matter for the battle estimate), worth 4350/7250.
  - Seen: a Zerg never holds a tower (0 s): its watchers are overlords, which fly; a tower needs a ground unit (review 3.2: posts need the capability to activate the object).
- Zerg towers, 14.11.2026 (run zerg-towers): TypeHits has a bit 512 "moves in the air" (CUnit PlaneArray[Air]; no new port function, the sim twin's TypeHits stays 0). The first WatchTowers[player] watched places are the towers: held only by a unit on the ground (TowerCapture takes Ground); a flier there is let go and a ground unit (the cheapest army unit) found instead; overlords watch the other places. ZvZ against Elite: towers held 540 and 367 s (0 and 0 before), tower sight as long. The game went otherwise (zerglings away at the towers): worth 2575 vs 4100 at 10:28, 32 s at the supply cap (that check failed; it failed in earlier ZvZ runs too, 18-76 s). Runtime sim passes.

## Creep tumors, games to the end, replay reports, 14.11.2026

- factions/ZergCreep.galaxy (libCCAI_zc_*, woken by "GAME START Zerg" like the queens): every second each CreepTumorBurrowed of an AI Zerg with a CreepTumorBuild charge left (UnitAbilityChargeInfo), no order and no cooldown puts its tumor at the edge of its reach (9.5 of 10): of 16 directions, on creep, placeable for CreepTumor, no building of a non-Zerg ally within 14; the one farthest from any other tumor, doubled where 6 further on there is no creep yet. Published 407 (tumors put down by tumors), 408 (ready tumors with no place).
- Games to the end: run-factions --to-end (build-port-check-map --to-end, ck_ToEnd in the prelude): the melee victory/defeat stay on (stock races only; a C&C race starting without a hall would lose at once), --seconds is the longest a game may run, the runner stops when the step answers 'ended', keeps the replay as <faction>/game.SC2Replay (RequestSaveReplay through Sc2Api.request every ~43 game s, and once more after the end: the API documents save_replay for in_game only), report.result from playerResult, no published numbers.
- Replay report (in the modkit, starcraft2/modules/replay): services/analysis/activity.js (replayActivity: per player income, army value, workers, supply, unspent, lost/killed totals over time; units made, structures started, bases, upgrades, creep tumors; fights from deaths 10 s apart with their place, the start they are by - an attack for the other player, a defence for that one - and resources each side lost in them from PlayerStats), cli/replay-report.mjs (node replay-report.mjs <replay> [--out=] [--bucket=30] [--json]: .report.json, .report.html with charts, a summary line per player). Reads header (MPQ user data), details and tracker only: self-describing, any build (98310 is not in the modkit's protocol tables; game events would need it, and an AI's trigger orders are not in them anyway). Test: starcraft2/test/replay-activity.test.mjs.
- The engine refused the whole map script (no melee start, no units for anyone, "script did not run") for `if (ck_ToEnd && ck_Race == "") { return true; }` with `const bool ck_ToEnd`; check-game-build passed it. ck_ToEnd is a plain global now. Found by starting built maps straight through the API with old and new scripts and halves of the difference (scratch script-probe.mjs: units of each player after 30 s). The first run to the end (full-elite-b) played 45 minutes of an empty map that way.

## Games to the end vs Elite, replay analysis (14.11.2026, full-elite-c)

Run: `run-factions ... --seconds=3600 --to-end`, Newkirk, mirrors vs VeryHard, seeds Terran:3 Zerg:1 Protoss:5.
Report: `node modules/replay/cli/replay-report.mjs <dir>/<race>/game.SC2Replay` (modkit starcraft2).
The replay is saved every game minute, so its last minute may be missing; the API answers the step
after the end with "Game has already ended" (now treated as the end, port-check-lib.mjs).

- TvT: **win** 16:25. Peak income 3818 vs 2479, killed 20350 / lost 11475; 4 attacks from 7:11, enemy
  bases fall at 12:21-14:39. Banked up to 8k at max supply (no spending at 200/200).
- ZvZ: **loss** 26:33. 466 creep tumors (enemy 6): creep covers the right half and centre by 15 min.
  Maxed by ~12:00 with 4 hatcheries (enemy 11), then banked up to 9.8k/4.3k while maxed; lost the
  middle fights (21:15: 13.3k vs 6k) and then the bases. Open: spending at max supply (expand,
  macro hatcheries, static defence, tech), trade only when the local estimate is ahead.
- PvP: **loss** 13:34. Adept harass at 5:05 by own base: 23 units (probes) lost for 4; production
  4.7 units/min (18 zealots, 4 stalkers in 13 min); 2 nexuses. Open: worker defence vs harass, gas
  units (stalkers) rather than zealots, the local battle estimate (P1).

## Workers leave a base in danger (14.11.2026)

full-elite-c PvP: the natural fell at 5:25 to the stalker push and all 15 of its probes died with
it (they kept mining). Core, every race:
- ArmyCommand marks an own base in danger (`SiteDangerUntil[site]`, held ARMY_DangerHold 15 s) while
  the enemy fighters within ARMY_DangerRange 20 of its hall are worth ARMY_Threat or more and
  outmatch (ARMY_Outmatched) the own fighters and fighting structures there.
- EcoNodeUsable: a base in danger is not gathered at, so the census frees its workers and EcoAssign
  sends them to gather at a safe base; with nowhere to gather they walk to the nearest safe hall.
  They come back by the ordinary rebalance once the danger is over.
- StrategyStep: with no front danger, the base last in danger (within ARMY_HarassMemory 120 s) gets
  one defence structure.
- A worker's way (to the node or the refuge) must keep ECO_FleeClear 8 from the middle of the enemy
  that put a base in danger (`SiteDangerX/Y`); else it steps ECO_FleeStep 5 away from it.
- Telemetry 409 bases that came into danger, 410 workers that left one, 411 steps away.

Results (to the end, same seeds; workers killed by the enemy by 10:00 / in all):
- harass-a (range 13, no way check): PvP 20 / 88, natural lost 5:29 again, the probes ran to the
  main through the stalkers. harass-b (way check, range 13): PvP 30 / 38, loss at 11:40.
- harass-c (range 20 + way check): PvP **13 / 92**, the natural survives the 5:05 push, 4 nexuses,
  70 probes, peak income 3902 (enemy 3728), loss at 19:24 (was 13:34). Still 7 probes die at 5:06-5:15
  on the way between natural and main. TvT unchanged (win 16:33); ZvZ drones lost 60 (was 68), loss 27:51.

## Gotcha: a function named like a global kills the script (14.11.2026)

`int libCCAI_port_TypePower(int type, int what)` next to the existing global array
`fixed[2048] libCCAI_port_TypePower` (power source radius): the game refused the whole map script
(no starting units, an empty game to the time limit); check-game-build reported 0 findings. Found
by building maps from the sources and probing them (units after 30 s). The function is TypeFight.
Before adding a name, grep the whole build for it.

## Universal AI Switch: any race for the computer, and who plays it (14.11.2026)

The game compiles the computer script (TriggerLibs/Computer.galaxy and its includes) into the map's
one script, and adds TriggerLibs/<Race>/<Race> only for the races the lobby gave out: a computer
turned into another race by PlayerSetRace has no AI. The All Races AI mod
(all-races-pvp-2/AllRaces2-AI.SC2Mod) fixes that with a Computer.galaxy that includes every race
under renamed entry points and its own AIMelee<race> switch (aiType per player, forceARCAI). Alone
(without AllRaces2-Data and the nine faction mods) its TriggerLibs kill the map's script (bisected on
pc2: data part fine, TriggerLibs part dead).

`ai/mods/make-ai-switch.mjs` builds `UniversalAISwitch.SC2Mod` (depends on Void only):
- Computer.galaxy: the stock framework, Terran/Zerg/Protoss, custom.galaxy, switch.galaxy;
- <Race>/<Race>.galaxy: the stock files (void.sc2mod) with the six entry points (DebugCallback,
  AINewUnit, AIGetScout, AIEarlyDefScout, AIWaveThink, AIMelee + race id) renamed ...Native;
- switch.galaxy: the entry points the game calls, by DataTable "UniversalAI/Mode/<player>":
  1/none the game's AI, 2 off (the map script's universal AI plays it), 3 custom (custom.galaxy
  stubs, overridden by a custom AI mod). A mod race: include its AI and add its id the same way.
Flattened and checked: the same 4049 checker findings as the stock computer script (all AI natives
the checker does not know), none new.

Test map: `ck_OppSet` (PlayerSetRace(2, ck_OppRace)) and `ck_OppMode` (the DataTable entry; mode 2
also starts ck_Opp: the universal AI steps player 2). Runner: `--opponent-ai=native|universal|custom`
adds the dependency `file:Mods/crossover-library/tools/ai/mods/UniversalAISwitch.SC2Mod` (the mod
must be at that path under the game's Mods on the machine that plays: copied to pc2).

Newkirk seeds by opponent race (no mod): see memory sc2-test-opponents (seed-races.mjs, 1-60).

## Race scripts in races/<race>/, creep up ramps, overlords, orbital, proxy pylon (15.11.2026, batch f1 on pc2)

- The faction modules moved to `races/<race>/units/` (unit control) with `races/<race>/strategy/` for race strategy when one is needed; `races/Races.galaxy` (libCCAI_fx_Init) starts them all. Build order in `game/build-port-check-map.mjs` and `sim/check-game-build.ts` (BUILD).
- Ramps: tumor places must be in sight (VisIsVisibleForPlayer: the engine refuses a tumor out of sight - the high ground beyond a ramp was never in sight, so the creep stopped at the foot). With no place at the usual gap (zq_TumorGap 8), a tumor and a queen take a place up to zq_CloseGap 4 from others if it stands at least zq_Climb 0.5 higher (half way up a ramp). With none, ZergCreep asks for the ground 13 beyond that is out of sight (zc_Blind*). Published 425 (tumors put higher up).
- `races/zerg/units/ZergOverlords.galaxy` (zo_): any unit with a toggled creep source (CAbilBehavior whose behavior is a CBehaviorCreepSource, from the catalog) turns it on with no creep under it and off with creep under it and 6 round it; a look at zc_Blind ground: an army fighter within 25 (army not attacking) or else an idle overlord, kept away 45 s (JOB_Away). Published 426/427 (on/off), 428/429 (lookers air/ground).
- `races/terran/units/OrbitalCommand.galaxy` (oc_): CommandCenter -> UpgradeToOrbital (money above ArmyKeep, queue at most 1); energy: SupplyDrop when supply blocked, ScannerSweep of the army's unseen target when the army is within 20 of it (every 40 s), CalldownMULE on a mineral field by the orbital while minerals < 600 (50 kept for a scan while attacking). Published 430-433. Before this no orbital was ever made (x1 games: CommandCenter only).
- `races/protoss/units/ProxyPylon.galaxy` (pp_): from 5:00 one power source of the supply type (PowerReach >= 4.5, from the catalog) is kept 30 from the enemy's base on the line to the rally, built by a worker off the minerals; port_WarpSpot then warps reinforcements in there while the army attacks. Published 434.
- Matrix x1 (code of 14.11 evening, VeryHard, 4 seeds a matchup): 6/36 wins - TvZ 2, PvT 1, PvZ 1, TvP 1, ZvP 1, TvT/PvP/ZvT/ZvZ 0.
- Checked on pc2 (batches f1 full games, f2 12 min, f3 15 min; VeryHard): tumors put higher up 3-7 a game, overlords' creep switched on 7 times (seen on; before a lair the order is taken but nothing happens - one try, then 30 s hold: published 435 tries), lookers sent 1-3 by air and 1 on foot; orbitals 3-4 by 15:00 (first 4:47), MULEs 10-12, supply drops 0-1, scans 2; structure lift 1 / landed 1 (a structure flies sl_MaxFlights 2 times at most: in f1 a factory flew 18 times); proxy pylon 31 from the enemy start at 7:26-10:12 (rebuilt once after it was lost); defence detachment 22 times in TvZ. Full games f1: PvT win 20:20, PvZ loss 22:10, TvT loss 28:30, TvZ and ZvT still going at 30:00. Gotcha: mineral fields are HarvestableResource (RawResource are the geysers) - the MULE found no field with the raw filter. Telemetry is not published in --to-end games: use a run with --seconds to read it.

## Early attacks (rushes), 15.11.2026 (runs e1-e6, matrix x3 on pc2)

- StrategyStep looks for a rush until STRAT_RushUntil (420 s): enemy structures known that train fighters outnumber its halls known (two barracks by one command center at 2:00), or its fighters known are worth STRAT_RushWorth (300) and at least ours. While one is expected (STRAT_RushHold 60 s after the last sign, over early once our army is worth 600 and a third more than the enemy known): no new hall (EcoRushUntil, Economy), the army waits by the home hall, STRAT_Defences defences at the front, workers stop at 16 while the enemy known is worth at least our army (EcoHoldWorkers), and money saved for a chain step goes to units. Published 438 (rushes), 439 (first at, s).
- Tried and dropped: opening the best-suited new kind at once during a rush (Zerg went for a lair and a hydralisk den, Protoss for a stargate: worse).
- Rush seeds to the end: TvT 12 / 14 now hold the 4:10 attack and last to 12:15 / 16:11 (were 6:25 / 6:32); ZvZ 2, ZvP 5, PvT 14 still die at 6-7 min (Zerg: 10 larvae idle, 1-6 zerglings; Protoss: cannons and 1-4 zealots off 5 gateways). Matrix x3: 8/36 (x2 7 + 1 unfinished): TvZ +1, the rest as x2.
- Later the same day (runs e7, e8, matrix x4): `tactics/WorkerDefence.galaxy` (wd_, universal, game build only, its own periodic trigger): before 8:00, when the enemy's visible ground fighters by a base (worth 100 or more) outweigh what fights for us there, the workers of that base fight, counted at half their worth, only when they are enough to win (else they keep away as before); back to work 4 s after the base is calm or when they stray 18 from it. Published 440 (pulled), 441 (fights). During a rush gas above 200 goes back to minerals only while no kind in use costs gas. Rush seeds to the end: PvT 14 13:34 (was 6:54), ZvP 5 12:22 (was 7:01), ZvZ 2 still 6:11 (six roaches at 4:07 against a hatchery first). Matrix x4: 7/36 (x2 7, x3 8) - games last longer, wins do not change: the gap of steps 2-3 (upgrades, composition, fights) decides them.
- New folder `tactics/` for universal unit scripts of the game build (worker defence now; phase mechanics - depots, siege, crawlers, force fields, hold position - go there).

## Step 2: upgrades and tech; holding bases (15.11.2026, runs u1, matrices x5, x6)

- `tactics/Upgrades.galaxy` (ug_, universal): from 4:00 every free structure that can research starts the research worth most to the army (worth: the player's fighters named in the upgrade's AffectedUnitArray), money above ArmyKeep; a missing requirement (armory, lair) is got by the core's chain (TechDo, one per 30 s); with 2 halls the structure whose research is worth most is built (forge, engineering bay, evolution chamber - none named), a second with 3. Published 442-444. Upgrades in the matrix: 5 -> 10 a game (the AI 11).
- ArmyTurnOn from ARMY_TechFrom (360 s): the dearer way counts for an option (tech kinds: colossi, mutalisks, hydralisks, tanks) instead of against it.
- Matrix x5 (step 2): 5/36 + 1 unfinished (x4 7). Zerg better (ZvP 1, ZvT 2), Terran and Protoss worse; peak army in losses still 5.7k vs 9.0k.
- Holding bases (user, 15.11.2026: the army ran away and gave bases up): a base is given up for the home hall only when all we have plus the defences by it is below about 60 % of what comes (ARMY_Hopeless 170, was ARMY_Outmatched 130), and the army waits by the home hall in advance only on the same terms. Matrix x6: 4/36 + 1 unfinished; defence fights trade 0.30 (x5 0.35): fighting for the base more often does not win those fights - the fights themselves (step 3) decide. Workers already leave a base in danger for the nearest safe one and gather there (EcoAssign refuge, EcoPick), and spread back when the danger is over (the overfull-node rule).

## After the analysis: step 3 reverted; roles, priority, economy; watched games (15.11.2026, w1, w2)

- Step 3 reverted (defend muster, tactics/Deploy, tactics/Wounded): matrix x7 1/36.
- Roles from the catalog (port TypeHits): 1024 spells on its own side (a target spell whose filters exclude enemies, or a spell with no target: heal, guardian shield, transfusion), 2048 spells on the enemy; only for units with EnergyMax. Such units are army options even when they do not hit (ArmyOffer); support kinds (not hitting) come on of themselves from ARMY_SupportFrom 8 units, ARMY_SupportKinds 2 at most, outside ArmyOn, share weight ARMY_SupportWeight 4.
- Share weight of a kind: 10 + fit + tech depth (OptScore beyond the unit's own price / ARMY_TechStep 150: the way's structures and add-ons). Worth a supply was tried first and put reapers on top. Kind swaps and taking kinds into use use one score (ArmyTurnScore: from ARMY_TechFrom 360 s the dearer way counts for a kind); before, a swap gave up the dearest kind in use.
- Bases: STRAT_MaxBases 6 (was 4), STRAT_ExpandEvery 90 s (was 120).
- `tactics/Casters.galaxy` (cs_): spells with no target when 3+ enemies within 7; enemy target spells on the thickest crowd in reach (3+ within 2.5, fewer than 2 of ours there). Published 445.
- `run-factions.mjs --watch=N`: one game in a 1600x900 window with the game's own interface (no render interface), stepped 32 loops at N times real time.
- Watched TvT seed 3 (VeryHard): w1 win 16:11 (trade 2.26; 76 marines, 73 reapers, no medivac), w2 win 12:50 (trade 2.03; 76 reapers, 53 marines, 3 medivacs, 3 vikings, 3 banshees).
- Fewer makers: ARMY_MakersBase - makers of one kind at most halls + 2. Kind score from ARMY_TechFrom: fit * 100 + OptScore / 2 (was / 10: the swap never beat ARMY_Better). Watched w3 (TvT 3): win 16:47, 5 bases, 13 upgrades, 23 medivacs, 28 vikings, 34 reapers; no tanks or thors.
- `tactics/Forms.galaxy` (fm_, universal): a unit with CAbilMorph forms (siege, viking land/air, hellion/hellbat, widow mine and lurker burrow, thor modes) takes the form with the most damage against the enemy's worth near (ground and air, port TypeFight), a standing form (speed 0) only with an enemy within its reach and no retreat; with nothing near the fastest form. 30 % better to change, 4 s rest. Published 446. Watched w5 (TvT 9, to 15:00): 102 form changes (hellions turned hellbats), lost the army at 14:30 attacking into sieged tanks and turrets; still no tank of ours (3 factories, one tech lab).
- `--watch` windows are brought in front (topmost); low graphics set in this machine's Variables.txt (backup Variables.txt.before-low-20261114).

## Watched TvT seed 9 series with the user (16.11.2026, runs w5-w13, --watch=4)

New universal tactics scripts (game build only): Forms (morph forms, air preferred x1.6, standing units use their way back - a liberator's instant - after 5 s with nothing in reach), Casters (area vs single target by the effect chain: CEffectEnumArea; instants not for units with forms; 12 s rest after an instant), Addons (an add-on on every maker: the one an entry in use asks for, else the one that researches; a busy maker held free for it), Raids (fast anti-light units, group of 6, at most 8 trained; targets by need = age x chance - remembered danger; an unguarded hall going up at once), Focus (worth to kill = price / life left; a dear structure that those near can finish in 6 s is finished), HighGround (the rally moved to the highest flat ground within 8), WorkerDefence also makes a worker scout deliver its cargo first. Core: retreat only when ours is below ~90 % near (ARMY_RetreatEdge), attackers not called home by a small threat, the army falls back to the front base (not the main), rocks only when too weak to attack, support units 1 per 6 fighters at weight 2, tech depth weight /75, buildings not in a base in danger (the safest base instead), no hall where enemy fighters stand. Orbital scans only for the look before an attack.
Results (seed 9): w6 L 15:04, w7 L 18:32, w8 L 13:55 (reactors), w9/w10 L 21:10, w11 L 14:15, w12 L 23:08, w13 W 16:51 (trade 2.09, 11 attacks).
- Drops (tactics/Drops.galaxy: transport = flier with CAbilTransport; load Load 0, unload at UnloadAt 2, back with UnloadAll 1; site by the raids' need; back and mark danger when defended; back and unload when the bases are attacked) and surrender (tactics/Surrender.galaxy: from 8:00, army < 15 % of the enemy known and < 1500, workers < 12 or < 35 % of the most, a base in danger or no hall, for 40 s -> "gg" and GameOver defeat). Raids chain to the next site when nothing is left to hit; back only at 120 % danger or when the bases are attacked.
- A/B on TvT seed 9: with raids and drops w15 L 13:12, w16 L 13:41 (2 bases each); with both switched off in Races.galaxy (commented, 16.11.2026) w17 W 15:48 (trade 3.34, 4 bases). They take the army's units too early: they stay off until they only take what the army can spare.

## Early tech, tanks, third base (16.11.2026, runs t1-t4, TvT seed 9, hidden)

- Comparison with the native Terran (replays w19/w22/w23): its factory 1:40, tech lab 2:25, first tank 3:17, starport 4:15, 3 bases by 6:00, 5 halls by 12:00, 3-4 barracks; ours had barracks 2:02, 6 barracks by 5:00, factory 5:08, no tank at all, 2 bases until 8:40, workers flat at 38 from 4:00 to 6:00 (two bases saturated, no third).
- Telemetry (10:00 run t1): the siege tank was in the option list (15 options), ready, not blocked - and never came on: 4 fighting kinds were taken (marine, thor, banshee...) and a swap wanted ARMY_Better 1000 over the kind it replaced, which a tank (way cost 1550) never had over a marine. Now ARMY_MaxOn 6, ARMY_Better 400 (t2: the tank came on, first tank by 10:20).
- t4 (to the end): ARMY_TechFrom 150 with a path cap until 8:00 (ARMY_TechDeep 480, ARMY_EarlyPath 2200: tank yes, thor / battlecruiser / banshee no), a second kind opened from 100 s (ARMY_TechOpen), production structures capped at ARMY_MakersPerHall 2 a hall in ArmyStructure, third base gate STRAT_ArmyPerBase 500 / ArmyRate 5 / ExpandFrom 240. Result: factory 2:50 (was 5:08), first tank 4:37 (7:02), 7 tanks by 8:00, 14 by 10:00, 3 barracks (6), third hall 7:02 (8:45), thor 10:23, battlecruiser 10:49; still lost 17:01 (trade 0.36; army 6125 vs 9600, income 3694 vs 4641, 63 workers vs 70).
- Option telemetry (340-399, names) covers 12 of the 15-30 options only.

## Stock tactical AI: does it run for our player? (16.11.2026, probes p1, p2)

- The game ships Blizzard's tactical AI: TriggerLibs/Tactical/TacticalAI.galaxy + TactTerrAI/TactProtAI/TactZergAI (about 60 AIThink<Unit>(player, unit, scanGroup) functions: force field, guardian shield, storm, fungal, feedback, nuke, snipe, yamato, cloak, auto-turret, MULE and scan, medivac, liberator, widow mine, cyclone, ultralisk, infestor, viper ...), attached to unit types by the unit data field TacticalAIThink (libNtve_gf_SetTacticalAIThink sets it for a custom type), and an engine-native one (TacticalAI = SiegeTank, Oracle, Reactor). No stim for marines/marauders in them.
- Probe (the test map sets TacticalAIThink of the SCV to its own counting function for players 1 and 2): the engine calls it for the computer player only - player 2 (native AI): 2805 calls in 180 s; player 1 (the API client, a "user" slot): 0; player 2 run by the universal AI with the native AI off (opponent-ai=universal): 226 calls. So in a real game, in a computer slot, the stock tactics run next to ours; in the test games (player 1 a user slot) only ours run.
- Decision (user, 16.11.2026): our unit scripts leave units to the stock tactics in a computer slot: libCCAI_fm_Stock(p, type) (Forms.galaxy: PlayerType computer and a TacticalAIThink or TacticalAI field in the unit data) is checked by Forms, Casters, Cloak, Siege and Hold. Kept ours where there is none: stim, raids, drops, hold, static defence, upgrades, paths. The probe is removed (telemetry 462 now: 1 when the slot is a computer's).

## Observer mode of the harness: both bots in computer slots (16.11.2026, run ob1)

- `run-factions.mjs --observer`: the API client joins as an observer (the API's own observer mode: CreateGame with two computers and an Observer, `computerPlayers` + `observedPlayerId: 1`; an observer takes no slot, sees the whole map, needs no dummy unit or diplomacy). Player 1 is then a computer's slot too: the map script (`ck_Observer`, `ck_P1Race`, builder `--observer --p1-race=`) sets player 1's race and the switch mode of player 1 to 2 (the universal AI, the native AI off for it) and the UniversalAISwitch mod is a dependency; player 2 stays the game's AI (or `--opponent-ai`). The harness reads the observed player's numbers and units (`api.observedPlayerId`).
- ob1 (Terran vs Terran, seed 9, 240 s, hidden): script alive, stage 7, telemetry readable, telemetry 462 = 1 (computer slot: the stock tactical AI runs for our units, and our scripts leave units that have it to it, see Forms.galaxy libCCAI_fm_Stock). The one failed check was "a fighting unit trained by 240 s" (the early tech opening delays marines).
- Probe ob3 (observer mode, 240 s): the engine called the think function of an SCV 213 times for player 1 (our bot, the universal AI, a computer slot) against 4147 for player 2 (the game's native AI): the stock tactical AI barely runs for units the universal AI plays. With our scripts yielding to it no abilities were used (the user: "abilities are not used"). So libCCAI_fm_Yield = false (Forms.galaxy): our scripts act for every unit again; the stock ones run besides where they run. Probe removed.

## Unflag, siege control, scouting, counter-picks, surplus minerals (16.11.2026, runs ob2-ob7, probes pb0/pb7)

- Why the stock tactical AI barely ran for our units: the game marks a unit a script orders as script controlled (29 of 36 units) and its tactical AI skips such units. `tactics/Unflag.galaxy` takes the mark off every second for computer players (3920 think calls against 4147 for the native AI's player, probes pb0 213 / pb7). The difficulty of player 1 was already 7; AIForceTacticalDelay is left alone. Our Forms/Casters/Cloak scripts yield again to stock tactics (libCCAI_fm_Yield = true) in a computer slot.
- Siege pairs (a form that cannot move, from the catalog): ours alone (Siege.galaxy; the game's own tactics for them switched off by Unflag: the engine's siege tactics and our pack-up fought over the same tanks, the user saw tanks deployed again and again); Siege packs on the army's point (attack group point or target, defence target, rally) farther than 20, deploys when still 2 s except while attacking (only with an enemy in reach), min 8 s deployed, 25 s no deploy after packing; Hold releases holders in attacks.
- Counter-picks: FoeSiege (enemy units known with ground range >= 7 and nothing against air): fliers that hit the ground +60 * share, ground units -40 * share in ArmyFit. Published 471.
- Scouting: a fighter (the cheapest army unit by the rally, army of 3 or more) first; workers only before 4:00 (SCOUT_WorkerUntil) or without a job; none while another unit looks (ArmyLookUnit, the raids' lookout: ScoutExtra); a worker is never made to scout.
- Surplus minerals (> ARMY_Surplus 1000): two more makers a kind a hall (structure cap and maker cap, 12 in all), the attack edge 110 instead of 150, one more defence structure a place and air defence without enemy air known.
- Observer mode (run-factions --observer) is the harness to use: both bots in computer slots. Games: ob2 TvT s9 L 24:57; ob4 stopped; ob5 TvT s9 L 37:17 (trade 0.42, 11 battlecruisers); ob6 TvZ s1 L 20:50.

## To check in a game: givers of behaviours, production rules (24.12.2026, plan steps 5 and 6)

- `UnitTechTreeBehaviorCount` and `TechTreeBehaviorCount` answer as the requirement counts: Umojan barracks inside and outside the field, Dragon beside its pit, Terran BW with a Physics Lab.
- The first reading of the givers and of the rules stays inside the operation limit of one trigger run.
- A mod with `UniversalAIProduction`: the rule shows in the AI's orders; a wrong field is named in the debug output and stops nothing else.
- A handler from a library without a dependency on ViseAI is called (`libVISE_Settings/capability/<id>`), answers at once, and `GameGetMissionTime` does not move during the call.
- `RuleTouch`: footprints taken from the unit radius really touch for structures placed side by side.
