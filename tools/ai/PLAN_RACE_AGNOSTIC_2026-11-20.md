# План: мод ИИ ViseAI не знает рас, кроме Terr / Zerg / Prot (20.11.2026, ред. 2)

Статус: **ПЛАН, ничего не правилось.** Правки — после одобрения. Игры агент не запускает: прогоны гонит оператор тестов
по блокам «ЗАПРОС НА ТЕСТ» (§6). Редакция 2: вместо слотов `SlotNN.galaxy` основной вариант — общие точки входа без
суффикса расы (проверка E8); слоты остаются только как запасной вариант В.

## 0. Коротко

1. У `CRace` нет поля, задающего ИИ (`references/catalogsData.xsd`, complexType CRace: Name, AttributeId, Icon, Flags,
   StartingUnitArray, …). Движок ищет функции ИИ по имени: `AIMelee<X>`, `DebugCallback<X>`, `AINewUnit<X>`,
   `AIGetScout<X>`, `AIEarlyDefScout<X>`, `AIWaveThink<X>`.
2. **Главная гипотеза (E8):** если у расы нет `AIMelee<X>`, движок вызывает общую `AIMelee` (и так же остальные пять без
   суффикса). Доводы: `AllRaces2-AI.SC2Mod/.../switchai.galaxy:27-165` определяет все шесть общих функций с выбором по
   `PlayerRace`, а стоковые `AIMeleeTerr/Zerg/Prot` — лишь обёртки над ними; у расы `Dragon` в этом моде нет
   `AIMeleeDragon`, но ИИ есть (общая `AIMelee` → `AIMeleeARC`). Наш случай 18.11 (tib-data, компьютер молчал) с гипотезой
   сходится: в нашем переключателе общих функций не было. Прямого доказательства нет — нужна одна игра (E8).
3. **Если E8 подтвердится (вариант А):** ViseAI определяет три стоковые `AIMelee<Terr|Zerg|Prot>` и шесть общих функций,
   выбирает поведение по `PlayerRace`; ни списков рас, ни файлов в модах рас для запуска ИИ не нужно. Любая раса мода
   играет по автоанализу каталога. Поправки расы (разведчики, роли, строитель, баффы, поддержка) мод расы кладёт
   **данными** — экземпляр CUser `UniversalAI` в своём GameData.
4. **Если E8 не подтвердится (вариант Б):** точки входа `AIMelee<id>` кладёт мод расы в свою библиотеку `Lib<ID>.galaxy`
   (как `LibCCND` у tib-data) и связывается с ViseAI во время игры по имени (`TriggerCreate("libVISE_RaceEntry_Func")`),
   без ссылки на ViseAI при компиляции. Работает на картах, скрипт которых подключает библиотеку (сохранённые в редакторе
   с модом). Для ладдерных карт без пересборки скрипта — запасной вариант В (слоты из ред. 1), только по решению пользователя.
5. В любом варианте из ViseAI уходят автоскан 101 id и ветки `UED/Dragon/Nod/GDI/Scrin` из `race-config.json`.

## 1. Как игра выбирает точки входа ИИ расы (вопрос 1)

### Установлено

| Факт | Источник |
| --- | --- |
| В `CRace` нет поля про ИИ; у многих рас мода `AttributeId` ≠ id (Dragon/Drag, ZOCOM/ZOCO, CABAL/CABL, WZ/WRZN, GEN_China/GCHN, UPLL/UPL). | `catalogsData.xsd`; скан `RaceData.xml` всех модов в `Mods/` |
| Файлы стоковых рас включаются статически из `MeleeAI.galaxy` (`include "TriggerLibs/Terran/Terran"` …), движок их не подбирает по расе. | `core.sc2mod/base.sc2data/TriggerLibs/MeleeAI.galaxy:508-510` |
| Точки входа — глобальные функции, движок находит их по имени; для расы без функций компьютер ничего не делает. ИИ запускается по расе, выпавшей компьютеру в лобби (Random с 11 расами tib-data). | `tools/ai/AGENT_PROMPT_enemy_ai_not_starting.md` (РЕШЕНО 18.11) |
| `AllRaces2-AI` определяет 6 общих функций без суффикса + обёртки трёх стоковых; `AIMeleeDragon` нет. | `all-races-pvp-2/AllRaces2-AI.SC2Mod/Base.SC2Data/TriggerLibs/switchai.galaxy` |
| В скрипт карты попадают только цепочка `include` из `TriggerLibs/Computer.galaxy` и библиотеки, которые подключает сам скрипт карты (`CGame/TriggerLibs` — список для редактора; карта без пересохранения их не включает). `Computer.galaxy` может подменить один мод. | `tib-data/Base.SC2Data/GameData/GameData.xml`, `LibCAI2.galaxy`; `factions.json` (поле `libs`, харнесс включает их сам); `crossover-library/README.md` (LibCAIR) |
| `make-ai-switch.mjs` сейчас: 3 стоковых + `EXTRA` (tib-data `RaceData.xml`, скан всех модов, `factions.json`); 101 id ломает скрипт карты, 27 — нет, 95 проверяется. | `mods/make-ai-switch.mjs:103-117`, задание |

