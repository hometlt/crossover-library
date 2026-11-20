# RtsShared — общая зависимость RTS-модов

`RtsShared.SC2Mod` — мод-зависимость SC2 с общими механиками RTS-модов в `Mods/`.
Подключается зависимостью `file:Mods/crossover-library/RtsShared.SC2Mod` (DocumentInfo и двоичный DocumentHeader).

## Состав (этап 1, 18.11.2026)

Авиация CNC, перенесена из `crossover-tiberium/mods/tib-data.SC2Mod` без смены id и значений:

| Файл | Что |
| --- | --- |
| `GameData/Support/Air.xml` | Посадка, слоты аэродрома, взлёт, возврат, круги, ремонт/перезарядка на стоянке (`CNCAirplane*`, `CNCAirport*`) |
| `GameData/Support/AirportSlots.xml` | Маркеры слотов, высоты, `CNCAirport@InitSlot`; `CUser Airports` — схема и тестовые экземпляры (экземпляры аэродромов фракций остаются в моде фракции) |
| `GameData/TemplateData.xml` | Шаблон юнита `RtsAirplane` (бывший `CNCAirplane`); с 20.11 — весь базовый слой шаблонов, см. ниже |
| `GameData/ValidatorData.xml`, `RequirementNodeData.xml`, `Support/ScionPower.xml` | Общие шаблоны `TheCasterIsIdle`, `TheTargetIsIdle`, `CBU`, `NBU`, `##id##`, `CBU_##behavior##`, `CNC` |
| `Base.SC2Data/LibCAIR.galaxy`, `Triggers` (библиотека `CAIR`) | Galaxy авиации. Удалена ловушка `Check 2` (бесконечный цикл при числе рас ≠ 15) и зависимость от `LibTIBW`. Из форка Grey Goo (SAIR) добавлены `InitializeAircraft` и `AircraftServiceCleanup` (освобождает слот погибшего самолёта) |
| `*.SC2Data/LocalizedData` | Строки, хоткеи и имена триггеров этих записей, 12 локалей |
| `Base.SC2Assets/Assets/Icons/abilities/btn-cnc-ability-capture.dds` | Иконка посадки (копия из common-assets) |

Мод фракции добавляет свои аэродромы экземплярами `CUser Airports` и свои `@CreateSlot`/`@InitSlot`.
Карта, которой нужна Galaxy-часть авиации, подключает `LibCAIR` (`include "LibCAIR"`, `libCAIR_InitLib()`).

Проверка: отчёт `crossover-tiberium/reports/RTS_SHARED_2026-11-18.md`.

## Этап 2: общий пул энергии (18.11.2026)

Пул энергии Tiberium перенесён из `tib-data` (решение пользователя: «пул, как Tiberium»). Id и значения 39 записей
не менялись. `CNCPowerShortage` разделён: общая часть здесь, отключения способностей Nod остаются патчем в `tib-data`.

| Файл | Что |
| --- | --- |
| `GameData/Support/Power.xml`, `Support/ScionPower.xml`, `RequirementNodeData.xml` | `CNCPowerGeneration*`, `CNCEnergyDrain*`, `CNCDefense`, накопитель `GenetronPowerSupplyDummy`, `CNCPowerShortage`, `CB` и их эффекты/валидаторы; новые стеки `RtsPowerDrain`, `RtsPowerGeneration` |
| `Base.SC2Data/LibRPWR.galaxy`, `Triggers` (библиотека `RPWR`) | Нехватка: каждые 0,25 с баланс = выработка − расход; при запас + баланс < 0 — `CNCPowerShortage` на накопителе и на потребителях (запас ведут данные, см. ниже) |

Как подключить мод (не CNC):

- потребителю добавить `RtsPowerDrain`, производителю `RtsPowerGeneration`; один стек = 1/240 энергии за 0,25 с
  (подсказка Tiberium показывает ×240: электростанция GDI = 30 стеков, казарма GDI = 20);
