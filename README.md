# RTSShared — общая зависимость RTS-модов

`RTSShared.SC2Mod` — мод-зависимость SC2 с общими механиками RTS-модов в `Mods/`.
Подключается зависимостью `file:Mods/crossover-library/mods/RTSShared.SC2Mod` (DocumentInfo и двоичный DocumentHeader).

## Состав (этап 1, 18.11.2026)

Авиация CNC, перенесена из `crossover-tiberium/mods/tib-data.SC2Mod` без смены id и значений:

| Файл | Что |
| --- | --- |
| `GameData/Support/Air.xml` | Посадка, слоты аэродрома, взлёт, возврат, круги, ремонт/перезарядка на стоянке (`RTSAirplane*`, `RTSAirport*`) |
| `GameData/Support/AirportSlots.xml` | Маркеры слотов, высоты, `RTSAirport@InitSlot`; `CUser Airports` — схема и тестовые экземпляры (экземпляры аэродромов фракций остаются в моде фракции) |
| `GameData/TemplateData.xml` | Шаблон юнита `RTSAirplane` (бывший `CNCAirplane`); с 20.11 — весь базовый слой шаблонов, см. ниже |
| `GameData/ValidatorData.xml`, `RequirementNodeData.xml`, `Support/ScionPower.xml` | Общие шаблоны `TheCasterIsIdle`, `TheTargetIsIdle`, `CBU`, `NBU`, `##id##`, `CBU_##behavior##`, `CNC` |
| `Base.SC2Data/LibCAIR.galaxy`, `Triggers` (библиотека `CAIR`) | Galaxy авиации. Удалена ловушка `Check 2` (бесконечный цикл при числе рас ≠ 15) и зависимость от `LibTIBW`. Из форка Grey Goo (SAIR) добавлены `InitializeAircraft` и `AircraftServiceCleanup` (освобождает слот погибшего самолёта) |
| `*.SC2Data/LocalizedData` | Строки, хоткеи и имена триггеров этих записей, 12 локалей |
| `Base.SC2Assets/Assets/Icons/abilities/btn-cnc-ability-capture.dds` | Иконка посадки (копия из common-assets) |

Мод фракции добавляет свои аэродромы экземплярами `CUser Airports` и свои `@CreateSlot`/`@InitSlot`.
Карта, которой нужна Galaxy-часть авиации, подключает `LibCAIR` (`include "LibCAIR"`, `libCAIR_InitLib()`).

Проверка: отчёт `crossover-tiberium/reports/RTS_SHARED_2026-11-18.md`.

## Этап 2: общий пул энергии (18.11.2026)

Пул энергии Tiberium перенесён из `tib-data` (решение пользователя: «пул, как Tiberium»). Id и значения 39 записей
не менялись. `RTSPowerShortage` разделён: общая часть здесь, отключения способностей Nod остаются патчем в `tib-data`.

| Файл | Что |
| --- | --- |
| `GameData/Support/Power.xml`, `Support/ScionPower.xml`, `RequirementNodeData.xml` | `RTSPowerGenerationLevel` и уровни `RTSPowerGeneration###`, `RTSEnergyDrain*`, `RTSDefense`, накопитель `GenetronPowerSupplyDummy`, `RTSPowerShortage`, `CB` и их эффекты/валидаторы; новые стеки `RTSPowerDrain`, `RTSPowerGeneration` |
| `Base.SC2Data/LibRPWR.galaxy`, `Triggers` (библиотека `RPWR`) | Нехватка: каждые 0,25 с баланс = выработка − расход; при запас + баланс < 0 — `RTSPowerShortage` на накопителе и на потребителях (запас ведут данные, см. ниже) |

Как подключить мод (не CNC):

- потребителю добавить `RTSPowerDrain`, производителю `RTSPowerGeneration`; один стек = 1/240 энергии за 0,25 с
  (подсказка Tiberium показывает ×240: электростанция GDI = 30 стеков, казарма GDI = 20);
- для нехватки C&C запустить цикл: `libRPWR_InitLib(); TriggerExecute(libRPWR_gt_EnergyCalculation, true, false);` (повторный запуск игнорируется); запас работает и без него;
- события: `RTSPower_PoolReady`, `RTSPower_LowPower`, `RTSPower_PowerRestored` (`TriggerSendEvent`), игрок — `libRPWR_gv_eventPlayer`;
  состояние: `libRPWR_gv_powerBalance[p]`, `libRPWR_gv_energyGeneration[p]`, `libRPWR_gv_energyDrain*[p]`, накопитель `libRPWR_gv_sCION_POWERDUMMIES[p]`.

Озвучка «мало энергии» и панель энергии (подсказка) остаются в `LibTIBW`: они слушают события пула.

Пул используют также Generals и Emperor (18.11.2026): их моды данных зависят от RTSShared, свои энергосети кормят
пул стеками, дефицит — `RTSPowerShortage` пула. Generals: шаг сборки `crossover-generals/tools/fix/power-pool.mjs`
(6 стеков на единицу энергии Generals), Emperor: `modkit-extensions-ea/emperor/tools/power-pool-rts.mjs`
(0,3 стека на единицу Emperor, ветряк 100 = электростанция GDI). Если карта не подключает `LibRPWR`, его подключает
библиотека мода (`include "LibRPWR"`, не `_h`: заголовок даёт объявления без определений, и скрипт карты не собирается).