### Не установлено — эксперименты этапа 0

* **E8 (решающий).** Вызывает ли движок общие `AIMelee`/`AINewUnit`/… для расы без суффиксных функций.
  Мод-проба (на базе `ViseAIProbe.SC2Mod`): Computer.galaxy = стоковый каркас + стоковые расы + только шесть общих функций со
  счётчиками `UniversalAI/Calls/<точка>/<игрок>` и записью `PlayerRace(p)` в момент вызова; никаких `AIMelee<id>`.
  Карта Amphion + `tib-data` + проба; компьютер — раса мода (Nod или любая из пула tib-data).
  Итог: счётчик `AIMelee` > 0 → вариант А; 0 → вариант Б.
* **E1 (только для Б/В).** Суффикс — id или `AttributeId`; лобби-раса или `PlayerRace` на момент `MeleeInitAI`
  (раса с id≠attr: ZOCOM/ZOCO из tib-data, Dragon/Drag из allraces).
* **E4.** `PlayerRace(p)` для расы с id≠attr (сейчас косвенно: id — `RaceConfig.galaxy` с `race == "Dragon"` работает).
* **E9 (только для Б).** `TriggerCreate("<имя, которого нет>")` возвращает null без ошибки скрипта (мод расы без ViseAI).

Как получить компьютеру расу мода в прогоне — решает оператор: API знает только Terran/Zerg/Protoss/Random, поэтому либо
Random с фиксированным seed и несколькими играми, либо прелюдия карты-пробы с `PlayerSetRace` до `MeleeInitAI` (E1 покажет,
действует ли она на выбор точки входа).

**Результат run5 (20.11, оператор):** карта-проба, лобби-раса игрока 2 Terran, `PlayerSetRace(2,"GDI")` скриптом карты,
mode 3, проба ViseAIE8. 553 = 1 (не 99), 684 для p2 = 408 вызовов `AIMelee`, `AINewUnit` = 619. Движок звал суффиксную
`AIMeleeTerr` (общая после неё ни разу не писала метку 99). Ответ на часть E1: **точку входа выбирает лобби-раса**,
`PlayerSetRace` из скрипта карты на выбор не влияет. GDI растёт, потому что `AIMeleeTerr` в mode 3 (решение по `PlayerRace`
= GDI) запускает ViseAI; без пробы (run4) GDI стоит. E8 этим прогоном **не проверен**: у лобби-расы Terran есть `AIMeleeTerr`,
до общей `AIMelee` дело не доходит. Следствие: прелюдия с `PlayerSetRace` для E8 не годится — нужна кастомная лобби-раса
(Random в пуле tib-data с подобранным seed). Для такой расы суффиксной функции в пробе нет, поэтому любой счётчик 684 у p2 > 0
означает вызов общей `AIMelee` (E8 подтверждён), 0 — не подтверждён.

**Результат run6 (20.11, оператор): E8 ПОДТВЕРЖДЁН → вариант А.** Newkirk + tib-data + ViseAIE8, без `PlayerSetRace`, игрок 2
Random seed 2 → Empire (seed 1 → CABAL). 553 = 99, 684 для p2 = 409 вызовов общей `AIMelee`. AINewUnit/2 = 0 — артефакт пробы
(общая `AINewUnit` считается под ключом `AINewUnitGeneric`, он не публикуется); для ViseAI не важно: его обработчики
`UniversalAICustomNewUnit` и др. пустые, нужна только `AIMelee`. Empire не растёт: у ViseAI нет конфига Empire — это работа
этапов 1–3 (объявления расы в моде), не E8. Остаётся E4 (`PlayerRace` для id≠attr, кандидат CABAL/CABL, seed 1).

### Ответ на «можно ли звать стоковые AIMeleeTerr/Zerg/Prot»