- для нехватки C&C запустить цикл: `libRPWR_InitLib(); TriggerExecute(libRPWR_gt_EnergyCalculation, true, false);` (повторный запуск игнорируется); запас работает и без него;
- события: `RtsPower_PoolReady`, `RtsPower_LowPower`, `RtsPower_PowerRestored` (`TriggerSendEvent`), игрок — `libRPWR_gv_eventPlayer`;
  состояние: `libRPWR_gv_powerBalance[p]`, `libRPWR_gv_energyGeneration[p]`, `libRPWR_gv_energyDrain*[p]`, накопитель `libRPWR_gv_sCION_POWERDUMMIES[p]`.

Озвучка «мало энергии» и панель энергии (подсказка) остаются в `LibTIBW`: они слушают события пула.

Пул используют также Generals и Emperor (18.11.2026): их моды данных зависят от RtsShared, свои энергосети кормят
пул стеками, дефицит — `CNCPowerShortage` пула. Generals: шаг сборки `crossover-generals/tools/fix/power-pool.mjs`
(6 стеков на единицу энергии Generals), Emperor: `modkit-extensions-ea/emperor/tools/power-pool-rts.mjs`
(0,3 стека на единицу Emperor, ветряк 100 = электростанция GDI). Если карта не подключает `LibRPWR`, его подключает
библиотека мода (`include "LibRPWR"`, не `_h`: заголовок даёт объявления без определений, и скрипт карты не собирается).

## Пул энергии на данных (19.11.2026)

Запас (энергия накопителя `GenetronPowerSupplyDummy`) ведут данные `GameData/Support/PowerPool.xml`, без триггеров:

- любой юнит с `CNCEnergyDrain*`, `CNCPowerGeneration*`, стеками `RtsPowerDrain`/`RtsPowerGeneration` или `RtsPowerCapacity###`
  получает `RtsPowerUser`: он находит накопитель игрока (поиск в радиусе 500) или создаёт его и кладёт в трекер
  `GenetronPowerSupplyTracker`; при смене владельца юнит переходит на накопитель нового владельца;
- раз в 0,25 игровой секунды каждое включённое поведение меняет запас по ставкам LibRPWR: расход 5/10/15 —
  −0,0416/−0,0833/−0,1249, выработка 015/030/045 — +0,125/+0,25/+0,375, стеки — (выработка − расход)/240;
  отключённое поведение (стройка, `CNCPowerShutdown`) не тикает; ускорение производства — поведение с `RtsPowerBoostTick`;
- +0,0125 за тик, если у игрока есть выработка и нет нехватки (`RtsPowerReserveBonus` на накопителе; в отличие от
  прежнего цикла бонус идёт и при отрицательном балансе, пока запас не кончился);
- ёмкость: `RtsPowerCapacity025/050/100/200/400` на здании даёт накопителю +### к максимуму, пока здание стоит и
  достроено (стек на 0,5 с, обновляется каждые 0,25 с; гибель или отключение снимает его);
- проверки: `GenetronPowerSupplyGE###`/`LT###` для способностей юнитов-пользователей, `HasGenetronPowerBalance###`
  (требования и валидаторы игрока), `EnergyGTE###`/`EnergyLT###` — всё перенесено из tib-data.

`LibRPWR` больше не пишет энергию накопителя. Он нужен только там, где нужна нехватка C&C: считает баланс
(переменные, события, ИИ) и ставит `CNCPowerShortage`, когда запас + баланс тика < 0.
Проверено в игре (песочница Tiberium): прирост одной станции 0,55/игровую секунду, две станции дают максимум 200,
шесть потребителей опустошают запас и включают нехватку, гибель станции снимает 100 ёмкости; 13 суперорудий запускаются.
Скрипты проверок: `C:/MKTEMP/shared-rts-core/pool-{rate,suite,kill}.mjs`.

## Панель энергии (19.11.2026)