## Пул энергии на данных (19.11.2026)

Запас (энергия накопителя `GenetronPowerSupplyDummy`) ведут данные `GameData/Support/PowerPool.xml`, без триггеров:

- любой юнит с `RTSEnergyDrain*`, `RTSPowerGenerationLevel` и уровни `RTSPowerGeneration###`, стеками `RTSPowerDrain`/`RTSPowerGeneration` или `RTSPowerCapacity###`
  получает `RTSPowerUser`: он находит накопитель игрока (поиск в радиусе 500) или создаёт его и кладёт в трекер
  `GenetronPowerSupplyTracker`; при смене владельца юнит переходит на накопитель нового владельца;
- раз в 0,25 игровой секунды каждое включённое поведение меняет запас по ставкам LibRPWR: расход 5/10/15 —
  −0,0416/−0,0833/−0,1249, выработка 015/030/045 — +0,125/+0,25/+0,375, стеки — (выработка − расход)/240;
  отключённое поведение (стройка, `RTSPowerShutdown`) не тикает; ускорение производства — поведение с `RTSPowerBoostTick`;
- +0,0125 за тик, если у игрока есть выработка и нет нехватки (`RTSPowerReserveBonus` на накопителе; в отличие от
  прежнего цикла бонус идёт и при отрицательном балансе, пока запас не кончился);
- ёмкость: `RTSPowerCapacity025/050/100/200/400` на здании даёт накопителю +### к максимуму, пока здание стоит и
  достроено (стек на 0,5 с, обновляется каждые 0,25 с; гибель или отключение снимает его);
- проверки: `GenetronPowerSupplyGE###`/`LT###` для способностей юнитов-пользователей, `HasGenetronPowerBalance###`
  (требования и валидаторы игрока), `EnergyGTE###`/`EnergyLT###` — всё перенесено из tib-data.

`LibRPWR` больше не пишет энергию накопителя. Он нужен только там, где нужна нехватка C&C: считает баланс
(переменные, события, ИИ) и ставит `RTSPowerShortage`, когда запас + баланс тика < 0.
Проверено в игре (песочница Tiberium): прирост одной станции 0,55/игровую секунду, две станции дают максимум 200,
шесть потребителей опустошают запас и включают нехватку, гибель станции снимает 100 ёмкости; 13 суперорудий запускаются.
Скрипты проверок: `C:/MKTEMP/shared-rts-core/pool-{rate,suite,kill}.mjs`.

## Панель энергии (19.11.2026)

Основа — шаблоны Scion Custom Races 1.136 (`ScionResourcePanel`/`ScionGameUI`): `Base.SC2Data/UI/Layout/RTSPowerPanel.SC2Layout`
(подключён через `UI/Layout/DescIndex.SC2Layout` и `ComponentList`). В панели ресурсов: строка категорий, значок, полоса запаса
«текущее/максимум» накопителя игрока. Наблюдатель видит панель игрока под выделением, в режиме «против» — обоих активных игроков
(тот же приём, что у Scion: теги накопителей по номеру игрока).

- `LibRPUI` раз в секунду публикует для каждого игрока `libRPUI_gv_tag#`, `summary#`, `icon#`; запуск — `libRPUI_InitLib()`
  (tib-data вызывает его из LibTIBW, scion-data — из LibScio);
- строка категорий: значок + энергия по правилам C&C (×240, как в подсказке Tiberium) для выработки, зданий, обороны и ускорения
  производства (суммы `LibRPWR`, только если работает его цикл), затем изменение запаса за секунду;
- значки задаются на расу в `CUser RTSPowerUI` (`GameData/Support/PowerPanel.xml`): `Icon` (полоса), `Generation`, `Production`,
  `Defense`, `Boost`; экземпляр = id расы, иначе `[Default]`. В экземпляре расы нужно задать все поля (пропуски не берутся из [Default]).

Строка категорий стоит отдельной строкой под панелью ресурсов (подпись внутри ResourceFrame обрезается левым краем панели);
в режиме «против» вторая строка — второй игрок. Стиль подписи — `ModCenterSize16Bold` (`ResourcePanel` у Label текст не рисует).
Проверено на экране (своя SC2 через API, снимок окна): песочница Tiberium — значок и полоса «9/200», под ними «⚡60 🏭40 +0.4»;
наблюдатель с двумя игроками — две полосы «11/200» и «8/100» и две строки; Генетрон — «89/500» и «+3.6».

## Этап 3: инженеры, харвестеры, строительство C&C (18.11.2026)

Перенесены из `tib-data` без смены id и значений, каждая механика — своя библиотека:

| Библиотека | Данные | Что делает Galaxy |
| --- | --- | --- |
| `RENG` (инженеры) | `Support/Engineers.xml`: захват зданий `RTSEngineerCapture`, восстановление остовов `RTSEngineerRestoreHusk`, `RTSHusk`, вход в здание | Захват остова движением (`Capture Husk Initiated/Canceled`; пилоты — по валидатору `IsPilot` мода фракции) |
| `RHRV` (харвестеры) | `Support/Harvesters.xml`: `RTSHarvest*`, груз из 4 ячеек `CarryMinerals/HighYieldMinerals/Tiberium/Vespene/Terrazine 1–4`, макрос `RTSMineral` на актёрах полей | Подсчёт груза по видам ресурса, сдача в очиститель (`Carry*`, `CNC Harvesters Dropoff`, функции `Reset*`/`GetunitHarvestingStage`) |
| `RCON` (строительство) | `Support/Construction.xml`: очереди Primary/Support, радиус строительства, размещение `RTSPlace`, `RTSBuild`, отключение здания `RTSPowerShutdown*`, шаблон `CNCStructure`, схема `CUser ConstructionData` | Освобождение очереди при размещении (`Construction Start Switch`), отмена заказа (`Construction Discard`) |

Остаётся в моде фракции: экземпляры `ConstructionData` (способности стройплощадок домов), `IsCNCConstructionUnit`,
ускорение Nod `NodProductionBoost` и его ссылки (патчи `RTSPowerShutdown`, `RTSPowerShutdownInitialSet`),
строки `GDIMARVHarvestingField` в `RTSMineral`, объявления диктора, подсказки новых построек, продажа.

Подключение: `libRENG_InitLib(); libRHRV_InitLib(); libRCON_InitLib();` при инициализации карты (мод, вызывающий их из своей
библиотеки, подключает её `include "Lib<L>"`; прототип `void lib<L>_InitLib ();` не писать: редактор собирает один скрипт
из всех библиотек, RTSShared идёт первой, и прототип после определения даёт «функция уже определена» — карта не сохраняется).
Триггеры харвестеров созданы выключенными — мод включает их, когда начинается партия (`TriggerEnable(libRHRV_gt_CarryMinerals, true)` и т. д.).
Актёры стоковых минеральных полей получают макрос `RTSMineral` во всех модах, зависящих от RTSShared.

## Этап 4: ремонт, дроны, продажа, невидимость, приоритет команд, классы юнитов (19.11.2026)

Перенесены из `tib-data` без смены id и значений (139 записей):

| Что | Данные | Galaxy |
| --- | --- | --- |
| Ремонт зданий и управление энергией | `Support/RepairAndPowermanagement.xml`: `RTSRepair*`, знаки и звуки нехватки энергии, `NotTargetedByRTSPowerShutdown` | — (озвучка — `RANN`, ниже) |
| Авторемонт и слоты оружия | `Support/WeaponSlots.xml`: `RTSAutoRepair*`, `HasRTSAutoRepairLevel1–4`, `RTSWeaponSlot0–3` и их валидаторы/эффекты | — |
| Ремонтные дроны | `Support/RepairDrones.xml`: `CNCMaintenance*`, `NodRepairDrone*` | `RDRN`: высота дрона при ремонте и возврат |
| Продажа | `Support/Salvage.xml`: `RTSSalvage*` | `RSLV`: при баффе `RTSSalvaged` возвращает стоимость юнита × (доля здоровья + 0,75), с округлением вверх |
| Невидимость с раскрытием | `Support/Stealth.xml`: `RTSUnstableCloak` (эффект и бафф), `StealthExposure*`, `HasNoStealthExposure` | — |
| Приоритет команд | `Support/LowCmdPriorityCheat.xml`: `RTSCommandPriority`, `CNC{Low,High}CommandPriority[Cheat]`, `SuicideWithCaster` | `RCMD`: здание с баффом `CNC{Low,High}CommandPriority` получает невидимую пристройку с приоритетом −1/+1 |
| Классы юнитов | `Support/UnitTypes.xml`: шаблон `UT`, каркасы `isInfantry`, `isVehicle`, `isStructure`, `isDefense`, `isAircraft` | — |

Остаётся в моде фракции (патчами тех же записей): списки рас в `is*` (`CombineArray`), дрон `AlliedRepairBee` в
`RTSMaintenanceDrones` (`InfoArray Ammo2`), подсветка зданий фракций в `RTSMaintenanceRange`, пристройки
`AddedOnArray` читерских юнитов (здания Nod) и `SuicideWithCasterAB` в `RTSCommandPriority`, `NodProductionBoostRB` в
`RTSRepairCP` (теперь последним в `PeriodicEffectArray`), запрет продажи под контролем Юрия `CNCSalvageTargetNotCaptured`,
знак ускорения Nod `CNCPowerHighSign`, `SeekerMissileTint22TIB`, кнопка `RTSUnstableCloak`.
Кнопка `RTSSalvage` больше не наследует шаблон кнопок Nod (иконка задана явно). Иконки продажи, ремонта, отключения и
`icon-power-nobg`, модели знаков `Buff_Repair`/`Buff_LowPower` с текстурами скопированы в `Base.SC2Assets`; звуки нехватки
энергии берутся из пакетов ассетов мода. Другую модель знака мод задаёт патчем `CModel` (`RTSRepairSign`, `RTSPowerLowSign`).

Как подключить: мод добавляет свои юниты в `is*` патчем (`<CValidatorCombine id="isInfantry"><CombineArray value="..."/>`),
даёт зданиям `RTSRepair`/`RTSSalvageTarget`, свой дрон в `RTSMaintenanceDrones`, свои пристройки читерским юнитам;
`libRCMD_InitLib(); libRDRN_InitLib(); libRSLV_InitLib();` при инициализации (`include "LibRCMD"`, `include "LibRDRN"`, `include "LibRSLV"`).