По данным — нет (поля нет; подмена `AttributeId` на `Terr` ломает смысл атрибута расы, в план не входит). Но вариант А
делает то же по сути: раса мода попадает в общую `AIMelee` ViseAI, и ViseAI знает только три стоковые расы.

## 2. Устройство по вариантам

### Вариант А (если E8 подтвердится) — основной

```
ViseAI.SC2Mod (генерирует make-ai-switch.mjs --vise)
  TriggerLibs/Computer.galaxy  каркас + стоковые расы (...Native) + Vise + switch
  TriggerLibs/switch.galaxy    AIMeleeTerr/Zerg/Prot и ещё 5×3: режим 1 → ИИ игры, 3 → Vise (как сейчас)
                               AIMelee, DebugCallback, AINewUnit, AIGetScout, AIEarlyDefScout, AIWaveThink — общие:
                               режим по умолчанию 3 (Vise), режим 1 для нестоковой расы = «ничего» (у игры нет ИИ расы)
ViseAIData.SC2Mod (новый, только данные)   схема CUser UniversalAI (расширенная, §3); от него зависят моды рас
Мод расы                                   экземпляр CUser UniversalAI на расу (Race = id), ничего в TriggerLibs
```

ViseAI читает профиль по `PlayerRace` (уже умеет `SettingsRuntime`); без профиля — автоанализ каталога, как сейчас для
неописанных рас. ViseAI от `ViseAIData` **не зависит**: карта без этого мода — профилей нет, работает автоанализ. Мод расы
зависит от `ViseAIData` (схема нужна, чтобы экземпляр был корректными данными). Альтернатива новому моду — положить схему в
`RTSShared.SC2Mod` (tib-data уже от него зависит; моды `allraces-factions` — нет, а он тяжелее). Рекомендую отдельный
`ViseAIData`.

Galaxy-механики расы (свой подъём зданий, варп, вызов строителя кодом) в варианте А возможны только кодом, который попал в
скрипт: через библиотеку мода расы, подключённую картой (как в Б), с регистрацией на событие `"VISE START <id>"`, которое
уже шлёт `ViseDriver.galaxy`. Связь с ViseAI — по имени во время игры (`TriggerCreate`), не при компиляции.

### Вариант Б (если E8 не подтвердится)

```
Мод расы: Base.SC2Data/Lib<ID>.galaxy (+ _h, строка в CGame Dflt/TriggerLibs) — генерирует make-race-entry.mjs:
    void AIMeleeNod(int p) { DataTableSetInt(true, "UniversalAI/Entry/Player", p);
                             t = TriggerCreate("libVISE_RaceEntry_Func"); if (t != null) { TriggerExecute(t, true, true); } }
    … и остальные пять (no-op / null)
ViseAI: trigger-функция libVISE_RaceEntry_Func читает игрока из DataTable → тот же путь, что общая AIMelee в варианте А.
```

Поправки расы — тот же Data-профиль, что в А. Ограничение: скрипт карты должен включать библиотеку мода расы
(карты мода, сохранённые в редакторе; харнесс включает через `--lib`). Ладдерная карта с добавленной зависимостью без
пересборки скрипта — не покрыта; для неё только вариант В (48 файлов-слотов из ред. 1) — **по отдельному решению**.

## 3. Где сейчас сведения о кастомных расах и куда их вынести (вопрос 2)