Основа — шаблоны Scion Custom Races 1.136 (`ScionResourcePanel`/`ScionGameUI`): `Base.SC2Data/UI/Layout/RtsPowerPanel.SC2Layout`
(подключён через `UI/Layout/DescIndex.SC2Layout` и `ComponentList`). В панели ресурсов: строка категорий, значок, полоса запаса
«текущее/максимум» накопителя игрока. Наблюдатель видит панель игрока под выделением, в режиме «против» — обоих активных игроков
(тот же приём, что у Scion: теги накопителей по номеру игрока).

- `LibRPUI` раз в секунду публикует для каждого игрока `libRPUI_gv_tag#`, `summary#`, `icon#`; запуск — `libRPUI_InitLib()`
  (tib-data вызывает его из LibTIBW, scion-data — из LibScio);
- строка категорий: значок + энергия по правилам C&C (×240, как в подсказке Tiberium) для выработки, зданий, обороны и ускорения
  производства (суммы `LibRPWR`, только если работает его цикл), затем изменение запаса за секунду;
- значки задаются на расу в `CUser RtsPowerUI` (`GameData/Support/PowerPanel.xml`): `Icon` (полоса), `Generation`, `Production`,
  `Defense`, `Boost`; экземпляр = id расы, иначе `[Default]`. В экземпляре расы нужно задать все поля (пропуски не берутся из [Default]).

Строка категорий стоит отдельной строкой под панелью ресурсов (подпись внутри ResourceFrame обрезается левым краем панели);
в режиме «против» вторая строка — второй игрок. Стиль подписи — `ModCenterSize16Bold` (`ResourcePanel` у Label текст не рисует).
Проверено на экране (своя SC2 через API, снимок окна): песочница Tiberium — значок и полоса «9/200», под ними «⚡60 🏭40 +0.4»;
наблюдатель с двумя игроками — две полосы «11/200» и «8/100» и две строки; Генетрон — «89/500» и «+3.6».

## Этап 3: инженеры, харвестеры, строительство C&C (18.11.2026)

Перенесены из `tib-data` без смены id и значений, каждая механика — своя библиотека:

| Библиотека | Данные | Что делает Galaxy |
| --- | --- | --- |
| `RENG` (инженеры) | `Support/Engineers.xml`: захват зданий `CNCEngineerCapture`, восстановление остовов `CNCEngineerRestoreHusk`, `CNCHusk`, вход в здание | Захват остова движением (`Capture Husk Initiated/Canceled`; пилоты — по валидатору `IsPilot` мода фракции) |
| `RHRV` (харвестеры) | `Support/Harvesters.xml`: `CNCHarvest*`, груз из 4 ячеек `CarryMinerals/HighYieldMinerals/Tiberium/Vespene/Terrazine 1–4`, макрос `CNCMineral` на актёрах полей | Подсчёт груза по видам ресурса, сдача в очиститель (`Carry*`, `CNC Harvesters Dropoff`, функции `Reset*`/`GetunitHarvestingStage`) |
| `RCON` (строительство) | `Support/Construction.xml`: очереди Primary/Support, радиус строительства, размещение `CNCPlace`, `CNCBuild`, отключение здания `CNCPowerShutdown*`, шаблон `CNCStructure`, схема `CUser ConstructionData` | Освобождение очереди при размещении (`Construction Start Switch`), отмена заказа (`Construction Discard`) |

Остаётся в моде фракции: экземпляры `ConstructionData` (способности стройплощадок домов), `IsCNCConstructionUnit`,
ускорение Nod `NodProductionBoost` и его ссылки (патчи `CNCPowerShutdown`, `CNCPowerShutdownInitialSet`),
строки `GDIMARVHarvestingField` в `CNCMineral`, объявления диктора, подсказки новых построек, продажа.

Подключение: `libRENG_InitLib(); libRHRV_InitLib(); libRCON_InitLib();` при инициализации карты (мод, вызывающий их из своей
библиотеки, подключает её `include "Lib<L>"`; прототип `void lib<L>_InitLib ();` не писать: редактор собирает один скрипт
из всех библиотек, RtsShared идёт первой, и прототип после определения даёт «функция уже определена» — карта не сохраняется).
Триггеры харвестеров созданы выключенными — мод включает их, когда начинается партия (`TriggerEnable(libRHRV_gt_CarryMinerals, true)` и т. д.).
Актёры стоковых минеральных полей получают макрос `CNCMineral` во всех модах, зависящих от RtsShared.