## Озвучка и супероружие: настройки CUser (19.11.2026)

Библиотека `RANN` (`LibRANN`) озвучивает механики голосом расы игрока. Звуки и список супероружия задаются данными,
как аэродромы в `CUser Airports`, — Galaxy править не нужно. Схемы и шаблон оповещения — `GameData/Support/Announcer.xml`.

| CUser | Экземпляр | Поля |
| --- | --- | --- |
| `RTSAnnouncer` | id расы (`PlayerRace`); раса без экземпляра берёт экземпляр `Default`, без него — `[Default]` (зависимый мод не может заполнить `[Default]` RTSShared: проверено в игре 19.11.2026) | звуки (`GameLink Sound`): `Repairing`, `StructureSold`, `SuperweaponDetected`, `SuperweaponLaunched`, `LowPower`, `PowerRestored`, `ConstructionStarted`, `ConstructionCompleted`, `ConstructionCanceled`, `TrainingStarted`, `UnitReady`, `TrainingCanceled`, `NewConstructionOptions`, `NewRallyPoint`, `UnitLost`, `UnitUnderAttack`, `BaseUnderAttack`, `HarvesterUnderAttack`, `AllyUnderAttack`, `AllyDefeated`, `EnemyDefeated`, `UnitPromoted`; пустое поле — без звука |
| `RTSSuperweapons` | любое имя | `Structure` (юнит), `LaunchAbility` (`GameLink Abil`), `LaunchEffect` (`GameLink Effect`), `ChargeBehavior` (`GameLink Behavior`, скрытый бафф зарядки) |

Когда звучит: `Repairing` — здание игрока получает бафф `RTSRepair`; `StructureSold` — бафф `RTSSalvaged`;
`SuperweaponDetected` — достроено здание из `Structure`, слышат все остальные игроки; `SuperweaponLaunched` — исполнена
`LaunchAbility` или сработал `LaunchEffect`, слышат все игроки (каждый своим голосом). Шаблон `RASuperweaponAlert`
(`CAlert`: пинг на миникарте, звук запуска для всех) — родитель для оповещений супероружия мода.
`LowPower` / `PowerRestored` — события `RTSPower_LowPower` / `RTSPower_PowerRestored` библиотеки `RPWR` (игрок — `libRPWR_gv_eventPlayer`);
`ConstructionStarted` / `ConstructionCompleted` / `ConstructionCanceled` — эффекты стройки C&C `RTSConstructionInProgressIE` /
`RTSConstructionCompletedIE` / `RTSConstructionDiscardPrimary` и `RTSConstructionDiscardSupport` (`Support/Construction.xml`), слышит игрок эффекта.
Обучение (`CAbilTrain`): `TrainingStarted`, `UnitReady`, `TrainingCanceled` (отмена идущего обучения или магазина `ArmMagazine`; снятие ещё не начатого
заказа события не даёт). `NewRallyPoint` — приказ `Rally`. `NewConstructionOptions` — создано первое живое здание своего типа с обучением,
стройкой или исследованием (не в первую секунду игры); морфинг (развёртывание MCV) это правило не видит — мод вызывает `libRANN_gf_Announce` сам.
`UnitLost` — погиб выбираемый юнит, не здание (не чаще раза в 5 с). Под атакой (не чаще раза в 20 с на строку и игрока): `BaseUnderAttack` —
здание, `HarvesterUnderAttack` — рабочий, `UnitUnderAttack` — прочие; союзники с общим обзором слышат `AllyUnderAttack`. Поражение игрока:
союзники с общим обзором слышат `AllyDefeated`, остальные — `EnemyDefeated`. Невыбираемые юниты и игроки вне 1–15 не озвучиваются.
`UnitPromoted` — юнит повысил ранг ветеранства. Проверено в игре 19.11.2026: все события, кроме поражения игрока.

Пример для мода:

```xml
<CUser id="RTSAnnouncer">
    <Instances Id="GDI"><GameLink GameLink="CNCRepairing_GDI"><Field Id="Repairing"/></GameLink></Instances>
</CUser>
<CUser id="RTSSuperweapons">
    <Instances Id="NodTemple"><Unit Unit="NodTemple"><Field Id="Structure"/></Unit><GameLink GameLink="NodNukeStrike"><Field Id="LaunchAbility"/></GameLink></Instances>
</CUser>
```

`LaunchAbility` — способность, которую нажимает игрок на здании (у Хроносферы — телепорт `AlliedChronosphereExecute` её юнита-прицела,
у Протонного коллайдера — `AlliedProtonColliderBombardment`). Супероружие Tiberium стреляет только при своих условиях: запас пула
энергии не меньше 100 (`CB_GenetronPowerBalance100On`: храм Nod, Ионная пушка, Empire), скрытый бафф зарядки 180–360 с (Советы),
питание здания (Юрий), начальная перезарядка остальных. Проверено в игре 19.11.2026: при выполненных условиях исполняются все 13, `RANN`
объявляет 13 запусков; достройка храма Nod запускает «обнаружено».