| Где сейчас | Что там | Куда |
| --- | --- | --- |
| `mods/make-ai-switch.mjs` (`EXTRA`, `scanned`, `scannedAll`, `listed`, `modRaces`, `--races=`) | автоскан `CRace id`, 6 × N точек входа | **удалить** из генерации. Скан — только в инструменте `mods/check-races.mjs` (печатает расы модов в `Mods/` и есть ли у них профиль; в мод не пишет) |
| `race-config.json` → `RaceConfig.galaxy` (UED, Dragon, Nod, GDI, Scrin) | scouts, roles, builder, buffs, skipUpgrades, support | в ViseAI — только Terr/Prot/Zerg; кастомные → экземпляры CUser `UniversalAI` в модах рас. `game/race-config.mjs` получает режим `--userdata`: тот же JSON с проверками → XML экземпляра (чтобы формат для людей не потерять) |
| схема `UniversalAI.UserData.xml` (Race, Unit[], AddRoles[], RemoveRoles[], Ability[], Capability[], Tactic[]) | роли/способности | → `ViseAIData.SC2Mod`, расширить полями `Scout[4]` (Unit), `Support[8]` (Unit), `Builder`, `BuilderCaller` (Unit), `BuilderAbility` (AbilCmd), `BuilderReach` (Int), `BuffBehavior[8]` (String), `BuffGiver[8]` (Unit, пара по индексу), `SkipUpgrade[8]` (Upgrade); `SettingsRuntime` + `cfg_Apply` читают их вместо веток `RaceConfig` |
| `game/factions.json` (17 фракций: deps, libs, race) | реестр харнесса | остаётся как реестр тестов (в мод не попадает) |
| `NodConstruction/Defense/Economy/Production/Corrections.galaxy`, Nod `*TestMap.galaxy`, `nod-production.json`, `test_nod_production.py`, `profiles.json` (`Nod`) | Nod-адаптеры и тесты (`build.py --nod-adapter/--nod-tests`, в `BUILD` мода их нет) | → `crossover-tiberium/tools/ai-nod/` (**одобрение**); в `profiles.json` оставить Terran-пример |
| `races/{zerg,protoss,terran}/units`, `tactics/*`, `PortRoles/EnginePortSC2/Army/Economy/UnitModel/Map*` | grep по именам в кавычках: только стоковые юниты и `PlayerRace == "Terr"/"Prot"/"Zerg"` | остаются как есть; включение модулей для расы мода (например подъём зданий) — отдельной задачей, через поле `Tactic[]` профиля |
| `README.md` в `tools/ai` | разделы про Nod/tib-data | → README мода расы; общий README — про общие точки входа, профиль и `VISE START` |

## 4. Что делается и где

| Папка | Что | Одобрение |
| --- | --- | --- |
| `crossover-library/tools/ai` | `make-ai-switch.mjs` (убрать автоскан, добавить 6 общих функций; в Б — `libVISE_RaceEntry_Func`), `race-config.json` (3 стоковые), `race-config.mjs --userdata`, `SettingsRuntime`/`RaceConfig`/`UnitModel` (чтение новых полей), `mods/check-races.mjs`, `mods/make-race-entry.mjs` (только в Б), README | нет |
| `crossover-library/mods/ViseAIData.SC2Mod` (новый) | схема CUser, `DocumentInfo`/`DocumentHeader` (`writeDocumentHeader`) | нет |
| `crossover-library/mods/ViseAI.SC2Mod`, `tools/ai/mods/ViseAITest.SC2Mod` | перегенерация | нет |
| `crossover-tiberium/mods/tib-data.SC2Mod` | зависимость `ViseAIData` (DocumentInfo + DocumentHeader); экземпляры CUser Nod/GDI/Scrin (в существующий `GameData/UserData.xml`); в Б ещё `Lib<ID>.galaxy`+`_h` и строка в `CGame Dflt`; перенос Nod-тестов | **да**, списком перед этапом 2 |
| `allraces-factions/*.SC2Mod` (UED, UPL, Umojan, TalDarim, Hybrids, Dragons, Scion, Luxoria-Data, Synoid, BroodWar) | зависимость + профиль (`UserData.xml` или новый файл + строка в `Base.SC2Data/GameData.xml`); в Б — библиотека | **да**, по моду |
| прочие `crossover-*` с `CRace` | по списку `check-races.mjs`, отдельным решением | отдельно |
| `sc2api.mjs` | не трогается | — |

## 5. Как проверять (вопрос 3)

Есть и используется: `sim/check-game-build.ts` (`--vise=`; из `C:/MODDING/modkit-extensions-blizzard/starcraft2` через
`node_modules/.bin/tsx`), `test_profiles.py`, `test_topology.py`, `test_nod_production.py` (переезжает), `game/vise-smoke.mjs`
(`--test-mod`, `--no-mod`, `--dep=`), `game/bisect-races.mjs`, `game/run-factions.mjs` (H1/I1/I2/J1/J5), `game/tech-coverage.mjs`.