## Этап 4: ремонт, дроны, продажа, невидимость, приоритет команд, классы юнитов (19.11.2026)

Перенесены из `tib-data` без смены id и значений (139 записей):

| Что | Данные | Galaxy |
| --- | --- | --- |
| Ремонт зданий и управление энергией | `Support/RepairAndPowermanagement.xml`: `CNCRepair*`, знаки и звуки нехватки энергии, `NotTargetedByCNCPowerShutdown` | — (озвучка — `RANN`, ниже) |
| Авторемонт и слоты оружия | `Support/WeaponSlots.xml`: `CNCAutoRepair*`, `HasCNCAutoRepairLevel1–4`, `CNCWeaponSlot0–3` и их валидаторы/эффекты | — |
| Ремонтные дроны | `Support/RepairDrones.xml`: `CNCMaintenance*`, `NodRepairDrone*` | `RDRN`: высота дрона при ремонте и возврат |
| Продажа | `Support/Salvage.xml`: `CNCSalvage*` | `RSLV`: при баффе `CNCSalvaged` возвращает стоимость юнита × (доля здоровья + 0,75), с округлением вверх |
| Невидимость с раскрытием | `Support/Stealth.xml`: `CNCUnstableCloak` (эффект и бафф), `StealthExposure*`, `HasNoStealthExposure` | — |
| Приоритет команд | `Support/LowCmdPriorityCheat.xml`: `CNCCommandPriority`, `CNC{Low,High}CommandPriority[Cheat]`, `SuicideWithCaster` | `RCMD`: здание с баффом `CNC{Low,High}CommandPriority` получает невидимую пристройку с приоритетом −1/+1 |
| Классы юнитов | `Support/UnitTypes.xml`: шаблон `UT`, каркасы `isInfantry`, `isVehicle`, `isStructure`, `isDefense`, `isAircraft` | — |

Остаётся в моде фракции (патчами тех же записей): списки рас в `is*` (`CombineArray`), дрон `AlliedRepairBee` в
`CNCMaintenanceDrones` (`InfoArray Ammo2`), подсветка зданий фракций в `CNCMaintenanceRange`, пристройки
`AddedOnArray` читерских юнитов (здания Nod) и `SuicideWithCasterAB` в `CNCCommandPriority`, `NodProductionBoostRB` в
`CNCRepairCP` (теперь последним в `PeriodicEffectArray`), запрет продажи под контролем Юрия `CNCSalvageTargetNotCaptured`,
знак ускорения Nod `CNCPowerHighSign`, `SeekerMissileTint22TIB`, кнопка `CNCUnstableCloak`.
Кнопка `CNCSalvage` больше не наследует шаблон кнопок Nod (иконка задана явно). Иконки продажи, ремонта, отключения и
`icon-power-nobg`, модели знаков `Buff_Repair`/`Buff_LowPower` с текстурами скопированы в `Base.SC2Assets`; звуки нехватки
энергии берутся из пакетов ассетов мода. Другую модель знака мод задаёт патчем `CModel` (`CNCRepairSign`, `CNCPowerLowSign`).

Как подключить: мод добавляет свои юниты в `is*` патчем (`<CValidatorCombine id="isInfantry"><CombineArray value="..."/>`),
даёт зданиям `CNCRepair`/`CNCSalvageTarget`, свой дрон в `CNCMaintenanceDrones`, свои пристройки читерским юнитам;
`libRCMD_InitLib(); libRDRN_InitLib(); libRSLV_InitLib();` при инициализации (`include "LibRCMD"`, `include "LibRDRN"`, `include "LibRSLV"`).

## Озвучка и супероружие: настройки CUser (19.11.2026)