Подключение: `libRANN_InitLib();` при инициализации (`include "LibRANN"`). Регистрация запусков читает `RTSSuperweapons`
на 0-й секунде игры (триггер `RegisterSuperweapons`).

**Панель зарядки суперорудий** (`RANN`, триггер `Superweapon Panel`, раз в игровую секунду): справа сверху под панелью энергии,
видна всем игрокам и наблюдателям, как таймеры в C&C. Строка на каждое достроенное здание из `RTSSuperweapons`: «игрок - здание: мм:сс»
или «Готово» (`UI/RTSSuperweapons/Ready`). Время — перезарядка `LaunchAbility` на здании или, если задан и дольше, остаток `ChargeBehavior`.
Условия запуска (запас пула, питание) панель не учитывает. Проверено в игре 20.11.2026 (Tiberium: Ионная пушка, храм Nod, Железный занавес).

## Ветеранство (20.11.2026)

Библиотека `RVET` (`LibRVET`), данные — `GameData/Support/Veterancy.xml`. Поведение `RTSVeterancy`: 4 ранга (новобранец, ветеран, элита,
герой) по опыту за убийства, без бонусов. Его ставят юнитам или наследуют со своими порогами и `Modification` (Generals: `GEN_CombatVeterancy*`
с порогами на юнит из Zero Hour). Опыт дают `KillXP` юнитов-жертв и поля ниже.

| CUser | Экземпляр | Поля |
| --- | --- | --- |
| `RTSVeterancy` | id расы; без экземпляра — `Default`, без него — `[Default]` | `XP1`–`XP3` — пороги рангов `RTSVeterancy` для игроков расы (0 — как в поведении; пишутся в каталог игрока на 0-й секунде, наследников не меняют); `Rank1`–`Rank3` — значок над юнитом с этим рангом (виден всем, где виден юнит); `LevelUpActor` — актёр при повышении; `KillXPPerCost` / `KillXPPerLife` — опыт убийце врага за единицу цены (минералы + газ) / максимума жизни и щитов |

`[Default]` RTSShared — стоковые значки Core `ui_battlenet_glue_coop_mutators_badges_rank1–3`. Подключение: `libRVET_InitLib();`
(`include "LibRVET"`); Tiberium подключает, Generals пока использует только данные. Проверено в игре 20.11.2026: повышение ранга, значок,
порог из CUser, опыт за убийство по цене (стрелок 30 → +30), строка диктора `UnitPromoted`.

## Отряды: шаблоны (20.11.2026)

`GameData/Support/Squads.xml`, только данные, по образцу пехоты Gestalt (`nexus-factions`). Отряд — выбираемый лидер и невыбираемые
бойцы вокруг него; погибший боец возвращается через время, лидер неуязвим, пока жив хоть один боец, снаряжение лидера переходит бойцам.
Ни один мод пока отряды не использует.

| Что | Как подключить |
| --- | --- |
| Лидер | `AbilArray` `RTSSquadQueue` и способность отряда, `BehaviorArray` `RTSSquadLeaderProtect` |
| Боец | `FlagArray index="Unselectable"` |
| Способность отряда | `<CAbilArmMagazine id="MySquad" parent="RTSSquad" member="MyMember"/>`; по умолчанию 4 бойца сразу (`InfoArray CountStart`, `MaxCount`), 4 угла (`ExternalAngle`), 30 с на бойца (`InfoArray Time`); `create` — эффект на нового бойца (по умолчанию `RTSSquadMemberCreate`) |
| Снаряжение X (поведение) | переключатель `<CAbilBehavior parent="RTSSquadEquip" behavior="X"/>`; `RTSSquadLeaderHas_X` (`parent="RTSSquadLeaderHas"`), `RTSSquadEquipOnCreate_X` (в наборе `create` вместе с `RTSSquadMemberCreate`), `RTSSquadEquipAll_X` (`InitialEffect` поведения X); у X `RemoveValidatorArray RTSSquadLeaderHas_X` — боец теряет снаряжение вместе с лидером |

Учёт: каждый живой боец держит на лидере метку `RTSSquadMemberCount` (`RTSSquadMember`: `InitialEffect`/`FinalEffect`),
`RTSSquadLeaderProtect` выключается валидатором `RTSSquadHasMembers`. Проверено в игре 20.11.2026 на тестовом отряде из стрелков GDI:
4 бойца при появлении, потеря и возврат бойца со снаряжением, включение и снятие снаряжения у всех, лидер уязвим без бойцов.

## Автодобыча газа (20.11.2026)

`GameData/Support/AutoRefinery.xml`: запас `AutomaticHarvestableVespene` (10 000), баффы `RTSAutoHarvestVespene` (4 газа за 3,15 с) и
`RTSAutoHarvestVespeneRich` (8 за 2,1 с) со снятием по исчерпанию (`AutoHarvesterFinish`), надписи «+N газа» `RTSAutomatedRefineryTextKicker4/5/8/10`.
Условия расы — в наследнике (Tiberium: `AutoHarvestVespeneNod` — нет нефтезавода Nod на тиберии и нет нехватки энергии).


## Базовые шаблоны юнитов (20.11.2026)

`GameData/TemplateData.xml` — базовый слой шаблонов RTS, перенесён из tib-data; общие шаблоны переименованы `CNC*` → `RTS*`:

- юниты `CUnit`: `RTSGround`, `RTSAir`, `RTSMissile`, `RTSObject`, `RTSStructure`, `RTSAirplane`, `RTSInfantry`, `RTSVehicle`;
- актёры `CActorUnit`: `RTSUnit` (наследники `RTSInfantry`, `RTSVehicle`, `RTSWheeler`, `RTSAir`), `RTSBuilding`;
- модели `CModel`: `RTSUnit` (наследники `RTSVehicle`, `RTSInfantry`), `RTSBuilding`, `RTSObject`, `RTSEquipment`, `RTSBuildingDeath`, `RTSUnitDeath`;
- оружие и эффекты: `RTSInfantryWeapon`, `RTSVehicleWeapon`, `RTSWeaponDamage`, `RTSABCaster` (ApplyBehavior на кастера);
  способности `RTSAbilEffectInstant`, `RTSAbilEffectTarget`, `RTSAbilBehavior`.

В шаблонах только общие строки: стандартные звуки, анимации и модели SC2. Строки фракции (иконки, портреты, пути моделей, категории
редактора, механики мода вроде `CNCUnpoweredAnim`) остаются в шаблонах фракции, например `<CUnit id="SovietInfantry" parent="RTSInfantry">`.
Поле переносится в общий шаблон только целиком: массивы актёра (`On`, `Macros`, `SoundArray`) сливаются по позиции, и часть записей
в родителе изменила бы их порядок.

Проверка: разрешённые данные tib-data (24 666 сущностей) и greygoo-data (4 601) до и после переноса совпали полностью; игровые данные
юнитов и способностей (1 918 и 9 485 записей, SC2 API) тоже совпали.


## Префикс RTS (20.11.2026)

Все имена RTSShared с префиксами `CNC` и `Rts` переименованы в `RTS`: около 500 id и все ссылки на них в tib-data, greygoo-data,
generals-data и scion-data (данные, строки Galaxy и Triggers, строки локализации, лейауты, `Preload.xml`, `PreloadAssetDB.txt`), а также
имена, которые Galaxy собирает на лету (`"RTSHarvest" + n`, `"RTS" + очередь + "QueueOccupied"`, слоты аэродромов). Не менялись: коды
библиотек (`RANN`, `RVET`, `RPWR`…), id tib-data с собственным префиксом `CNC` и id, где `CNC` стоит не в
начале. Шаблон уровней энергии Scion `CNCPowerGeneration` стал `RTSPowerGenerationLevel` (имя `RTSPowerGeneration` занято стеком пула),
его уровни — `RTSPowerGeneration045` и т. д. Требование-шаблон `CNC` стало `RTS`. Имя, которое шаблон собирает через `##токен##`, переименовано вместе со всеми записями,
на которые оно разворачивается.

Затем папка мода переименована в `RTSShared.SC2Mod` (зависимости `file:Mods/crossover-library/mods/RTSShared.SC2Mod` в DocumentInfo и
DocumentHeader модов данных), лейаут — в `UI/Layout/RTSPowerPanel.SC2Layout`. Флаги высоты слотов аэродромов `CNCSlotHeight##height##@AB`
стали `RTSSlotHeight##height##@AB` и перенесены из tib-data в `Support/AirportSlots.xml` вместе с баффами `RTSSlotHeight31/15`. Эти записи
и в tib-data были закомментированы и остаются выключенными: высоту посадки задаёт LibCAIR по `CUser Airports.SlotsHeight`, а
`RTS@DescendSwitch`, который читал бы флаги, никто не вызывает. Ссылка `RTSAirport@InitSlot` на них по-прежнему никуда не ведёт.

21.11.2026: префикс `RTS` получили и имена, где `CNC` или `Rts` стояли внутри (около 90: `CBU_RTSAirplaneDocked`, `HasRTSAirplaneDocked*`,
`IsRTSPowerShutdown`, `CountBehaviorRTSPowerGenerationCompleteOnly`, триггер `libRHRV_gt_RTSHarvestersDropoff` и другие), во всех модах, картах
и в `tools/ai`. Из tib-data перенесены помощники, построенные только на механиках RTSShared: `HasRTSPowerGeneration` и
`HasRTSPowerGeneration005/015/030/045`, `RTSPowerShutdownCancelRepair`, `RTSPowerShutdownCooldownAB`, `RTSPowerShutdownImpactSound`
(`Support/Power.xml`), `CBU_RTSUnstableCloak` (`RequirementNodeData.xml`), шаблон `RTSAirport@CreateSlot` со слотами 1–4
(`Support/AirportSlots.xml`; варианты со своими аэродромами добавляет tib-data). Не менялись видимые строки («CNC Airplane…») и категория
редактора `ObjectFamily:CNC`. Ссылки, которые и раньше никуда не вели, остались такими же под новыми именами: `RTSAirplaneCircling`,
`RTSAirplaneMove`, `RTSAirplaneTargetAirpadSlot1–4`, `RTSAirportDeathResponse`, `RTSAirportLocked`, `RTSNodRadius`, `RTSRepairControllerABTarget`,
`RTSAirplaneAutoTakeOff@RB`, звук `Obelisk_TimeWarpImpact`.