| # | Тест | Что доказывает | Игра |
| --- | --- | --- | --- |
| T0 | `check-races.mjs` | список рас модов и наличие профиля; профиль ссылается на существующие юниты/способности | нет |
| T1 | офлайн-компиляция ViseAI (check-game-build) | мод без единого id кастомной расы собирается; общие функции не конфликтуют | нет |
| T2 | `vise-smoke` ViseAI, Terran vs Protoss, Amphion | регрессия: стоки играет ИИ игры | да |
| T3 | `vise-smoke --test-mod` Terran vs Protoss | ядро на стоках (прежний PASS: 24–25 рабочих, 2 базы к 240 с) | да |
| T4 | ViseAI + tib-data, Nod vs GDI, Amphion, **без профилей** | раса мода играет через общую `AIMelee` по автоанализу | да |
| T5 | то же **с профилями** Nod/GDI | профиль из мода расы применился (разведчик NodEmissary, …) | да |
| T6 | пара `allraces-factions`: UED vs Dragons; Scion (Gen) vs TalDarim | строитель UED по профилю, баффы Dragon | да |
| T7 | два мода рас в одной карте (tib-data + UED) | профили разных модов не мешают | да |
| T8 | карта без ViseAI с модом расы и профилем | профиль — просто данные, карта не ломается | да |
| T9 | `bisect-races` на прежние 101 id — диагностика | причина поломки скрипта (мод больше не генерирует эти функции) | да |
| T10 | `run-factions` H1, I1, I2 для Nod/GDI/Scrin/UED/Dragons | регрессия ядра после переноса `RaceConfig` в профиль | да |
| T11 (Б) | карта с библиотекой мода расы, ViseAI и без ViseAI | вызов по имени работает; без ViseAI — null, ошибок нет (E9) | да |

## 6. Порядок этапов и риски (вопрос 4)

* **Этап 0:** E8 (одна игра), затем E4; E1 и E9 — только если E8 отрицателен.
* **Этап 1 (моя папка):** ViseAI без рас + общие функции (или вход по имени для Б), `ViseAIData`, расширение схемы и чтения
  профиля, `race-config.mjs --userdata`, `check-races.mjs`; T0–T4.
* **Этап 2:** tib-data (после одобрения файлов): профили Nod/GDI/Scrin, перенос Nod-тестов; T5, T8.
* **Этап 3:** `allraces-factions` по одному моду; T6, T7.
* **Этап 4:** прочие моды по `check-races.mjs`; T9, T10 — регрессия.
* Готово, когда grep по `ViseAI.SC2Mod` и `tools/ai` (без `game/out`, `integration/`, тестовых карт) не находит id рас
  кроме `Terr|Zerg|Prot`, и T2–T7 PASS.

| Риск | Смягчение |
| --- | --- |
| E8 отрицателен | вариант Б; для карт без пересохранения — В (слоты) только по решению пользователя |
| общий `AIMelee` вызывается и для стоковых рас при отсутствии суффиксных | суффиксные стоковые остаются, общий проверяет `PlayerRace` и для `Terr/Zerg/Prot` уходит в `...Native` |
| два AI-мода с `Computer.galaxy` (ViseAI + AllRaces2-AI) | один AI-мод на карту — в README |
| профиль ссылается на юнит, которого нет (мод загружен без ассетов/данных) | загрузчик уже помечает профиль partial; T0 проверяет офлайн |
| поля новой схемы не помещаются в границы `SettingsRuntime` (256 полей на тип, 1024 значения) | новых полей 8 групп, до 44 значений — в пределах |
| 101 id ломал скрипт: причина неизвестна | после рефакторинга мод их не содержит; T9 — чтобы знать порог |
| правки чужих модов | только по одобренному списку; `DocumentHeader` — через `writeDocumentHeader` |

## 7. Формат запроса на тест

```
ЗАПРОС НА ТЕСТ
Карта: <Amphion.SC2Map | карта-проба>
Команда: node tools/ai/game/vise-smoke.mjs C:/MKTEMP/<run> <race1> <race2> [--dep=…] [--seconds=…]
Длительность: …
Смотреть: PASS/FAIL, счётчики UniversalAI/Calls/*, PlayerRace игроков, рабочие/базы к t, ошибки компиляции скрипта
```

## 8. После рефакторинга (не смешивать с основной задачей)

* J1: переправа рабочего Medivac — груз теряется в полёте (журнал Ferry `6363636…`, release в состоянии 2);
* зависание Tal'Darim против Dragons на 1582 с — причина не найдена;
* PvT на VeryHard: 25:57 вместо 37:22;
* Keiron (варп-заряды) — исправлено только в коде, нужен прогон;
* J5, B–G, C не запускались; H1 прошёл.

## 9. Что нужно от пользователя

1. Разрешить этап 0 (E8 — одна игра оператора).
2. Выбрать место схемы: новый `ViseAIData.SC2Mod` (рекомендую) или `RTSShared.SC2Mod`.
3. Перед этапами 2–3 — одобрить список файлов в tib-data и `allraces-factions` (§4).
4. Если E8 отрицателен: нужен ли вариант В для ладдерных карт без пересохранения скрипта.