Библиотека `RANN` (`LibRANN`) озвучивает механики голосом расы игрока. Звуки и список супероружия задаются данными,
как аэродромы в `CUser Airports`, — Galaxy править не нужно. Схемы и шаблон оповещения — `GameData/Support/Announcer.xml`.

| CUser | Экземпляр | Поля |
| --- | --- | --- |
| `RtsAnnouncer` | id расы (`PlayerRace`); раса без экземпляра берёт экземпляр `Default`, без него — `[Default]` (зависимый мод не может заполнить `[Default]` RtsShared: проверено в игре 19.11.2026) | звуки (`GameLink Sound`): `Repairing`, `StructureSold`, `SuperweaponDetected`, `SuperweaponLaunched`, `LowPower`, `PowerRestored`, `ConstructionStarted`, `ConstructionCompleted`, `ConstructionCanceled`, `TrainingStarted`, `UnitReady`, `TrainingCanceled`, `NewConstructionOptions`, `NewRallyPoint`, `UnitLost`, `UnitUnderAttack`, `BaseUnderAttack`, `HarvesterUnderAttack`, `AllyUnderAttack`, `AllyDefeated`, `EnemyDefeated`, `UnitPromoted`; пустое поле — без звука |
| `RtsSuperweapons` | любое имя | `Structure` (юнит), `LaunchAbility` (`GameLink Abil`), `LaunchEffect` (`GameLink Effect`), `ChargeBehavior` (`GameLink Behavior`, скрытый бафф зарядки) |

Когда звучит: `Repairing` — здание игрока получает бафф `CNCRepair`; `StructureSold` — бафф `CNCSalvaged`;
`SuperweaponDetected` — достроено здание из `Structure`, слышат все остальные игроки; `SuperweaponLaunched` — исполнена
`LaunchAbility` или сработал `LaunchEffect`, слышат все игроки (каждый своим голосом). Шаблон `RASuperweaponAlert`
(`CAlert`: пинг на миникарте, звук запуска для всех) — родитель для оповещений супероружия мода.
`LowPower` / `PowerRestored` — события `RtsPower_LowPower` / `RtsPower_PowerRestored` библиотеки `RPWR` (игрок — `libRPWR_gv_eventPlayer`);
`ConstructionStarted` / `ConstructionCompleted` / `ConstructionCanceled` — эффекты стройки C&C `CNCConstructionInProgressIE` /
`CNCConstructionCompletedIE` / `CNCConstructionDiscardPrimary` и `CNCConstructionDiscardSupport` (`Support/Construction.xml`), слышит игрок эффекта.
Обучение (`CAbilTrain`): `TrainingStarted`, `UnitReady`, `TrainingCanceled` (отмена идущего обучения или магазина `ArmMagazine`; снятие ещё не начатого
заказа события не даёт). `NewRallyPoint` — приказ `Rally`. `NewConstructionOptions` — создано первое живое здание своего типа с обучением,
стройкой или исследованием (не в первую секунду игры); морфинг (развёртывание MCV) это правило не видит — мод вызывает `libRANN_gf_Announce` сам.
`UnitLost` — погиб выбираемый юнит, не здание (не чаще раза в 5 с). Под атакой (не чаще раза в 20 с на строку и игрока): `BaseUnderAttack` —
здание, `HarvesterUnderAttack` — рабочий, `UnitUnderAttack` — прочие; союзники с общим обзором слышат `AllyUnderAttack`. Поражение игрока:
союзники с общим обзором слышат `AllyDefeated`, остальные — `EnemyDefeated`. Невыбираемые юниты и игроки вне 1–15 не озвучиваются.
`UnitPromoted` — юнит повысил ранг ветеранства. Проверено в игре 19.11.2026: все события, кроме поражения игрока.

Пример для мода:

```xml
<CUser id="RtsAnnouncer">
    <Instances Id="GDI"><GameLink GameLink="CNCRepairing_GDI"><Field Id="Repairing"/></GameLink></Instances>
</CUser>
<CUser id="RtsSuperweapons">
    <Instances Id="NodTemple"><Unit Unit="NodTemple"><Field Id="Structure"/></Unit><GameLink GameLink="NodNukeStrike"><Field Id="LaunchAbility"/></GameLink></Instances>
</CUser>
```

`LaunchAbility` — способность, которую нажимает игрок на здании (у Хроносферы — телепорт `AlliedChronosphereExecute` её юнита-прицела,
у Протонного коллайдера — `AlliedProtonColliderBombardment`). Супероружие Tiberium стреляет только при своих условиях: запас пула
энергии не меньше 100 (`CB_GenetronPowerBalance100On`: храм Nod, Ионная пушка, Empire), скрытый бафф зарядки 180–360 с (Советы),
питание здания (Юрий), начальная перезарядка остальных. Проверено в игре 19.11.2026: при выполненных условиях исполняются все 13, `RANN`
объявляет 13 запусков; достройка храма Nod запускает «обнаружено».

Подключение: `libRANN_InitLib();` при инициализации (`include "LibRANN"`). Регистрация запусков читает `RtsSuperweapons`
на 0-й секунде игры (триггер `RegisterSuperweapons`).

**Панель зарядки суперорудий** (`RANN`, триггер `Superweapon Panel`, раз в игровую секунду): справа сверху под панелью энергии,
видна всем игрокам и наблюдателям, как таймеры в C&C. Строка на каждое достроенное здание из `RtsSuperweapons`: «игрок - здание: мм:сс»
или «Готово» (`UI/RtsSuperweapons/Ready`). Время — перезарядка `LaunchAbility` на здании или, если задан и дольше, остаток `ChargeBehavior`.
Условия запуска (запас пула, питание) панель не учитывает. Проверено в игре 20.11.2026 (Tiberium: Ионная пушка, храм Nod, Железный занавес).

## Ветеранство (20.11.2026)

Библиотека `RVET` (`LibRVET`), данные — `GameData/Support/Veterancy.xml`. Поведение `RtsVeterancy`: 4 ранга (новобранец, ветеран, элита,
герой) по опыту за убийства, без бонусов. Его ставят юнитам или наследуют со своими порогами и `Modification` (Generals: `GEN_CombatVeterancy*`
с порогами на юнит из Zero Hour). Опыт дают `KillXP` юнитов-жертв и поля ниже.

| CUser | Экземпляр | Поля |
| --- | --- | --- |
| `RtsVeterancy` | id расы; без экземпляра — `Default`, без него — `[Default]` | `XP1`–`XP3` — пороги рангов `RtsVeterancy` для игроков расы (0 — как в поведении; пишутся в каталог игрока на 0-й секунде, наследников не меняют); `Rank1`–`Rank3` — значок над юнитом с этим рангом (виден всем, где виден юнит); `LevelUpActor` — актёр при повышении; `KillXPPerCost` / `KillXPPerLife` — опыт убийце врага за единицу цены (минералы + газ) / максимума жизни и щитов |

`[Default]` RtsShared — стоковые значки Core `ui_battlenet_glue_coop_mutators_badges_rank1–3`. Подключение: `libRVET_InitLib();`
(`include "LibRVET"`); Tiberium подключает, Generals пока использует только данные. Проверено в игре 20.11.2026: повышение ранга, значок,
порог из CUser, опыт за убийство по цене (стрелок 30 → +30), строка диктора `UnitPromoted`.

## Отряды: шаблоны (20.11.2026)

`GameData/Support/Squads.xml`, только данные, по образцу пехоты Gestalt (`nexus-factions`). Отряд — выбираемый лидер и невыбираемые
бойцы вокруг него; погибший боец возвращается через время, лидер неуязвим, пока жив хоть один боец, снаряжение лидера переходит бойцам.
Ни один мод пока отряды не использует.