Там же (21.11.2026) из tib-data перенесены шаблоны требований `UC`, `UQ`, `UN`, `UNC`, `UCU`, `UQU`, `UNU`, `RC`, `RQ`, `RN`, `NB`, `ReqNot` и их
экземпляры по имени (`UC_##unit##` и т. д., `RequirementNodeData.xml`; без значения токена по умолчанию `CBaseNod`), мелкие помощники
(`Support/Common.xml`: `UBN`, `RBC`, `RTSCCRB`, `RTSCPRB`, `RTSIsGroundUnit`, `RTSTargetStructureIsWorking/NotWorking`, двигатели `RTSFleetAir`,
`RTSFleetSubmarine`, `RTSAirbombMover`), подсветка энергии `RTSUnpoweredAnim` и `RTSPowerShutdownAnim`, проверки `RTSStructureNotSabotaged`,
`RTSPoweredRestoreAllowed`, `RTSNotSabotagedPowered/Unpowered`, `HasNoPowerShortage`, требования `RTSPowerPlant`/`NoRTSPowerPlant`
(`Support/Power.xml`) и неиспользуемая цепочка `RTSPowerETU###` → `RTSPowerHealer###` (`Support/ScionPower.xml`). RTSShared не знает рас:
у записи с расовыми частями здесь только общая часть, а мод расы объявляет тот же id ещё раз со своими элементами (массивы
добавляются): tib-data добавляет в подсветку строки диверсии шпиона Allied, шиноби Empire и турелей Nod, в `RTSStructureNotSabotaged` —
свои проверки диверсии, в `RTSPowerPlant` — `UC_NodPowerPlantAny`, в цепочку лечения — проверки Genetron. Без таких дополнений
`RTSStructureNotSabotaged` — пустое «и», `RTSPowerPlant` — пустое «или». Путь модели `Assets\models\CNCNodRadius.m3` — имя файла, оно
возвращено (модель есть только в резервной копии `crossover-tiberium/.backups`, поэтому круг зоны развёртывания не виден ни до, ни после).

Потерянные записи восстановлены (21.11.2026, по записям старого `PreloadAssetDB.txt`): `RTSAirportDeathResponse` — при продаже аэродрома
(`RTSSalvage@Set`) каждый самолёт в слотах `RTSAirportDockedTrackerSlot1–4` получает приказ `RTSAirplaneTakeOff` (раньше самолёт оставался
«пристыкованным» к проданному аэродрому; проверено в игре: Soviet Airfield + MiG); `RTSAirplaneAutoTakeOff@RB` — снятие таймера
автовзлёта при взлёте (повторного взлёта в игре не было и без него); `RTSRepairControllerABTarget` — пара к `…RBTarget` (вся цепочка
`RTSRepairCP` → `RTSRepairController` сейчас ничем не вызывается). Модель `CNCNodRadius.m3` и её текстуры `pylon_mp_warp_11red.dds`,
`storm_targetingcursor3_tcred.dds` лежат в `Base.SC2Assets` мода (`PylonRadius_MP1.dds` — стоковая); визуал `RTSDeployZoneVisual` включён
в `RTSPowerMedium` рядом с кругом `RTSDeployZoneMedium` (слой энергии виден при постройке здания). Без определения остаются `RTSAirplaneCircling`
(снят 27.09 как черновик, вызов в LibCAIR ничего не делает), `RTSAirplaneMove` и `RTSAirplaneTargetAirpadSlot1–4` (только в комментариях и
выключенных действиях) и звук `Obelisk_TimeWarpImpact`.

Аэродром, уничтоженный противником (21.11.2026): ответ на смертельный урон баффа `RTSAirport` (`DamageResponse Fatal`, раньше
закомментирован) вызывает тот же `RTSAirportDeathResponse`, что и продажа, — самолёты в слотах взлетают. Проверено в игре: Soviet Airfield
с пристыкованным MiG добивают морпехи — самолёт снимается со стоянки и взлетает; без ответа он остаётся «пристыкованным» к обломкам.
Подсветка энергии проверена в игре на зданиях Nod: без электростанций (`RTSPowerShortage`) они синеватые и тусклее, при отключении
(`RTSPowerShutdown`) и диверсии шпиона Allied — тёмные, с электростанциями — обычные. Круг `RTSDeployZoneVisual` в игре не проверен:
режим постройки через API недоступен, а отдельным актёром модели в кадре круга нет.

Шаблоны энергии ScionPower (21.11.2026) перенесены из tib-data в `Support/ScionPower.xml` и получили префикс `RTS`: пустые шаблоны
`RTSMU`, `RTSETU`, `RTSConstant`, `RTSVitals`, `RTSArithmetic`, `RTSTracker`, `RTSSet`, `RTSSwitch`, `RTSCU`, `RTSEA`, `RTSCP`,
`RTSATU`, `RTSRCU`, `RTSRN` (бывшие `CNC…`), накопитель `DefaultDataAdd`, семейство предельной энергии `MaximumPowerRTS`,
`MaximumPowerRTSArith`, `MirrorGenetronPowerSupplyRTSData/AB/RBSet/RB` с уровнями 25 и 100 (баффы, накопители, `TrackGenetronPowerSupplyRTS25/100AB`),
`RTSEnergyDrainPowerEnumPowerRate30/45` и проверки `HasRTSPowerSupply25/100`. Расовые проверки электростанций в `HasRTSPowerSupply100`
добавляет tib-data тем же id. Разрешённые данные RTSShared + tib-data (24 879 сущностей) совпали с прежними с точностью до переименования.