| Что | Как подключить |
| --- | --- |
| Лидер | `AbilArray` `RtsSquadQueue` и способность отряда, `BehaviorArray` `RtsSquadLeaderProtect` |
| Боец | `FlagArray index="Unselectable"` |
| Способность отряда | `<CAbilArmMagazine id="MySquad" parent="RtsSquad" member="MyMember"/>`; по умолчанию 4 бойца сразу (`InfoArray CountStart`, `MaxCount`), 4 угла (`ExternalAngle`), 30 с на бойца (`InfoArray Time`); `create` — эффект на нового бойца (по умолчанию `RtsSquadMemberCreate`) |
| Снаряжение X (поведение) | переключатель `<CAbilBehavior parent="RtsSquadEquip" behavior="X"/>`; `RtsSquadLeaderHas_X` (`parent="RtsSquadLeaderHas"`), `RtsSquadEquipOnCreate_X` (в наборе `create` вместе с `RtsSquadMemberCreate`), `RtsSquadEquipAll_X` (`InitialEffect` поведения X); у X `RemoveValidatorArray RtsSquadLeaderHas_X` — боец теряет снаряжение вместе с лидером |

Учёт: каждый живой боец держит на лидере метку `RtsSquadMemberCount` (`RtsSquadMember`: `InitialEffect`/`FinalEffect`),
`RtsSquadLeaderProtect` выключается валидатором `RtsSquadHasMembers`. Проверено в игре 20.11.2026 на тестовом отряде из стрелков GDI:
4 бойца при появлении, потеря и возврат бойца со снаряжением, включение и снятие снаряжения у всех, лидер уязвим без бойцов.

## Автодобыча газа (20.11.2026)

`GameData/Support/AutoRefinery.xml`: запас `AutomaticHarvestableVespene` (10 000), баффы `RtsAutoHarvestVespene` (4 газа за 3,15 с) и
`RtsAutoHarvestVespeneRich` (8 за 2,1 с) со снятием по исчерпанию (`AutoHarvesterFinish`), надписи «+N газа» `CNCAutomatedRefineryTextKicker4/5/8/10`.
Условия расы — в наследнике (Tiberium: `AutoHarvestVespeneNod` — нет нефтезавода Nod на тиберии и нет нехватки энергии).

## Базовые шаблоны юнитов (20.11.2026)

`GameData/TemplateData.xml` — базовый слой шаблонов RTS, перенесён из tib-data; общие шаблоны переименованы `CNC*` → `Rts*`:

- юниты `CUnit`: `RtsGround`, `RtsAir`, `RtsMissile`, `RtsObject`, `RtsStructure`, `RtsAirplane`, `RtsInfantry`, `RtsVehicle`;
- актёры `CActorUnit`: `RtsUnit` (наследники `RtsInfantry`, `RtsVehicle`, `RtsWheeler`, `RtsAir`), `RtsBuilding`;
- модели `CModel`: `RtsUnit` (наследники `RtsVehicle`, `RtsInfantry`), `RtsBuilding`, `RtsObject`, `RtsEquipment`, `RtsBuildingDeath`, `RtsUnitDeath`;
- оружие и эффекты: `RtsInfantryWeapon`, `RtsVehicleWeapon`, `RtsWeaponDamage`, `RtsABCaster` (ApplyBehavior на кастера);
  способности `RtsAbilEffectInstant`, `RtsAbilEffectTarget`, `RtsAbilBehavior`.

В шаблонах только общие строки: стандартные звуки, анимации и модели SC2. Строки фракции (иконки, портреты, пути моделей, категории
редактора, механики мода вроде `CNCUnpoweredAnim`) остаются в шаблонах фракции, например `<CUnit id="SovietInfantry" parent="RtsInfantry">`.
Поле переносится в общий шаблон только целиком: массивы актёра (`On`, `Macros`, `SoundArray`) сливаются по позиции, и часть записей
в родителе изменила бы их порядок.

Проверка: разрешённые данные tib-data (24 666 сущностей) и greygoo-data (4 601) до и после переноса совпали полностью; игровые данные
юнитов и способностей (1 918 и 9 485 записей, SC2 API) тоже совпали.