Проверка: разрешённые данные четырёх модов (24 666, 4 601, 5 645 и 1 012 сущностей) совпали со старыми с точностью до переименования;
идентификаторы Galaxy во всех 25 файлах не изменились; игровые данные юнитов и способностей (1 918 и 9 485) совпали.

## Универсальный ИИ (20.11.2026)

`tools/ai` — универсальная библиотека ИИ для SC2 на Galaxy (перенесена из `crossover-tiberium/tools/ai`, содержимое без изменений):
Galaxy-ядро, адаптер движка, тактики, расы, сборка (`build.py`), харнесс игровых прогонов (`game/run-factions.mjs`) и мод-переключатель
`tools/ai/mods/UniversalAISwitch.SC2Mod` (зависимость карт: `file:Mods/crossover-library/tools/ai/mods/UniversalAISwitch.SC2Mod`).

Внешние зависимости:

- клиент SC2 API — `../crossover-tiberium/tools/sc2api/sc2api.mjs` (соседний каталог в `Mods/`, импорт относительный);
- моды рас — `file:Mods/...` в `tools/ai/game/factions.json` (`crossover-tiberium/mods/tib-data.SC2Mod`, `allraces-factions/*`);
- сборка карт и проверка Galaxy — `C:/MODDING/modkit-extensions-blizzard` (абсолютные пути в `game/build-port-check-map.mjs`, `sim/*.ts`, `mods/make-ai-switch.mjs`);
- временные файлы прогонов — `C:/MKTEMP`.

## ViseAI.SC2Mod — универсальный ИИ как мод (20.11.2026)

`mods/ViseAI.SC2Mod` — универсальный ИИ из `tools/ai`, подключаемый к любой карте или моду: зависимость
`file:Mods/crossover-library/mods/ViseAI.SC2Mod` (DocumentInfo и двоичный DocumentHeader), больше ничего не нужно.
Зависимость от Void; сам мод данных не содержит, только `Base.SC2Data/TriggerLibs`.

Как работает:

- мод заменяет `TriggerLibs/Computer.galaxy` (его включает скрипт карты): стоковый каркас ИИ и ИИ трёх стоковых рас с переименованными
  точками входа `...Native`, `switch.galaxy` с точками входа, которые зовёт игра (`AIMelee<раса>` и остальные), и движок `TriggerLibs/Vise/`;
- компьютер расы мода (или с режимом 3), для которого игра запускает melee-ИИ, играет универсальный ИИ (`libVISE_Start`): карта анализируется один раз (базы, области,
  проходы), затем каждый компьютер раз в игровую секунду делает шаг экономики и армии в своём триггере;
- режим игрока: `DataTableSetInt(true, "UniversalAI/Mode/<игрок>", n)` до `MeleeInitAI` — 1 стоковый ИИ игры, 2 выключен (играет скрипт карты),
  3 универсальный ИИ. Режим не задан: стоковая раса (Terran, Protoss, Zerg) — стоковый ИИ игры (1), любая другая раса (раса мода) — универсальный ИИ (3);
- расы модов: точки входа есть у стоковых рас и у id рас всех модов рядом с игрой на момент генерации. Новая раса — пересборка с
  `--races=` или без (скан `Mods/`).

Сборка (из исходников `tools/ai`, ничего руками не править):

```
node tools/ai/mods/make-ai-switch.mjs --vise [--races=Nod,GDI] [--stock=<void.sc2mod TriggerLibs>]
node tools/ai/sim/check-game-build.ts --vise=mods/ViseAI.SC2Mod/Base.SC2Data/TriggerLibs/Vise   # офлайн-проверка, из modkit-extensions-blizzard/starcraft2 через tsx
node tools/ai/game/vise-smoke.mjs <ABS_OUT> Terran Protoss --dep=file:Mods/crossover-tiberium/mods/tib-data.SC2Mod   # игра: карта без скрипта ИИ; расы мода играет ИИ мода (стоковые — стоковый ИИ)
```

Префикс движка в моде — `libVISE_` (не `libCCAI_`): мод можно держать рядом с библиотеками CAI другого мода.
`UniversalAISwitch.SC2Mod` остаётся стендом тестов (ИИ в скрипте карты); с `ViseAI` вместе не подключать — оба заменяют `Computer.galaxy`.


## AllRaces2 Extension (23.11.2026)

`mods/AllRaces2-Extension.SC2Mod` — общий исходник без списка кастомных рас.
Сборка атрибутов, Triggers и Galaxy для заданных рас: `node tools/build-allraces-extension.mjs`.
Конфигурация и инструкция: [tools/extension/README.md](tools/extension/README.md).
Готовая AllRaces-конфигурация: `dist/AllRaces2-Extension.SC2Mod`.

## Тактический ИИ: XTacAI (31.12.2026)

`mods/XTacAI.SC2Mod` — общие правила тактического ИИ способностей (перенесены из Tiberium `TactCncAI`).
Описание и порядок подключения: [docs/XTACAI.md](docs/XTACAI.md).
