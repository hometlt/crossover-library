[Актуальное руководство ViseAI](../../mods/ViseAI.README.md) · [Аудит и команды, 15.12.2026](UNIVERSALITY.md)

[План и критерии ViseAI 1.0](PLAN_VISEAI_DEVELOPMENT.md) · [Промпт для новой сессии](VISEAI_1_0_AGENT_PROMPT.md)

> Архивный checkpoint05.11.2026: runtime38a863. Terran expansion22/22 (3базы,32SCV,2активные после истощения стартовой, накопление/резерв200), газTerran16/16, stock construction139/139.18проверок генерации PASS. Контролируемые стенды; ладдер3поражения/0побед. P/Z-расширения, upgrades/high-tech, длительная игра, many-bot FPS и standalone AI.SC2Mod/интеграция ещё открыты. Основной tib-data не изменён. Primary receipt: F:/MKTEMP/tib-universal-ai-continuation-20261104/EXPANSION_PROGRESS_CHECKPOINT_20261105.json.

> Исторический газовый checkpoint05.11.2026: автономный газ проверен на Terran/Protoss/Zerg по16/16 (19настоящих рабочих,3газовых слота, фактическая добыча). Последняя версия отдельно прошла Terran16/16, stock139/139, безгазовые Terran13/13 с восстановлением производства и Zerg23/23. Точные версии и primary receipts: F:/MKTEMP/tib-universal-ai-continuation-20261104/GAS_ECONOMY_CHECKPOINT_20261105.json. Ладдер:3действительных TvT против Elite,3поражения,0побед. Экспансии, технологии/апгрейды, поздняя игра, many-bot FPS и самостоятельный мод/интеграция ещё не завершены. Основной упакованный tib-data в этой работе не изменён.

> Разработка AI ведётся напрямую на Galaxy; GUI-конвертация не требуется.
> Планировщик: до двух обычных проходов и одного срочного за0.25 игровой секунды.
> На проход — не более16 приказов,64 проверок и4 macro-шагов, также ограниченных
> профилем. На такт — не более48/192/12 соответственно. Это договор бюджета
> адаптеров, а не доказательство FPS или ограничения стоимости одного native call.
> Реестр задач добавляет до16 проверок за такт; всего максимум208 проверок.
> `RequestUrgent(p)` объединяет повторные сигналы; обычная очередь сохраняется.
> При15 ботах обычный обход занимает не более8 тактов (2 игровых секунды).
> Повторное обслуживание одного игрока в том же такте исключено.
>
> Прямой тестовый сценарий: `python tools/ai/build.py --native-map --output
> C:/MKTEMP/tib-universal-ai-20261102/scheduler-20261103/MapScript.galaxy`.
> Карта Scheduler-Direct-Void.SC2Map:54 проверки прошли в SC2,128/128 юнитов
> получили приказы и продвинулись, пик16 приказов за проход. Это не FPS-тест15ботов.

> Текущее состояние03.11: AllRaces2-AI удалён из DocumentHeader и DocumentInfo
> основного tib-data через исправленный metadata writer; явно подключён Void.
> Native Sandbox startup/chat spawn прошли. Это не завершает интеграцию общего AI,
> адаптера экономики Nod или подключение игроков к новому планировщику.
> Подробности: `reports/DOCUMENT_HEADER_AI_MIGRATION_2026-11-03.md`.

### Zerg native failure and fair pending traversal — corrected23/23

Zerg traincache-v1 completed21/23, failing16 and19. It produced16Drone,
3Overlord,1SpawningPool and8Zergling with normal initial funding. Worker
registration was16, service faults0, peak4orders/slice, catalog915/capped0.
However combat registration was0 with32pending units, and focused steps257.
The native observer check passed: two Computer slots, Observer16 and
playerCommon/observedPlayerId1. Own PID58060 quit3ms and its exit was observed.
GameInfo reported VeryHard for both slots despite debug VeryEasy requests;
ordinary Elite acceptance must verify actual native difficulty, not input alone.

ArmyPolicy's first unresolved pending unit previously broke the entire loop.
It now uses a bounded per-player cursor, preserving four visits per work call
and allowing already-classified units behind an unresolved one to proceed.
The shared focused traversal now checks256 before charging/incrementing another
step. No global/player budget was increased. Existing23assertions are unchanged;
18configuration and17observer request checks pass. Corrected Zerg/Terran fair-v2
and current-v21/139 maps match current generated source and exact manifests in
fair-v2-source-verification.json. Corrected Zerg completed23/23 plus the native
observer check:8registered Zergling,6remaining unresolved pending units,
focused steps256,915catalog nodes/capped0,0service faults and peak6orders/slice.
The same assertions failed16/19 before the fix and now all pass. Own PID67444
quit4ms and was absent at the post-check; a new foreign Grey Goo client was
left untouched. Terran fair-v2 and current-v21/139 remain unrun. No Elite match
or many-bot proof exists.

### Victory target selected by the user — Elite

The user selected **Elite, without cheat bonuses**. The ordinary-match target
is API VeryHard / native c_skirVeryHard=7, not campaign Brutal or Cheater Insane.
ELITE_ACCEPTANCE_TARGET.json records the decision and required engine victory,
normal economy/fog and saved replay. No such match has run yet. Historical
Brutal references below describe the earlier wording of the same objective.

### Observer match preparation — controlled native acceptance passed

The existing tools/sc2api/sc2api.mjs start method now accepts paired
computerPlayers/observedPlayerId options. It constructs computer slots plus an
observer and joins through observedPlayerId, retaining the same protocol,
launch, catalog and cleanup owners. Default participant/computer requests are
unchanged. A preimage and untouched-byte proof are retained under the current
F testing root; unrelated shared harness edits were preserved.

17 no-game checks exercise the actual start method with a stubbed request:
default requests/catalog loading, observer join, configuration snapshot,
15computer bound, malformed pairs/enums and sparse arrays rejected before IO.
This proves local request construction only, not native observer or15bot play.
The race/difficulty strings are pinned protocol enums; no guessed Brutal alias
is accepted. Exact native Brutal difficulty qualification remains required.

Zerg traincache-v1 has an observer manifest reusing the exact same saved map.
The existing build-acceptance runner will require two native Computer slots,
no Participant slot and playerCommon for observed player1, in addition to the
23Galaxy assertions. The observer variant passed its native player-slot/perspective check in both
Zerg runs. The corrected Zerg run also passed all23Galaxy conditions. This
qualifies the observer fixture route, not an ordinary Elite match or15bot run.

### Train discovery cache — pending native qualification

The shared CatalogNode now records whether its declared ability edges include
CAbilTrain. The existing CatalogLink updates this flag; CatalogRequest clears it
when a node is allocated/reused. ProductionChooseTrain waits for the complete
unit ability table, then rejects train-free types without walking the same
edges for every worker. It no longer advances unrelated unit behavior/weapon
metadata just to find Train. Positive candidates still use native ability
existence/enabled checks. No player budget, timer, order or faction ID was added.

18 configuration tests pass. Native tests for this change have not run.
Previously passed Terran21/Protoss21/current-v19-139 are pre-cache snapshots.
New Terran/Zerg cold maps contain23conditions (including negative worker and
positive HQ Train metadata checks); current-v20 retains139regression conditions.
Exact artifacts/source hashes are in traincache-source-verification.json under
F:/MKTEMP/tib-universal-ai-continuation-20261104. Do not claim an opening-time
or FPS improvement until the current maps have run and timings are compared.
Grey Goo claimed the next game slot; this chat has no active SC2 client.

### Race-neutral startup — Protoss checkpoint

The same kernel completed **21/21** with a native Protoss computer slot:
16Probe,8Zealot,1Gateway,4Pylon,0service faults,8registered combat units,
peak6orders/slice,1956catalog nodes/capped0 and23focus steps. Income marker
saturates4096 and must not be read as exact income; final mineral bank3305.
Native requirements stayed enabled, original restrictions stayed off. No
player2 funding was added after the50mineral start. Owned PID45224 quit2ms
and its exit was independently observed. A foreign KW client overlapped part
of the run; this is not a qualified parallel-client/performance result.

Only fixture unit IDs/map race and the runner's validated manifest race were
changed. Generic AI Galaxy source remains the same as cold-v6b/current-v19.
The first Zealot appeared around gameLoop6620 (~295.5seconds under the harness
22.4loop convention), versus first Marine loop4864 (~217.1seconds). These
opening delays need improvement before claiming competitive Brutal readiness.
The runner rejects an invalid race before creating output or launching SC2.

Artifacts under F:/MKTEMP/tib-universal-ai-continuation-20261104:
protoss-cold-v1-manifest.json, protoss-cold-v1-run-1/report.json,
race-fixture-input-verification.json and race-selection-validation.json.
Zerg cold-v1 map is saved with initial Hatchery/12Drone/Overlord and normal
funding/rules, but is unrun. Shared launch queue: C:/MODDING/SC2_TEST_QUEUE.md;
Grey Goo is next, then Zerg after that owner releases its turn. Ordinary
Brutal victory/replay and many-bot performance remain open.

### Autonomous runtime checkpoint — 04.11.2026

The source now provides explicit `libCCAI_gf_DefaultStart(p, home, exit)`.
Use a computer player and grant the library exclusive control of that player;
the calling mod must stop its previous AI. Calling `InitLib` alone never starts
control. `home` and `exit` may be null: the runtime uses the player start and
a provisional point towards the playable map center. A prior `Configure` is
optional. The default composition reuses harvesting, production, economy,
technology, intelligence, construction and army registration under the existing
shared scheduler and budgets. It adds no per-unit timers.

For a mod-neutral script without named Nod/TerranExample/WarcraftExample
configuration wrappers, generate:

```powershell
python tools/ai/build.py --runtime-only --output F:/MKTEMP/UniversalAI.galaxy
```

Include the generated Galaxy script in the consuming mod and call
`libCCAI_gf_DefaultStart(p, null, null)` from its startup after handing over the
computer player. Check the returned bool. Repeating it for the same active
runtime is idempotent; `libCCAI_gf_Detach(p)` stops control. This is a source
integration recipe; a standalone packaged AI.SC2Mod has not been delivered.
Existing optional UserData configuration remains available to consuming mods.

ArmyPolicy discovers build/train recipes from owned actors through the shared
catalog. A bounded focused traversal classifies candidate products without
waiting for the entire catalog. Candidate ranking currently uses cost and a
coarse anti-air preference. Actual order validation, payment and execution stay
with the existing owners. Automatic army claims preserve explicit/economy
claims; an obsolete technology claim can be reused only after its parent is
confirmed inactive. Full counters, gas/power/expansion, production scaling,
walls and tactical templates remain unfinished.

18 configuration tests pass. The latest cold-start diagnostic run completed
15/21: the fixture had forced native tech-tree restrictions on, which changed
SCV/Barracks from allowed to denied. Cold-v6b preserves the initial native
restrictions and still requires technology requirements to remain enabled.
Its map is saved with SHA256
`61a56b4fd484b641b55c84f4ec6c70a9ab26af6d061fd403e5b4597727ebec40`.
Cold-v6b completed **21/21** in SC2:16SCV,8Marine,1Barracks and3SupplyDepot,
3380minerals collected,2380banked,8registered combat units,0service faults,
peak5orders/slice,1714catalog nodes without capping and17focused scan steps.
The original native restrictions remained off and technology requirements
remained on. No player2 funding was added after its50mineral start.
This is a controlled economy/startup fixture with tib-data dependencies; it is
not an ordinary opponent match. Current-v19 completed **139/139** against the current generated source,
including construction, resource/worker bookkeeping and prerequisite ownership.
Both owned clients exited and no SC2 process remained at the post-check.
Stock Brutal victory/replay and many-bot performance are still unverified.

Current artifacts: `F:/MKTEMP/tib-universal-ai-continuation-20261104/`:
`cold-v6b-manifest.json`, `Autonomous-cold-v6b.SC2Map`,
`MapScript-cold-v6b.galaxy`, `cold-v5-diagnostic-run-1/report.json` and
`CURRENT_STATE.json`, `current-v19-run-1/report.json` and
`current-runtime-source-verification.json`. The public map route initially returned a bare MPQ carrier;
fresh public opens restored SC2Map recognition without modifying Modkit.

### Technology planning checkpoint — 04.11.2026

TechRuntime adds opt-in demand-driven prerequisite claims to the existing
ProductionDemands owner (policy2 + parent product). Explicit0 and economy1
claims win. TechStart follows ProductionStart; TechWork advances the existing
requirement evaluator from a macro hook. Build/train visitors defer only the
blocked recipe, allowing its prerequisite recipe to proceed. Completed/withdrawn
parent paths clear automatic claims; ancestry traversal is bounded16steps.

Requirement observations use16fixed cache entries/player and the shared graph.
False unit-count leaves, And/Or branches and increasing binary comparisons
can supply a concrete Count.Unlock candidate. Queued aliases suppress duplicate
construction. Existing creation/lifecycle/paid-order hooks and whole-match
upgrade/owner callbacks invalidate observations without per-unit polling.
Observations across slices remain heuristic; native order validation authorizes
all spending. Unknown contexts retain engine validation. Or-branch choice,
unowned producer discovery, research/morph/warp execution and autonomous army
policy are not completed by this change.

V15 run-2 reached **135/139**. The automatic Barracks→Factory path, cancellation
and explicit-cap checks passed. Failures82/85/87 exposed a consumed Drone ghost
registration (extra recruitment); failure128 was the fixture calling SetFloor
outside its required macro scope. V17 captures builder registration tag before
consumption and performs one-shot cleanup even if its native handle retires;
it also runs reserve setup through the existing macro hook. V17 keeps139checks.
V17 run-2 completed **139/139** with Direct3D11 requested through the existing
harness. Factory goal alone produced Barracks then Factory; root cancellation
cleared its unpaid claim and an explicit Barracks cap won. Native workers and
registration agreeSCV1/Probe1/Drone2; exactly2worker train orders; no reserved
minerals or live construction task at the end. Catalog2624nodes, capped0.
V15 launch1 and V17 launch1 ended before API startup; these are not map verdicts.
V16 is retained as an unrun intermediate. Own PID62660/MCP52992 tree exited.

Artifacts: universal-construction-20261104/v15-source-verification.json,
native-v15-run-2/report.json, v17-source-verification.json, v17-manifest.json,
native-v17-run-2/report.json. V17 139/139 is the latest passing native snapshot.
Main-mod/library bootstrap, ordinary race starts,
many-bot metrics, tactics/base reasoning and stock Brutal victory remain open.


### Requirement runtime checkpoint — 04.11.2026

V14 completed **115/115** in SC2: the previous102conditions plus13checks for
incremental requirement evaluation. Covered alias count before/after Barracks,
constants0/1, upgrade count, Not/And, AtUnit→unknown, invalid root rejection,
8step work cap and stale result invalidation afterDetach. Other implemented
operators are not individually native-qualified by this fixture. The shared
catalog reached1929nodes without capping; supply selectedSupplyDepot; workers
SCV1/Probe1/Drone2, exactly2train orders and185minerals native income.

V13 did not execute its script. RequirementsRuntime called the shared macro
budget function before its prototype, formerly placed in WorkerRuntime. The
single prototype now lives in StrategicCore before all inserted modules.
The partial language diagnostic did not detect this native compile-order error.
V13's failed map/report remain. V14 also requires a successful evaluation start
before accepting a fixture result, preventing stale-result false positives.

Proof: universal-construction-20261104/v14-source-verification.json,
v14-manifest.json and native-v14-run-1/report.json. Own PID75168 and MCP4024
subtree exited. This controlled debug-funded fixture does not prove autonomous
technology-chain construction, main-mod/standalone library delivery, cold-start
matches, many-bot performance or an ordinary Brutal victory/replay.


### Technology graph checkpoint — 04.11.2026

V11 ran 101/102: Factory command requirements resolve through the native Use node
to the raw technology alias and concrete Barracks unlock candidate. Native order
validation rejects Factory before Barracks and accepts after it. The failing
assertion used TechTreeUnitCount for an alias; the native header provides
TechTreeUnitAliasCount. V12 changes those two fixture calls only. This is
structural dependency discovery, not an implemented technology planner.

V12 run-1 was interrupted by Windows EPERM on atomic report replacement during
a live report read, before completing the scenario. It is not an AI verdict.
The runner now retries only EPERM/EBUSY up to20 times at25ms; four injected
transient/permanent/error cases and node syntax check pass. After the foreign
client exited, V12 run-2 completed **102/102**, with no failed assertions.
The raw alias count is0 before Barracks and1 after; native Factory validity
changes false→true. Catalog1912nodes, capped0. SupplyDepot selected; workers
SCV1/Probe1/Drone2;2worker train orders and160minerals native income.
Own SC2 PID38304 and MCP65096 tree exited; foreign Editor70732 untouched.
Artifacts: universal-construction-20261104/v11-source-verification.json,
native-v11-run-1/report.json, v12-source-verification.json,
native-v12-run-1/report.json.pending, v12-report-retry-verification.json,
native-v12-run-2/report.json. V12 was the passing base for V14; main-mod,
cold-start, many-bot performance and ordinary Brutal acceptance remain open.


### Requirement evaluation API

`RequirementsRuntime.galaxy` consumes the existing shared CatalogRuntime graph.
It does not parse catalogs again, issue orders or create per-unit timers.
`RequirementBegin(p, useNode)` starts one request for an enabled player; an
already pending request rejects replacement. Call `RequirementWork(p)` from the
player's current macro hook. It spends the existing macro/scan budgets and visits
at most8steps per call, with32stack frames and256total steps per request.

`RequirementStatus(p)` returns0 invalid/stale,1 pending,2 known numeric value,
3 unknown/unsupported/capped. Read `RequirementValue[p]` only for status2.
`RequirementCompletedAt[p]` records the observation tick; start a new request
for a fresh decision. Native counts can change during a multi-tick traversal,
so this result is a planning observation; the existing native order gate still
checks the actual command before issue. Configure/Detach and catalog epoch
changes invalidate old results without another registry or cleanup thread.

Global unit/alias, upgrade, ability and behavior counts use native TechTree
functions. Const, AllowUnit/Upgrade/Behavior, boolean logic and binary numeric
comparisons are implemented. AtUnit counts, AllowAbil command context,
CountEffect and arithmetic operators currently return unknown. A dependency
found via Count.Unlock is a planning candidate; it is not an equivalent count.
V13 adds13native assertions to the existing102fixture; native verdict is recorded
separately in CURRENT_STATE.json and the run report, not inferred from export.

# Общий стратегический AI

Состояние на 04.11.2026: общее ядро, каталог, UserData, добыча,
производство и разведка реализованы и проверяются отдельными сценариями.
V17 прошла **139/139** в SC2. По одной конечной заявке Factory ИИ сам создал
заявку Barracks, построил зависимость и затем Factory. Отмена исходной цели
снимает неоплаченную зависимость; явный запрет мода остаётся сильнее.
Исправлена очистка поглощённого рабочего по захваченному ID регистрации:
счётчики и реальные юниты совпадают1SCV/1Probe/2Drone, лишнего найма нет.
Источник/карта/отчёт: C:/MKTEMP/tib-universal-ai-20261102/universal-construction-20261104/,
v17-source-verification.json и native-v17-run-2/report.json. Это прогретый
смешанный стенд с отдельными тестовыми бюджетами, не обычная партия или FPS-тест.

Nod-оборона/восстановление50/50 и ресурсный floor232/232 относятся к своим снимкам.
Выбор производственных зданий, технологий, экспансий и армии ещё не завершён.
Основной мод не подключён; отдельная библиотека/bootstrap не поставлены.
Победа над обычным стандартным Brutal и производительность множества ботов не доказаны.

## Граница общего ядра и адаптеров

| Общее ядро | Адаптер фракции |
| --- | --- |
| Один периодический планировщик, очередность игроков | Получение наблюдений из движка и сохранённой разведки |
| Восстановление, оборона, развитие, атака, гистерезис | Команды постройки, размещение, морфы и конкретные технологии |
| Потребности в рабочих, лимите, питании, армии, расширении | Сопоставление минералов/газа, тиберия, золота/дерева и собственных ресурсов |
| Реестр армии, обработка частями, ограничение числа приказов | Классификация рабочих, армии, транспорта, героев и технических объектов |
| Проверка владельца, очереди, стоимости и принятия приказа | Особые способности, захват, развёртывание, герои, предметы, upkeep |
| Защита от устаревшего снимка после смены конфигурации | Регистрация/удаление/переклассификация при создании, смерти, захвате и морфе |

Это универсальность правил **внутри SC2-мода**. Исполнение использует Galaxy и
нативные SC2 orders. Профили других игр задают их механику в SC2, а не запускают
этот Galaxy-код в другом движке.

## Исходники

- `StrategicCore.galaxy` — единственная реализация общей стратегии.
- `TaskRuntime.galaxy` — общий реестр задач и контроль прогресса. `build.py`
  соединяет его с ядром; отдельный сырой StrategicCore не является готовой библиотекой.
- `TaskTests.galaxy` — игровые проверки задач, состояний ожидания и жизненного цикла.
- `CatalogRuntime.galaxy` — общий нейтральный структурный граф каталога;
  `CatalogTests.galaxy` — его отдельные native-проверки.
- `NodDefense.galaxy` — адаптер специализации узлов и размещения связанных турелей;
  использует общий платёжный шлюз и бюджет, не входит в нейтральный исходник.
- `NodEconomy.galaxy` — политика экономики/питания/обороны и подключение Nod.
- `profiles.json` — настройки и описание адаптеров. Nod — кандидат миграции;
  Terran/Warcraft — примеры, автоматически не включаются.
- `build.py` — проверка конфигурации и генерация прямых Galaxy
  функций настройки. Не читает и не изменяет игровые пакеты.
- `NodCorrections.galaxy` — кандидат замен BuildUnit/BuildPriorityUnit активной CAI1
  для общего ядра CAI2.
  Требует сохранения прежних GUI ID и callers; не добавлять как ещё одну библиотеку.
- `StrategicTests.galaxy`, `NativeTestMap.galaxy` — изолированный игровой стенд.
- `native-acceptance.mjs` — сценарий поверх существующего `tools/sc2api`, без
  собственного клиента протокола или подключения к чужому процессу.

Поля `economy`, `resources`, `specificMechanics` описывают адаптер. Они не создают
его реализацию. Пример Warcraft пока не реализует героев, creeping или upkeep.
Имена новых адаптеров не требуют ветвления в общем ядре.

## Подключение адаптера

1. Вызвать `Configure` либо сгенерированную `ConfigureNod` и проверить результат.
   Настройка отключает прежний профиль и инвалидирует его снимок.
2. Передать `Attach` три Galaxy trigger: Sense, Macro, Army. Их контекст —
   `CurrentPlayer`; обработчики выполняются синхронно и не должны вызывать `Wait`
   или запускать бесконечные циклы. Текущая версия обслуживает слоты 1..15.
3. Sense публикует **полный** снимок через `Observe` с текущей `Revision` и цели
   через `SetGoals`. Пока снимок не готов, приказы не исполняются. Отсутствующую
   цель передавать как null; не выбирать скрытую цель по всему каталогу юнитов.
4. Macro использует результаты `NeedWorkers/NeedSupply/NeedPower/NeedArmy/NeedExpansion`.
   Общие `TryProduction`/`TryTrain` проверяют бюджет и владельца. Производитель
   должен быть свободен; worker-builder адаптер сначала резервирует рабочего.
5. Army выполняет только особые действия; обычное движение и атака выполняются
   общим `ArmySlice`. Особо управляемые юниты временно исключаются из реестра.
6. Поддерживать реестр `RegisterCombat`/`UnregisterCombat` событиями и ограниченной
   проверкой морфов. В реестр не попадают рабочие, здания, снаряды и технические
   объекты. `Detach` отключает дальнейшую работу и освобождает ссылки на группы.

Бюджеты кооперативные: адаптер обязан использовать общие методы и не обходить
их прямыми приказами. `scansPerSlice` ограничивает логические шаги, а не время
произвольного нативного поиска. Тяжёлый поиск внутри одного callback остаётся
ответственностью адаптера. Специальные валюты адаптер проверяет/резервирует сам;
общий `TryTrain` проверяет нативные minerals/vespene/Food.

## Проверки и сборка нейтрального исходника

```powershell
python -B -X utf8 -m unittest discover -s tools/ai -p test_profiles.py
python -B -X utf8 tools/ai/build.py --output F:/MKTEMP/tib-sandbox-20261101/ai/StrategicCore.generated.galaxy
python -B -X utf8 tools/ai/build.py --with-tests --output F:/MKTEMP/tib-sandbox-20261101/ai/StrategicTest.generated.galaxy
```

Нативное оформление принадлежит публичным операциям Modkit. В текущем прогоне:
`blizzard/sc2-triggers.galaxy-to-triggers` → `trigger-to-galaxy` →
`blizzard/sc2-map.derive-new`. Для итоговой карты использованы `documentKind: map`,
`initialization: library` и штатные InitLibs/InitGlobals/InitTriggers/InitMap.
Вариант preserve проверялся раньше, но оставлял видимые startup wrappers;
строка `initialization: map` не поддерживается.
Сохранять нужно **все** выданные script/header, включая header карты.
В текущем provider header называется LibMap_h.galaxy, а исполняемый скрипт в
нативном пакете карты размещается как MapScript.galaxy.

Использовать штатный ModI для целочисленного остатка. В проверенном `%`-варианте
конвертер создавал видимый безымянный FunctionDef с подписью Binary Expression.
Проверка только поля Identifier его не замечала: нужен обход Root/Category и
разрешение подписей. Для тестовой карты также убраны synthetic trigger-значения:
подключение тестовых callback выполняется внутри их библиотеки, а карта вызывает
обычную функцию StartNativeFixture. Цикл с глобальной границей записан штатным
While, чтобы не создавать fallback For Statement.

Квитанции и запросы публичного MCP:
`F:/MKTEMP/tib-sandbox-20261101/ai/`. В `fixtures/1024-final/` сохранены документы и SHA
нагрузочного сценария. Итоговые результаты перечисляются в
`reports/OWN_AI_2026-11-02.md`.

```powershell
node tools/ai/native-acceptance.mjs F:/MKTEMP/tib-sandbox-20261101/ai/SharedAI-NativeAcceptance.SC2Map F:/MKTEMP/tib-sandbox-20261101/ai/new-run
node tools/ai/native-acceptance.mjs F:/MKTEMP/tib-sandbox-20261101/ai/SharedAI-NativeAcceptance-1024-final.SC2Map F:/MKTEMP/tib-sandbox-20261101/ai/new-run-1024 1024
```

Стенд требует33/0 нативных проверок и сохраняет report.json через промежуточный
файл. Итоговый1024-прогон: `ai/native-run-1024-recheck/report.json`,5/5 PASS.
Размер должен совпадать с константой тестовой карты. Запускать последовательно,
когда нет другого игрового теста; чужие клиенты не закрывать. Это fixture с
искусственными наблюдениями стратегии, созданием армии и ресурсными маркерами,
а не проверка честности разведки, экономики или баланса.

## Следующий этап Nod

Использовать актуальные CAI1/CAI2 из сохранённого пакета, прочитанного через MCP.
`tools/.ai/Nod/LibCCAI*` — отдельная архивная версия, не активная библиотека мода.

Перенести один проход существующей макрологики и регистрацию ролей в адаптер;
сохранить размещение blueprint, MCV/Emissary, ремонт, harvest и специальные
способности. Перед включением отключить старую стратегическую точку запуска,
а не запускать второй контроллер поверх неё. Старые бесконечные producer/worker
циклы нельзя синхронно вызвать из callback общего планировщика.

Затем согласованно удалить зависимость AllRaces2-AI из DocumentInfo и
DocumentHeader через квалифицированный native writer, перепроверить замыкание
include на Void и собственные библиотеки. Изолированная карта Void не доказывает
готовность этой миграции. Сохранение в Editor, Nod-прогон и матч против SC2
требуются отдельно.

## Packed stage с существующей CAI2

`python -B -X utf8 tools/ai/build.py --library-id CAI2 --output <temporary-source>`
меняет только namespace общего исходника. По умолчанию остаётся CCAI. Это не
включает игроков. Первая нативная копия с этим ядром:
`F:/MKTEMP/tib-sandbox-20261101/ai/cai2-stage/TibData-SharedCore-Stage.SC2Mod`.
В ней15 документов записаны и перечитаны через public MCP: GUI, scripts и12 locales.
Новых файлов внутри MPQ не требуется. Другие библиотеки не ссылаются на прежние
GUI definitions CAI2. Старый экспериментальный AI2 заменён; active Nod CAI1 пока нет.

[Owner patch и проверки writer](modkit-patches/README.md) содержат частную
квалифицированную реализацию batch replacement и исправление MPQ base64 stack
overflow. Общая установка не изменена. Повторный undo после redo имеет открытый
`plan-invalid`, не считать весь цикл истории прошедшим. Stage не проходил Editor
save/game и ещё содержит старую AI dependency; для личного теста Nod он не готов.


## Bounded Nod production component (02.11, continuation)

`NodProduction.galaxy` supplies one bounded producer step for CAI1 and the existing
CAI2 scheduler: explicit primary/support queues, native specialize blueprint prices,
completed-blueprint placement, and a builder registry with owner/morph/death
reclassification entry points. `nod-production.json` is the readback/provenance
receipt for all20 bindings, not another runtime configuration loader.

`StrategicCore.galaxy` now centralizes ability/deploy/placement order validation and
budget spending in TryAbility. TryProduction retains its idle-only policy for normal
training and delegates the actual issue to that gate. The CNC component checks its
own channel and uses the same gate. It issues no direct UnitIssueOrder.

This is an opt-in production component, **not the completed Nod economy adapter**.
No player is attached and the old startup/AI dependency is unchanged. The caller
must initialize bindings once, register builders, select demand, and supply valid
observed placement targets. The component does not choose expansion locations,
run the old global placement scans, or automatically execute the historical build
order. Lifecycle functions are entry points until owning event triggers are wired.

GUI documents and baseline SHA are in `integration/nod-production-20261102/`.
CAI1 documents there are fragments: append named definitions only, preserve all
existing CAI1 IDs/root items/includes and adapt initialization; never overwrite the
active CAI1 library with the fragment's generated startup. CAI2 is the replacement
shared core. There are0 colliding CAI1 IDs. No full Triggers/archive replacement is
authorized by this package. Before integrating, refresh and compare the native
base SHA and regenerate affected GUI scripts through the owner.

Current configuration/static tests:14 PASS. Current base native suite expects41
checks (33 previous +8 shared gate guards/budgets). The combined isolated fixture
also includes12 Nod queue/guard checks, for53 total; these do not prove real CNC
queues or an actual Nod economy. Its results are recorded in the current handoff.
The runner accepts an explicit expected assertion count as its fourth argument:
`node tools/ai/native-acceptance.mjs ABS_MAP ABS_TEMP_OUTPUT 128 53`.
Historical33-assertion maps must be run with an explicit fourth argument33.


Текущие временные данные этой AI-сессии по поручению пользователя перенесены на
`C:/MKTEMP/tib-universal-ai-20261102/nod-adapter-20261102`. Новые outputs — только
`C:/MKTEMP/tib-universal-ai-20261102`. Исторические F:-квитанции и общая private
конфигурация другого агента остаются источниками; они не переносятся этим mapping.
Журнал переноса: `C:/MKTEMP/tib-universal-ai-20261102/ai-relocation-20261102.json`.


## Задачи и прогресс юнитов

`TaskAssign(p, unit, job, stallTicks, deadlineTicks, expectedOrder, metric)` возвращает
положительный serial либо0 при отказе. Одна задача владеет командами юнита; её job
может обслуживать несколько очередей производителя. При отказе caller не резервирует
юнита. Текущий общий пул —8192 задачи, слоты освобождаются и используются повторно.
Поиск использует UnitGetTag и приватный DataTable key, без unit custom values.

Время задаётся четвертями игровой секунды. Активная задача обязана иметь stallTicks>0
или deadlineTicks>0. `TaskProgress(p,u,serial,metric)` принимает только рост показателя:
неизменный heartbeat не продлевает задачу. Перемещение по move отслеживается автоматически;
для производства, ремонта и способностей адаптер публикует фактический прогресс.
Для боя без перемещения задаётся срок операции либо прогресс подтверждается боевыми
событиями. Наличие attack-order само по себе не доказывает прогресс.

`TaskPause(p,u,serial,reason,ticks,hold)` задаёт явную причину ожидания. Обычное ожидание
имеет ticks>0 и пробуждает планирование по сроку. hold=true допускает ticks=0 для засады
или охраны. Абсолютный deadline задачи остаётся действующим. Общий ArmySlice сохраняет
владение такой задачи. `TaskFinish(p,u,serial,completed)` возвращает юнита контроллеру.
Старый serial после переназначения отклоняется.

`SetTaskHook(p,cleanup)` задаёт синхронную обработку терминального состояния. Обработчик
читает `Tasks[CurrentTask]`: job, serial, revision, reason, owner. Он освобождает резервы
именно этой задачи и ставит работу на пересмотр. Не вызывает Wait, новые назначения
или приказы: общие order/budget API блокируют их во время cleanup. Hook захватывается
при назначении, поэтому смена профиля не передаёт чужие старые резервы новому обработчику.

Смерть и смена владельца принимаются одним нативным обработчиком через EventUnit().
Морф, смена профиля, исчезновение цели/приказа, отсутствие прогресса и сроки проверяются
ограниченным обходом. На игрока — до8 задач в пределах его scan-бюджета, дополнительно
до16 живых задач всего за такт, включая отключённых игроков. Нагрузка не зависит от
числа когда-либо выделенных слотов; отдельных потоков и таймеров на юнита нет.

Периодический scheduler может восстановить lock только после того, как native
TriggerActiveCount подтверждает завершение его владельца. Живой/suspended обработчик
не сбрасывается. При прерванном cleanup его частичные действия не повторяются:
выдаётся CleanupFault; адаптеру нужна сверка собственных резервов. Это не rollback
чужого Galaxy-кода и не изоляция обработчиков, нарушающих договор без Wait.

Игровой результат: исходный task-сценарий105/105 PASS с128 движущимися юнитами.
Расширенный recovery-сценарий:111/113, первые две ошибки на проверках восстановления;
нормальные task/event проверки прошли. V2 использует настоящее периодическое событие
вместо синхронного вызова и ожидает завершения тестового потока. V2:113/113 PASS,
128/128 юнитов получили приказы и продвинулись, пик16. Отчёт:
`C:/MKTEMP/tib-universal-ai-20261102/tasks-20261103/native-recovery-v2-run-1/report.json`.
Искусственное native-исключение не вызывалось: проверены живой/остановленный
тестовый поток и завершённый владелец cleanup.
Основной мод пока не переключён на этот runtime. Реальные морфы фракций, много ботов,
полная экономика и Brutal-матч остаются отдельной приёмкой.


## Порционный автоанализ каталога

`CatalogRequest(catalog,id)` добавляет начальный тип в общий кэш. Анализ связывает
Unit→Ability/Weapon/Behavior, производственные Unit/Upgrade, цепочки эффектов и поведения.
InfoArray command index сохраняется отдельно от вложенного массива выпускаемых юнитов;
повторяющиеся продукты учитываются количеством. Роли распространяются к родителям
монотонной очередью; циклы не используют рекурсию. Новая раса не создаёт копию кэша.

Native scope metadata проверяется перед чтением полей. Фильтры целей учитывают обе
части include/exclude и целые токены. Вместимость транспорта проверяется на >0;
порог8 из старого анализатора не переносится. Неизвестные механики помечаются Unknown.

`CatalogBaseRoles(type)` возвращает известные структурные факты. `CatalogStatus(node,
epoch)` отличает pending/finished/partial; это не обещание полного понимания всех SC2
механик. Уже завершённый набор остаётся доступен, пока анализируется новый тип.
`CatalogReset()` меняет epoch и удаляет ключи/ссылки порциями. После модификации
структуры каталога мод должен запросить сброс. Эффективные цены, требования, здоровье,
урон и изменения конкретного игрока нельзя брать из этого нейтрального кэша.

Пределы:4096 узлов,8192 связей,1024 элемента поля; при ограничении результат partial.
На такт — один общий проход до16 примитивных шагов, не16 шагов на бота. Шаг может
читать несколько полей, поэтому это ограничение обхода, а не CPU/FPS-измерение.

145/145 native-проверок PASS с ядром/задачами/Nod guards;128 приказов/двигающихся
юнитов, пик16. Реальные данные проверены для оружия Marine, транспорта/лечения
Medivac и постройки SupplyDepot через способность SCV. Циклы/кап искусственные.
Отчёт: C:/MKTEMP/tib-universal-ai-20261102/catalog-20261103/native-v2-run-1/report.json.
Первый неудачный прогон без исполнения сценария сохранён отдельно.

Автоматический выбор начальных типов и загрузчик UserData реализованы ниже.
Полные DPS/контрсостав и применение графа в экономике ещё не подключены.

## Площадной урон из данных и триггеров

ViseAI выводит радиус урона и допустимые цели из графа эффектов каталога SC2. Один механизм обрабатывает штатные и кастомные способности с такой же структурой эффектов. Поддерживаются неподвижные зоны с уроном в момент создания или с задержкой, области попадания снаряда и зоны, следующие за носителем эффекта. Снаряд от наблюдаемого источника временно помечает его видимую ожидаемую точку попадания. Совпавшее событие попадания снимает прогноз этого залпа. Носитель учитывается, пока виден и эффект действует. Путь носителя оценивается по последним наблюдениям отдельно для каждого игрока. Для упреждающего уклонения нужен наблюдаемый сигнал и время на движение. Nova, Storm и Fungal, а также кастомные эффекты с произвольными идентификаторами используются в проверках каталога. [Проверки](game/test-area-threats.mjs)

Для снаряда с одной фазой наведения длительность прогноза оценивается по расстоянию от наблюдаемого юнита до точки попадания, скорости и разгону из каталога. Указанное время жизни боеприпаса ограничивает оценку. Для сложного движения используется указанное время жизни или короткое окно при отсутствии данных. Оценка ограничивается 30 игровыми секундами, затем добавляется четверть секунды на цикл наблюдения. [Реализация](tactics/Focus.galaxy)

Площадь урона считается отдельно для противников, войск владельца эффекта и союзников. В этой оценке учитываются фильтры поиска, фильтры цели эффекта урона и их AND-связки. Сложные валидаторы, зависящие от текущего состояния игры, могут оставить область в оценке возможного урона. [Кандидат и проверка своего Storm](HANDOFF.md#площадной-урон-по-своим-и-союзникам--11122026)

Мод с собственной триггерной механикой может передать опасную область через `libVISE_gf_AreaThreat(id, owner, carrier, centre, groundRadius, airRadius, duration, sameCliff)`, если скрипт мода видит эту библиотеку. Этот вызов предназначен для урона по противникам. В `libVISE_gf_AreaThreatTargets` те же параметры, затем `hitsEnemies`, `hitsOwned`, `hitsAllies`. Для неподвижной зоны передаётся `centre`, для движущейся — `carrier`. Радиусы задаются в клетках карты, длительность в секундах движка до 120. Нулевой радиус исключает соответствующую плоскость. Уникальный `id` задаёт вид опасности. Повторное сообщение с тем же владельцем, видом и центром или носителем обновляет время. Центр и носитель проходят проверку игровой видимости. Для области сложной формы передавайте отдельные круги, когда они становятся активными.

## Подключение мода через UserData

Пристройки, формы зданий, баффы и дополнительные очереди, которые ИИ не прочитал из данных сам, описываются правилами `UniversalAIProduction`: [руководство](PRODUCTION_RULES.md).

Для игровой сборки ViseAI генератор `make-ai-switch.mjs --vise-data` собирает
`ViseAIData.SC2Mod` со схемой `UniversalAI`. Мод фракции подключает эту схему
и добавляет свой экземпляр в каталог. Команда `node game/race-config.mjs --userdata=UED,Dragon`
печатает XML экземпляров для переноса. Поле `MeleeProfileVersion=1` включает
профиль, `Race` связывает его с текущей расой игрока. Для каждой расы задавайте
один профиль. Поля `TownHall`, `Supply`, `Extractor`, `Scout`, `Support`,
`Carrier`, `Builder*`, `BuffBehavior`, `BuffGiver` и `SkipUpgrade`
применяются перед автоопределением ролей. `BuffBehavior` и `BuffGiver` совпадают
по индексу. Если два экземпляра одной расы поддерживают версию 1, ViseAI использует
настройки по умолчанию. Неподдерживаемый экземпляр не мешает одному профилю версии 1.
Обычная сборка `node mods/make-ai-switch.mjs <каталог-модов> --vise` и вариант
`--vise-test` включают поправки только Terran, Zerg и Protoss. Кастомные расы
пользуются автоопределением и профилями из данных модов-владельцев. Старый флаг
`--stock-config-only` поддерживается для воспроизведения прежних команд. Карты миграции подключают
`file:Mods/crossover-library/tools/ai/mods/ViseAITest.SC2Mod`.
Стенд `--installed-vise` публикует состояние профилей в 734 и 735 для игроков 1 и 2.
Коды 0–6 означают отсутствие схемы, отсутствие профиля, неподдерживаемую версию,
применение, конфликт экземпляров, несовместимую схему и недопустимые данные соответственно.

Известное поле профиля с неверным типом или недопустимым числом значений
даёт код 5 до применения поправок. Более ранняя схема может опускать
необязательные поля. При повторной загрузке список `SkipUpgrade` заменяется
для выбранного игрока. Списки других игроков сохраняются.

Для проверки T0 подайте выгрузку разрешённого каталога карты с нужными зависимостями
и каталоги профилей владельцев. В выгрузке должны быть расы и все типы данных,
на которые ссылаются профили. Для проверки нескольких профилей повторяйте флаг
`--profile`. Флаг `--race` ограничивает вывод и требует наличия указанной расы.

```powershell
node mods/check-races.mjs C:/MKTEMP/resolved-melee-catalog.json '--profile=C:/MKTEMP/ViseMeleeProfiles.xml' --race=UED
```

Статус `candidate` означает, что переданный профиль версии 1 прошёл проверку
ссылок и структуры. `absent` означает, что профиль не передан для этой расы.
Проверка не запускает SC2. Наличие схемы в фактической цепочке зависимостей,
применение профиля и вызов зарегистрированного обработчика подтверждаются
игровым прогоном.


Если мод фракции уже объявляет `AIMelee<id>`, он может делегировать запуск
ViseAI через триггер `libVISE_RaceEntry_Func`. Владелец сначала проверяет,
доступна ли запись `ViseAIMeleeBridgeV1` в каталоге `c_gameCatalogUser`.
При отсутствии записи он продолжает штатный ИИ. При наличии получает триггер
через `TriggerCreate` и сохраняет его для следующих вызовов.
Для синхронного вызова удалить старое значение `UniversalAI/NativeMelee/Result/<игрок>`,
записать номер игрока в `UniversalAI/NativeMelee/Player` и вызвать
`TriggerExecute(handler, true, true)`. Обработчик сразу потребляет номер игрока.
Ответ 3 означает, что запуск передан ViseAI. При 2 компьютер отключён.
При 1 управление остаётся у обработчика владельца. Если ответа нет, действует
обычный путь фракции. Владелец может сохранить ответ первого обращения для
игрока. Карта задаёт режим до запуска melee. Обработчики разведки, юнитов и
волн владельца проверяют сохранённый ответ. Приёмка пути без ViseAI и вызова из нативной
`AIMelee<id>` требует игрового прогона.

Для вызова строителя через особую механику в экземпляре профиля можно указать
`BuilderCallCapability` вместе с `Builder`, `BuilderCaller` и `BuilderReach`.
Код связки, загруженный вместе с ViseAI, заранее регистрирует обработчик через
`libVISE_gf_RegisterCapability(id, handler)`. Включайте в ID имя мода-владельца.
Повторная регистрация того же триггера успешна. Другой триггер с тем же ID
получает `false`, первая регистрация продолжает действовать.
`libVISE_gf_UnregisterCapability(id, handler)` удаляет запись только при совпадении триггера.
Прежняя форма `RegisterCapability(id, null)` удаляет запись по ID и предназначена для
владельца регистрации. Строка профиля выбирает зарегистрированный обработчик.
В обработчике доступны `libVISE_CapabilityPlayer`,
`libVISE_CapabilityUnit` (вызывающий юнит), `libVISE_CapabilityProduct` (тип
строителя), `libVISE_CapabilityPoint` и `libVISE_CapabilityId`. Обработчик
синхронно отвечает через `libVISE_gf_CapabilityReply`. `libVISE_CAP_Accepted`
означает, что игровой приказ принят или работа уже запущена. ИИ затем ждёт
появления строителя своим обычным механизмом. `libVISE_CAP_Blocked` сообщает,
что вызов пока невозможен. При `libVISE_CAP_Declined` или отсутствии
обработчика используется `BuilderAbility`, если она задана. Пропущенный или
недействительный ответ зарегистрированного обработчика временно блокирует
запрос. Контекст действителен
на время вызова. Обработчик возвращается без `Wait` и без повторного входа.

Если библиотека фракции должна загружаться и на карте без ViseAI, регистрируйте
триггер нативным `DataTableSetTrigger(true, key, handler)`. Ключ
`libVISE_Settings/capability/<id>` совпадает с ключом функции регистрации.
Перед записью проверьте `DataTableValueExists(true, key)`. Если ключ занят,
повтор успешен только для того же триггера. Без ViseAI запись остаётся
неиспользованной. При удалении записи сравните `DataTableGetTrigger(true, key)`
со своим триггером. Обработчик читает из глобальной таблицы поля с префиксом
`libVISE_Settings/capability-call/`.

| Поле | Тип Galaxy |
| --- | --- |
| `Player` | `int` |
| `Unit` | `unit` |
| `Id`, `Product` | `string` |
| `Point` | `point`, ключ может отсутствовать |
| `Result` | `int`, ответ обработчика |

Для нестандартной команды выпуска в каталоге мод может зарегистрировать
обработчик с ID из `libVISE_gf_TrainCapabilityId(player, ability, command)`.
Привязка действует на одного игрока и одну команду фактического производителя.
Для библиотеки без прямой зависимости эквивалентный ключ реестра имеет вид
`libVISE_Settings/capability/train/<игрок>/<способность>/<номер>`.
Используется тот же контекст вызова. `Unit` содержит производителя,
`Product` содержит тип результата. Для варпа `Point` содержит выбранную
точку, а ID использует способность и номер команды фактической формы
производителя. Для выпуска без цели ключ `Point` отсутствует.

Зарегистрированный обработчик вызывается, когда производитель готов принять
заказ. При варпе вызову предшествуют проверка заряда и выбор свободной
запитанной точки. `Accepted` означает фактически выданную команду. Для варпа
обработчик использует переданную точку, чтобы ViseAI мог подтвердить появление
юнита там же. Очередь, морф производителя и варп подтверждаются штатным
наблюдением. `Declined` разрешает обычную команду игры. `Blocked` или отсутствие
ответа оставляют запрос без запасной команды. В стенде последнее обращение
за игрока 1 публикуется в 767.

Если выпуск идёт через собственную асинхронную очередь, обработчик рецепта
без точки вызывает `libVISE_gf_DeferTrainCapability(expectedSeconds)`.
Положительный номер означает, что свободный производитель зарезервирован
для текущего заказа. Получение номера принимает заказ и закрывает запасную
команду. При нуле обработчик сохраняет обычные правила ответа. Расход ресурсов
и фактический выпуск остаются у мода фракции. Он принимает заказ только когда
может запустить свою работу и списать её стоимость.

После выпуска или отмены вызывайте
`libVISE_gf_CompleteTrainCapability(maker, ticket, completed)`, передав
исходного производителя и номер. До этого ViseAI учитывает выпускаемый тип
и занимает производителя. Указанное время служит оценкой для планировщика.
Просрочка оценки сама по себе не освобождает производителя. Чужой или устаревший
номер отклоняется. При гибели производителя его номер не переносится на другой
юнит, а при наблюдаемой смене владельца заказ освобождается. В 767 результат 5
означает принятую асинхронную работу. Код с прямыми вызовами этого API
загружается вместе с ViseAI.

Библиотека фракции без обязательной зависимости использует триггер по ключу
`libVISE_Settings/train-control/Trigger`. ViseAI публикует этот ключ перед
первым вызовом обработчика свободного производителя. При отсутствии ключа
или триггера библиотека продолжает собственный путь. Для вызова очистите
`Result`, запишите параметры с префиксом `libVISE_Settings/train-control/`
и синхронно вызовите `TriggerExecute(handler, false, true)`.

| `Action` | Остальные параметры | `Result` |
| --- | --- | --- |
| 1 | `Seconds` как `int` | Номер принятого заказа или 0 |
| 2 | `Maker` как `unit`, `Ticket` как `int`, `Completed` как `bool` | 1 при завершении или отмене, 0 при отказе |

ViseAI удаляет параметры после вызова. Библиотека читает и удаляет `Result`.
Действие 1 допустимо только внутри текущего вызова рецепта без точки, действие
2 — после завершения работы или отмены. Путь через таблицу использует те же
номера и проверки производителя, что и прямой API.

Запишите в `Result` значение 0 для отказа с переходом к стандартной способности,
1 для принятого действия либо 2 для временной блокировки. Другие значения
и отсутствие ответа считаются блокировкой. Контекст и ответ удаляются сразу
после синхронного вызова.

Схема `UniversalAI.UserData.xml` не содержит фракций или юнитов. В моде создаётся
экземпляр UniversalAI: Race(GameLink), Unit[], AddRoles[], RemoveRoles[], Ability[],
Capability[] и Tactic[]. Роли — константы ROLE_ из CatalogRuntime. Удаление роли
применяется после добавления. Без экземпляра используются результаты автоанализа.

Обычный Attach выбирает профиль UniversalAI по PlayerRace, затем совместимый AI,
если профиль расы отсутствует. `SettingsBind(p,type,selector,byRace)` позволяет
выбрать другой экземпляр явно, после Configure и до/после Attach. Общий кэш разделяется
по типу/селектору/режиму; схема читается один раз на CUser type. SettingsStatus:
1loading/reload,2ready/defaults,3partial/invalid/capped. Известные роли доступны
порциями; потребитель не должен объявлять pending полным снимком.

`SettingsRoles(p,type)` накладывает профиль на нейтральные роли. `SettingsUnit`,
`SettingsInt`, `SettingsFixed`, `SettingsGameLink`, `SettingsString`, `SettingsAbility`
проверяют тип и границы поля. TownHall и DropOff — отдельные raw-селекторы. Поле Int
не преобразуется в Unit. Пустой/$Null юнит игнорируется; несуществующая ссылка делает
профиль partial. Старые AI-поля Worker/Supply/Refinery/Detector/Power/Creep/Healer/
Transport/Combat/Support/Ignored/Production/Builder/StaticDefense импортируются.

После UserDataSet* мод вызывает SettingsReload. Ключи и ссылки очищаются порциями;
epoch запрещает старые профили, привязки восстанавливаются при обслуживании игрока.
Границы:8 CUser types,32контекста,2048role-patches/metadata fields,256полей на тип,
1024значения/кандидата. Ограничение не выдаётся за полную конфигурацию. На такт один
общий SettingsSlice(16), не проход на каждого бота.

`RegisterCapability(id,trigger)` регистрирует исполняемую механику кодом мода.
`TryCapability(p,unit,id)` требует текущий slice/владельца/живого юнита и расходует
scan-budget. Обработчик читает CurrentPlayer, CapabilityUnit, CapabilityId; использует
общие TryAbility/Task API. Он синхронный, без Wait/постоянных циклов. Вложенный вызов
запрещён, приказы остаются в общем бюджете. Произвольные строки из UserData не ищутся
через TriggerFind и не исполняются. Capability/Tactic — выбор для планировщика,
а не автоматически реализованные тактики.

Типы сеются из Race.StartingUnitArray и одного снимка собственных юнитов при Attach;
затем работает одно событие создания. Начальный снимок разбирается до4юнитов всего
за такт, без сканирования карты на каждого бойца. Новые профили добавляют свои типы
в тот же структурный граф. Реальные Scene/Sense/Macro-адаптеры должны поддерживать
morph/owner смены ролей; дефолтный полный экономический контроллер ещё не подключён.

`SettingsTests.galaxy` и `SettingsTestData.xml` — только opt-in native fixture
`build.py --native-map --nod-tests --settings-tests`. Обычная сборка их не включает.
Карта Settings-V2-Direct-Void.SC2Map:193/193 native-проверки PASS,128приказов и
128двигающихся юнитов, пик16приказов за срез.18локальных тестов PASS. Отчёт:
C:/MKTEMP/tib-universal-ai-20261102/settings-20261103/native-v2-run-1/report.json.
Это изолированная проверка компонентов; основной мод не переключён, экономика,
множество ботов и победа над Brutal остаются отдельными этапами.


## Ресурсы заданий

`TaskReserve(p,unit,serial,minerals,vespene,supply)` задаёт полный резерв задания,
не накапливает его при повторах. Вызывается в текущем срезе игрока; нулевая сумма
снимает резерв даже после потери живых ресурсов. Ошибка изменения оставляет прежний
резерв. Окончание/замена/смерть/смена владельца/морф/сброс профиля освобождает его
через прежний TaskEnd до внешнего cleanup. После смены профиля освобождение проходит
в существующем ограниченном обходе задач; счётчик не обнуляется отдельно от записей.

`TryTrain` и NodTryBlueprint защищают чужие резервы. `TryTrainReserved` и
`NodTryBlueprintReserved` принимают serial своего задания. Принятый приказ снимает
из резерва только потраченную часть; отклонённый сохраняет её для повторной попытки.
`TryPaidAbility` — общий ресурсный шлюз для адаптеров: стоимость и количество
передаёт квалифицированный адаптер, двигатель проверяет фактический приказ.
Низкоуровневые TryAbility/TryProduction не определяют стоимость автоматически;
платные операции должны идти через ресурсный шлюз. Дополнительные валюты и особые
ценовые правила требуют атомарной проверки адаптера. Этот слой сам не выбирает
экономические задания и не вытесняет низкий приоритет: планировщик отменяет ненужное
задание штатным TaskFinish. Намеренный Hold может сохранять резерв до отмены.

Резерв расположен прямо в записи Task, суммарные счётчики игрока обновляются за O(1).
Нет дополнительного пула, обхода армии или таймера. Границы:1000000 на одну стоимость,
1000000000 на суммарный денежный резерв,10000 снабжения; batch до32767 для безопасной
конвертации Galaxy fixed. Это явные границы, не поддержка неограниченных значений.
Штатная проверка Train использует UnitTypeGetCost и Food; специальные ability prices,
скидки и нестандартные ресурсы нельзя заменять этими базовыми ценами.

Игровая проверка:223/223 PASS (193 прежних+30 ресурсных),128 приказов/двигающихся
юнитов, пик16;19 локальных тестов PASS. `--resource-tests` добавляется к
`--native-map --nod-tests --settings-tests`; требует явный count223 у runner.
Отчёт: C:/MKTEMP/tib-universal-ai-20261102/resources-20261103/native-v2-run-1/report.json.
Предыдущий222-PASS сохранён до дополнительного ограничения batch. Это проверка
компонентов на Void, а не завершённая экономика Nod, FPS множества ИИ или Brutal.


## Real Nod construction — 2026-11-03

NodConstruction.galaxy adds task-owned primary/support channels, priority target
counts, budgeted blueprint/placement/adoption and creation confirmation. Sparse
DataTable metadata, not8192builder records. --nod-adapter is explicit; core stays
faction-neutral. PlacementRuntime protects a corridor, then native footprint/order
checks decide validity. Sense4counts; Work1builder/channel.64radial candidates,
range1search around builder, Radius*2clearance,1200quarter-tick task deadline.
Many-builder revisit latency/timeout search resets and broader powered anchors
remain performance/placement work. Demand policy/harvesting/unit production are
not implemented. Caller handles deploy/morph reclassification and exclusive AI
startup. Main tib-data/shared Modkit/GUI/headers were not modified.

Final: construction-20261103/native-v5-run-1/report.json PASS30/30,local20PASS.
Built2NodPowerPlant+NodTiberiumRefinery+NodTiberiumSilo+NodHand;5own blueprints/
5creations,750minerals spent,gas unchanged,parallel queues,Marine crossed exit.
This is debug setup2000/1000,API disableFog:true/VeryEasy; not full economy,
many-bot FPS or normal Brutal victory. SHA/current assembly verified against V5.

Dependency auto-loads old libraries:36CAI1/CAI2 callbacks disabled AND TriggerStop
before unit spawn; quiet at start/end. Registered original TIBW mechanic used=1.
V1/V2/V3 no startup; minimal/core/adapter probes each created a real yard, adding
original-name TIBW snippet failed, namespaced test copy started. Exact compiler
error not captured. Test-only fallback copy was unused in qualified V5; remove it
when packaging final delivery and rely on the actual mod owner. V4FAIL24/28:
old AI queued Emissary,own accepted4/placements5,early any-five wait. V5 waits
actual demanded completed types. Fresh Current-LibCAI1/2 exports and36names retained.
All earlier failed receipts/maps retained. Full artifacts/source proof:
C:/MKTEMP/tib-universal-ai-20261102/construction-20261103.

Canonical MCP map-open timed out; previous public profile requalified successfully.
An artifact-change refusal was preserved, never bypassed. Own public drivers were
closed after releasing handles/artifacts. Native runs exited; diagnostic node66760
was explicitly stopped after closed stdin,own game68276 disappeared in cleanup.
Computer-use only read its own client window; no compiler text, no gameplay control.
Next: real economy and demand policy, resource/worker/unit execution, isolated full
startup; then generic races/tactics/performance and normal Brutal match/replay.


## Рабочие: текущий этап 03.11.2026

`WorkerRuntime.galaxy` подключён к обычной сборке и остаётся opt-in:
после Configure/Attach вызываются HarvestStart(player), HarvestRegister(player,
worker), HarvestAddSite(player, resource, slots); Macro вызывает HarvestWork.
Идентификаторов рас, юнитов или способностей добычи в обработчике нет. Активная
native CAbilHarvest определяется из способностей конкретного юнита порциями по8.
Скриптовые механики другого класса остаются у адаптера/capability callback.

Один вызов обрабатывает до4 рабочих, до4 ближайших доступных ресурсов на рабочего,
в общем scan/order/macro бюджете. До512 зарегистрированных рабочих и512 ресурсов
на игрока, до16 мест на ресурс. Native nearest/copy работают на этом ограниченном
реестре, а не на юнитах всей карты; стоимость native вызовов ещё не профилирована.
Груз отслеживается одним общим trigger с4 property events. Существующий native
цикл добычи/разгрузки сохраняется. Задание освобождает занятое место при завершении,
смерти, смене владельца/профиля; таймеров и Wait на каждого рабочего нет.

TaskRuntime теперь регистрирует cleanup по job ID: до128 владельцев, ID1..65535.
Задание захватывает обработчик своего job и отдельный per-player TaskHook при
назначении; другой обработчик под тем же ID отклоняется. Обработчик job вызывается
перед per-player observer, одинаковый callback выполняется один раз. После аварии
cleanup оба захваченных обработчика исключаются из повторного выполнения.
Nod-строитель больше не занимает единственный общий TaskHook.

Это ещё базовый обработчик добычи: автоматическое обнаружение рабочих/ресурсов,
полный учёт источника у уже работающего или самостоятельно переназначенного
движком рабочего, обход несовместимых ближайших ресурсов, защита рабочих и
ускоренный event-driven разбор простоя ещё требуют доработки. Порционный обход
сотен рабочих сам по себе не доказывает приемлемую задержку реакции или FPS.
Основной tib-data этим этапом не изменён; нормальная победа над Brutal не проверена.

Проверка: Worker-Construction-v4.SC2Map, **46/46 в SC2**,20локальных тестов.
Один обработчик обеспечил реальную добычу NodHarvester и SCV, а освобождение
погибшего рабочего сохранило активное строительство. Отчёт и SHA:
C:/MKTEMP/tib-universal-ai-20261102/workers-20261103/source-verification.json.
Это изолированный debug-сценарий, не победа над Brutal и не FPS-проверка.


### Автоматический учёт — обновление03.11

Теперь достаточно HarvestStart после Configure/Attach и HarvestWork из Macro.
HarvestRegister/AddSite остаются явными дополнениями. Рабочие/пункты сдачи
определяются общим каталогом и UserData; локальные ресурсы, смерть и owner-change
используют существующие события/очередь. Приём native-цикла и смена источника
учитывают занятость. Поиск продолжается за первыми4 несовместимыми кандидатами.
57/57 в SC2,20локальных тестов;878узлов,cap=false. Source/map SHA:
C:/MKTEMP/tib-universal-ai-20261102/workers-lifecycle-20261103/source-verification.json.
Это не FPS-проверка множества ботов или победа над Brutal. Основной мод не подключён.


### Универсальное производство — 04.11

ProductionStart(player) включает учёт производителей после Configure/Attach;
ProductionSetDemand(player, unitType, desiredTotal, priority) задаёт до64целей,
ProductionWork вызывается из Macro. Исполнитель получает Train-способности и
продукты через общий CatalogRuntime, проверяет фактические способности юнита и
требования движка. Расовые имена находятся в адаптере/конфигурации.

Каталог хранит цепочку продуктов каждой команды, включая количество одинаковых
юнитов; нужный узел разбирается прежним сканером с расходованием общего scan-
бюджета. Производство рассматривает все рецепты способности порциями и выбирает
допустимый максимальный приоритет. TechTree queued-or-better защищает целевое
количество; не более1 принятого production-приказа игроку за такт ограничивает
гонку ещё не отражённого native queue count. Размер партии может превысить остаток
цели, если рецепт неделим.512производителей/1024кандидата на игрока.

ResourceQuoteUnit — общий расчёт базовой player-specific цены/Food партии.
Дополнительная цена InfoArray.Resource прибавляется консервативно. IgnoreUnitCost,
особые скидки, скриптовые валюты и эффективная цена всех возможных механик ещё не
покрыты. Terrazine/Custom расходы этот стандартный путь отклоняет. Native требования
и UnitOrderIsValid обязательны. Средства других заданий защищены ResourceRuntime.
Смерть/владелец/морф очищают continuation через один ProductionForget.

Production-V4 (имя карты Worker-Construction-v4.SC2Map):85/85вSC2,20локальных тестов.
Проверены Harvester/SCV/Drone/Probe, парные отряды Nod, приоритет ракетчиков, цена и
количество всей партии, расходы, резервации и автоматическая добыча новымHarvester.
Квитанция: C:/MKTEMP/tib-universal-ai-20261102/production-20261103/source-verification-v4.json.
Подтверждена native1-based UnitAbilityGet. WorkerRuntime после этого исправлен на
probe+1; карта85относится к сохранённой предшествующей сборке, следующая проверка
автономной экономики квалифицирует текущую. Это debug-механика; основной мод пока
не подключён, many-bot FPS и нормальная победа над Brutal не проверены.


### Автономная экономика Nod — 04.11

В --nod-adapter включён NodEconomy.galaxy. NodEconomyStart(player, home, exit,
workerGoal, armyGoal) подключает Sense/Macro к общему ядру, запускает автоматическую
добычу/производство и Nod-строителя. Вызывающая сторона обеспечивает единственное
управление игроком и запуск настоящих механик мода. Поиск врага/экспансия и боевые
решения ещё требуют реализации; стартовая армия собирается у своей базы.

Финальная native-карта20/20: один Yard+Harvester,4минеральных поля,500минералов;
все последующие здания/рабочие/армия построены за собственный доход. Итог6Harvester,
8Militant+4Rocket,1PowerPlant+Refinery+Hand,11production orders,1160расчётного дохода,
0pending/ошибок/зависших задач.20локальных тестов также прошли. SHA и соответствие
текущим исходникам: C:/MKTEMP/tib-universal-ai-20261102/economy-20261104/source-verification.json.
Основной мод пока не подключён; нормальная победа над Brutal, полный набор расовых
механик/тактик и производительность множества ботов ещё не приняты.


### Разведка и память — в разработке04.11

Добавлен IntelligenceRuntime: local enemy queries64,8наблюдений/8записей памяти
за Sense в общем бюджете,128контактов на игрока,last-seen TTL и отдельное Scout-
задание. NodEconomy подключает его к Sense/Army.20локальных тестов прошли.
Native-проверка НЕ прошла: первая запись врага не появилась, затем тест обратился
к индексу-1. Тест исправлен и дополнен ранними диагностическими метками; новый
прогон ожидает свободного игрового контура. Текущая сборка с разведкой ещё не
квалифицирована. Подробности: reports/HANDOFF_UNIVERSAL_AI_AGENT.md.


### Защита рабочих — реализация ожидает native-проверки

HarvestSetSafety(player,danger,refuge,ticks) задаёт временную локальную угрозу и
укрытие. Обычный порционный обход рабочих заменяет добычу на job1003, освобождает
занятое место и приказывает отход. При снятии опасности рабочий возвращается под
обычное управление добычей; hard deadline защищает от вечного владения. Строителей,
чужие задания и специальные способности этот путь не прерывает. Nod-контроллер
связан с remembered danger, а не с скрытой позицией врага.
WorkerSafetyTestMap содержит63native-условия, но игра ещё не запускалась из-за
занятого контура.20локальных тестов не подтверждают правильность этой механики.


### Исправление условий проверки разведки

Диагностика V4/V5 показала enemy-query0 и отсутствие враждебности игроков; один
Passive=false не очищал прежние Defeat/Vision. V6 использует штатный SetAlliance
Enemy из NativeLib. Сам ИИ использует штатный UnitIsVisibleToPlayer вместо ручного
terrain/cloak условия. Существующий Sc2Api.start получил boolean disableFog
(defaulttrue); сценарий разведки явно выбираетfalse. Проверка startup payload
и20локальных тестов прошли. V6(34условия) и SafetyV2(63) собраны, но ещё не прошли
игровую приёмку. Не считать предыдущие ошибки условий теста игровымPASS.


### Разведка подтверждена в SC2

Финальная V7: **36/36**,20локальных тестов и проверка fog-параметра startup прошли.
Подтверждены туман/видимость, last-seen память и TTL, атрибуты/угрозы, маршрут
разведчика, обнаружение здания, освобождение заданий при смерти/смене владельца
и5базовых правил состава Nod. Настоящие NativeLib SetAlliance Enemy/Visible filter
заменили неполное условие сценария и ручную проверку terrain/cloak. Противники в
этом проверочном сценарии на паузе: бой и победа над Brutal этим не доказываются.
SHA текущих исходников/сборки/карты: C:/MKTEMP/tib-universal-ai-20261102/intelligence-20261104/v7-source-verification.json.
Защита рабочих включена в source, но её63native-проверки ещё ожидают запуска.


### Защита рабочих подтверждена в SC2

SafetyV2 прошла **63/63**: отход, освобождение назначения ресурса, прибытие в
укрытие и возврат к реальному доходу после снятия опасности; предыдущие проверки
автоучёта/владельца/потери ресурса/строителя также прошли. Текущие исходники и
карта совпадают: C:/MKTEMP/tib-universal-ai-20261102/worker-safety-20261104/source-verification.json.
Подготовлен отдельный end-to-end сценарий обороны, но он ещё не прошёл игру.


### Резерв ресурсов и восстановление — 04.11

Resource-Floor-v2:232/232native,128/128юнитов двинулись, peak16приказов за проход. Резерв отделён от allocations задач и сбрасывается при Detach. NodV14:46/50, потеря базы и отсутствие восстановления; результат сохранён. V15 откладывает восстановление под угрозой и копит также на подкрепления; игровой результат пока не получен. Точный статус и изменение критерия восстановления записаны в handoff/CURRENT_STATE. Основной мод не подключён; победа над Brutal и производительность множества ботов не доказаны.


### V15 completed —50/50 native PASS

C:/MKTEMP/tib-universal-ai-20261102/defense-20261104/native-v15-run-1/report.json: all50conditions passed. All5attackers eliminated; HQ/workers survive. Refinery was lost (refineryAtWaveEnd0), a distinct completed replacement confirmed, native mineralsCollected +60 after loss without funding. Pre-raid savings680;13production orders,9paid blueprints/9placements,3hub morphs/9net-zero satellite placements.0service faults,11task failures/deadline renewals; pending0 metric is an opening snapshot, not final task count. Detach clears floor0.17local tests pass; map/current source parity proof: defense-20261104/v15-source-verification.json. This is a controlled debug wave/recovery scenario, not an ordinary match or Brutal victory. Next work: faction-neutral autonomous construction/economy/bootstrap and standalone library delivery, then remaining tactical/racial/performance/ordinary-match acceptance.


## Universal construction executor — 2026-11-04

Added faction-neutral ConstructionRuntime (job1004) to generic generate(). CatalogRecipeComplete now also supports CAbilBuild using the same structural recipe cache. Caller supplies actual builder/catalog recipe/anchor; no faction IDs. One active job/player,72candidate positions,1native placement probe/work, shared scan/macro/order budgets and task reservations, signed native resource offsets, optional corridor exclusion. Task cleanup covers detach/death/owner/morph/deadline; creation confirmation retained until builder released/completed. This is an executor, not autonomous construction/economy policy; no claim of all race mechanics.

ConstructionTestMap contains42intended checks: SCV->SupplyDepot,Probe->Pylon,Drone->Hatchery, actual500cost, corridor and cleanup, foreign/busy builder rejection. V1 did not execute script (0units/0initial counters): fixture erroneously called nonexistent ConfigureBaseline. Public language diagnostics located this; V2 uses existing ConfigureTerranExample. Failed report preserved in universal-construction-20261104/native-v1-run-1/report.json. V2 saved SHA46c7087fc9b6f6820a2408559dbf9fc1e6787d48c98661059b33628099d227a5 and parity proof v2-source-verification.json.17local tests/node syntax pass. Public v2 language diagnostics remain incomplete with two pre-existing null/string errors in unchanged shared code; native compilation not proven. V2 game not started during announced external Generals Data recovery/install window. Native three-race execution is REQUIRED next.

Previous resource232 and NodV15 native50 reports remain exact historical proofs for their source hashes. Adding ConstructionRuntime changes generated core; do not call those maps proof of this new executor. Main mod integration/library packaging, autonomous neutral economy/building, advanced tactics/map reasoning/performance and ordinary Brutal victory/replay are unfinished.


### Universal construction V2 native result and V3 correction

V2 actually executed:39/42PASS,3FAIL, firstFailure10 (first created-building confirmation). Allthree SupplyDepot/Pylon/Hatchery completed; stock spending500 assertion passed. Failed report kept: universal-construction-20261104/native-v2-run-1/report.json. Cause found: new callback read EventUnit (creator) as created unit. Existing catalog/Nod owner uses EventUnitCreatedUnit. V3 corrects this and verifies creator identity; failure masks added without changing42assertions. Saved V3 SHAae0a0bf3e6c00c56cb3ef0f5d6bb0a54427c602062b6c7a4224400eaa47d2254; exact current source proof v3-source-verification.json.17local tests/node syntax pass. V3 initially waiting on foreign68424/5734 and284/5687; no own game acceptance yet. Do not call generic construction qualified until42/42 native.


## Automatic neutral worker construction — checkpoint04.11

Executor V3 native42/42 PASS after correct EventUnitCreatedUnit/creator identity. Proof/report: universal-construction-20261104/v3-source-verification.json and native-v3-run-1/report.json.

Added ConstructionAutoWork to the same runtime: uses existing ProductionDemands and HarvestWorkers (no second worker registry or ability-list parser), walks actual unit/ability recipe graph at most8edges per step inside shared budgets. One active job/player; worker/safety/other job ownership respected; failed-demand retry keyed by profile/product. Non-harvesting custom builders still use explicit ConstructionRequest/capability hooks. This is automatic executor selection; autonomous desired-building/tech policy is NOT implemented.

V4 extended original42 by19conditions, native55/61 PASS; failed55,56,57,58,59,61. Automatic Depot/Pylon succeeded, second Hatchery did not; Drone remains, expected spending not reached. No service-fault/budget assertion failure. Failure61 also assumed synchronous Detach cleanup although owner uses global task sweep; V5 waits1game-second before checking the same zero-task condition. Full V4 failure report retained, not reclassified as success.

V5 adds diagnostics (actor,command,bank,quote,probes,reservations,task/search state), unchanged AI runtime.61conditions retained. Saved SHAab3b82e59962e4d3308f69fb769e8de90e5a3b593d59debd59203aead5388d97; exact current proof v5-source-verification.json.17local tests/node syntax pass. V5 preflight exit3: foreign EditorTest59164 plus31224/5737 alive; no own V5 game started. Next run preparedV5, diagnose actual Hatchery obstruction and fix, then prove61. Cost/affordability preflight before worker claim was identified for follow-up but NOT implemented. Main mod/library delivery, full auto economic policy/racial mechanics, tactics/navigation/performance and ordinary Brutal victory/replay remain unfinished.


## Build affordability preflight — checkpoint04.11

ConstructionQuoteRecipe now owns the point-build unit+signed-row resource quote used by both selection and execution. AutoWork checks affordability before TaskAssign (keeps ordinary worker/safety ownership available while saving). Work checks it before native placement and does not consume candidate positions or placement probes for insufficient cash. No new resource/reservation owner. Five zero-bank regression checks appended after the existing61: worker/task free, no new probes/orders/reservations for30game-seconds, no additional funds.66intended tests; not native-qualified.17local generation/profile tests and node syntax pass.

V6 saved SHAe79beecc571e77bd6c441a2d0cf5e81ee944b33451a10d421288f9ee518dc5e4; exact proof universal-construction-20261104/v6-source-verification.json. Existing V5 diagnostics still REQUIRED FIRST to explain failed automatic Hatchery; this change does not claim to fix it. Current runner defaults66 and accepts a third absolute manifest only after map path/SHA/exact-count validation. Run oldV5 WITH v5-manifest.json to retain61expected; run V6 WITH v6-manifest.json. Wrong-map manifest rejection proven before native launch in manifest-negative-check.json.

V5 launch preflight6852 exited3: EditorTest59164 still running; no own game started. Bounded public primary Data search found only Hatchery validator subjects; this did not resolve builtin Unit/Hatchery or prove its requirements. All public handles/artifacts released; own MCP50288 closed. Current native status remains executorV3=42/42, autoV4=55/61 (failed55,56,57,58,59,61), full acceptance/Brutal/performance unfinished.


## Generic construction V8 —69/69 native PASS

V5diagnostics isolated the blocker: bank300, raw Hatchery unitvalue350, actual Drone selected,553placement probes, no order accepted. Public Core natives/NativeLib and Liberty AbilData were read through ModContext; ZergBuild declares PeonKillFinish. Generic ConstructionQuoteRecipe now receives actual builder and credits its base mineral/gas value for consumed-builder construction before explicit signed row charges. No race/unit IDs, future refunds or supply credit.

V8 native69/69 proves manual+automatic builds for SCV/Probe/Drone; all6Depot/Pylon/Hatchery completed, construction paid1000total, bank0;3quote-versus-actual-engine-cash-delta assertions passed. At zero bank,30game seconds produce no owned construction task, native placement probes or paid orders. Corridors, foreign/busy actor rejection and bounded post-Detach cleanup pass.28placement probes total;0live jobs. TaskFailures2/lastReasonDead4 reflect consumed-worker lifecycle counters; do not claim all lifecycle counters0 or infer many-bot FPS. Native APIquit recorded/PID71832 absent; own MCP64888 closed.17local generation tests/node syntax passed.

Map SHAa41bc4d61d171242e16aa193741f4f4496321f38cf8612154f6b8ba404cdc1db. Source/map proof v8-source-verification.json, primary evidence v8-pricing-evidence.json, report native-v8-run-1/report.json under universal-construction-20261104. V6/V7 remain unrun intermediate maps, superseded by V8; V7 has66conditions, V8has69. Next work is autonomous neutral economic/tech/demand policy and library/bootstrap delivery, with full remaining user scope preserved. Not ordinary-match/Brutal/performance acceptance.


## Recipe-driven economy V10 —89/89 native PASS

EconomyRuntime consumes complete recipes already visited by ProductionWork and ConstructionAutoWork, applies current UserData roles, and writes the same bounded ProductionDemands. No new ability parser/map scan/worker registry. Own source marker distinguishes default-policy demands from explicit calls; public ProductionSetDemand always takes manual ownership. Policy respects pending supply/native supply limit; worker cap uses known local sites and configured maximum. First recognized owned-recipe supply/worker product is retained; multi-provider scoring, exact gas saturation and higher economy/tech planning remain incomplete.

Harvest owner now keeps registered type counts and captured unit type. V9failed82/85: deleting/consuming a Drone could remove it from native group before cleanup, so membership-based decrement left a ghost type count. V10 uses the one-shot saved registration and removes it idempotently; no second registry. Native89/89 now passes, including stronger over-recruitment assertion with >=100actual bank after gathering. Actual Pylon selected;2Drone trained;SCV1/Probe1/Drone2,4workers, workerIncome160, bank160, exactly2worker orders. Original69conditions retained.4harvest jobs existed beforeDetach and cleared by bounded sweep.2low-level taskDead events are expected consumed-builders; not service-fault0 claims about all lifecycle events.

This is a controlled warmed mixed-worker setup, not distinct cold-start race games: old scenario funding1000 plus separate supply200 and worker100 setup; later workerIncome160 is native harvesting. No new funds during the worker-income phase. V9report87/89 kept. V10 SHA d732262447649ed712bc35a5454d760abf7bad3dedd5de27da8021d80d394240; source proof v10-source-verification.json and native-v10-run-1/report.json.17local tests/node syntax passed. Own game72256/APIquit complete and process absent; own MCP2532 closed. Next: production/tech/expansion and cold-start library/bootstrap, then remaining original scope including many-bot performance and ordinary Brutal victory/replay.


04.11.2026 — Current-source Terran fair-v2 passed23/23 and current-v21 regression passed139/139. Two owned640x360 API clients on5697/5698 overlapped47980ms; independent process/port check confirmed both exited and ports closed. Proof: F:/MKTEMP/tib-universal-ai-continuation-20261104/parallel-terran-regression-v1/qualification.json. This qualifies only that two-client fixture profile, not many-bot FPS or an Elite victory. Stock VoidMulti melee dependencies resolved completely with no missing layers; resource authoring and native match/replay remain pending.


05.11.2026 — Producer discovery reuses existing unit ability-table completion/hasTrain and scans only Train output rules0/1 before considering candidates, without waiting for unrelated weapons/effects; no extra budget. profiles18/18. On stock VoidMulti, baseline23/23 and optimized23/23, own PIDs63796/432 exited and5697/5698 closed. Opening worker13 loop384 and Marine8 loop6144 in both; optimized Barracks1920/Marine3328 vs baseline1792/3220. No speedup proven; seed not pinned, sampling128loops, do not infer causal regression. Proof: F:/MKTEMP/tib-universal-ai-continuation-20261104/parallel-stock-producer-cache-v1/opening-comparison.json. First tib-dependent attempt had no visible fixture setup and failed; script bytes verified exact/no BOM, cause not established. Current139 regression predates this optimization, not a new139 proof. Newkirk District inspected via public MCP:112mineral patches/28geysers/2starts, old Liberty dependency; historical Blizzard ladder map, original installation unchanged. Not yet an accepted ladder/Elite match. Production still stops at army target8 without enemy information and uses one producer: next functional gap before mid/late acceptance.


05.11.2026 — Fixed neutral army production stopping at opening8 when no enemy was visible. ArmyPolicyTarget remains the opening floor; rolling replenishment asks for one more than registered army, capped512, while existing supply/payment/worker/supply priorities/order budgets stay authoritative. New stock ArmyGrowthTestMap has10 checks. Exact pre-growth negative stops8 Marines and fails only two growth conditions (8/10 at loop14464); current source reaches16 Marines/16registered and16workers (10/10 at loop9728), peakOrders5, faults0, no post-start50-mineral funding, enemy/threat0. Own PID50512/2984 exited,5697/5698 closed. Proof: F:/MKTEMP/tib-universal-ai-continuation-20261104/parallel-army-growth-v2/regression-proof.json. The old23-check cold fixture's exact8 ceiling assertions now intentionally accept >=8; dedicated growth check16 is stronger. This does not prove new23/139 regression, multiple producers/expansions/upgrades, ladder victory or many-bot FPS. V1 growth fixture used reserved bank as a variable and did not start; fixed v2, both v1 no-setup results retained and excluded. Parent qualification wrapper expects two positive passes and reports not-qualified because negative intentionally fails: use the separate expected-negative regression proof, not that wrapper as a positive gate.


05.11.2026 — ArmyPolicy preserves genuine producer provenance when an owned Train recipe lowers the unit score; late build discovery can fill a missing producer binding. It keeps bounded1..8 producer goals from surplus after existing resource allocations/saving floors and a unit buffer, preserving admitted goals across builder travel and losses. Rolling unit demand feeds the completed known channels. No race IDs, new task owner or budget increase. Stock native ProductionCapacityTestMap13/13: two occupied Train queues, two completed Barracks, one killed with no in-flight factory, count restored2, army9→12,16workers, faults0, peakOrders6. Pre-capacity source with identical fixture6/13: one Barracks, producerGoal0, no parallel use/recovery. Own PID65012/62912 exited and5697/5698 closed. Proof: F:/MKTEMP/tib-universal-ai-continuation-20261104/parallel-production-capacity-v3/regression-proof.json. Reporter appended final native metrics45..49 without moving existing fields. Earlier23 idle fixture now checks lawful spending/active reservations and stronger zero-reserve cleanup after detach, since growth intentionally continues; current23/139 not rerun. This13 proof is Terran stock only, not Protoss/Zerg special mechanics, expansion/upgrades, ladder victory or many-bot FPS. Cap8 is a conservative current bound, not an inferred universal optimum. Unit catalog prices guide capacity only; real ability/batch prices remain executor-owned.


05.11.2026 — Current exact neutral runtime now also passed Protoss capacity/recovery13/13 and Zerg cold23/23 on stock VoidMulti. Protoss: two completed Gateway before/after actual loss, two busy Train queues, Zealots2→4,16Probe, faults0, peak4. Raw final Gateway count3 includes an unfinished foundation (308.78HP), not three completed factories. Zerg:16Drone registered16,10Zergling of which8registered at snapshot,3Overlord/Hatchery/SpawningPool, faults0, peak7;8pending units remain, so immediate registration of all births is not proved. Own PID31048/73516 exited and5697/5698 closed. Proof: F:/MKTEMP/tib-universal-ai-continuation-20261104/parallel-protoss-capacity-zerg-v1/race-proof.json. Current generated runtime verified byte-exact within all three native map scripts and map/script SHA values checked after runs: capacity-current-source-verification.json. No race IDs were added to the core. This does not prove WarpGate, Zerg high-tech morphs/capacity, expansion/upgrades, ladder victory or many-bot FPS.


### 2026-11-05: registration lifecycle and first ordinary ladder pilot
Native controlled registration fixture: Terran13/13 and Zerg13/13, faults0, peak orders4. The original negative passed9/13, cache-only passed12/13; directed analysis through the existing CatalogFocusAdvance fixes unknown-type recovery with the same30-game-second deadline. Known roles are classified from cache without waiting for macro scheduling. Proof: F:/MKTEMP/tib-universal-ai-continuation-20261104/parallel-registration-v2/regression-proof.json. This fixture deliberately creates diagnostic units and is not ordinary-match acceptance. Independent OS preflight confirmed both own PIDs68748/62524 exited and5697/5698 free.
Preserved Newkirk District historical ladder pilot is packed through public Modkit operations. All43 non-listfile members passed packed SHA readback; original terrain/objects/dependencies preserved, MapScript alone replaced. Ordinary TvT pilot started with fog, seed1, two computer slots Elite/native7, stock player1 and custom player2; runner issues no debug, resource, unit or gameplay commands. Result/replay pending; no Elite victory claimed. Newkirk uses original Liberty dependencies, so modern VoidMulti ladder/mirror acceptance remains required.
User acceptance: adaptive early rush/economy/defense/timing, midgame counters and recovery, sustained late game with high technology, sensible upgrades/workers, many expansions; mirror TvT/PvP/ZvZ on ladder maps versus Elite without cheat bonuses. Early victory alone does not qualify late game.


### 2026-11-05: ordinary pilot is NOT qualified
The first preserved Newkirk repack failed native loading with damaged Preload.xml; v1 and error log retained. A new public repack omitting stale archive attributes loaded; all42 ordinary members passed packed SHA readback. This supports the archive-metadata diagnosis but is not source-owner adoption of a general pack fix.
Two ordinary attempts ended at loop4608 and29184 due Windows report replacement EPERM. Replays retained (11233 and55063bytes); neither has an engine result. Observation shows player2 as Random with Drone/Zergling and advanced Zerg army despite requested Terran/Terran. Mirror and exclusive custom-controller activation are unqualified; this army is not evidence for our economy/high-tech policy.
New monitoring fallback retains an immutable checkpoint if bounded rename retries fail, continues work, and writes unique report-final.json. Both actual runner modules passed injected persistent-lock regression; this is not native gameplay acceptance. Read-only replay-review.mjs uses the existing Sc2Api owner and native replayInfo/startReplay, fog on, player2; no gameplay commands. Native execution waits for foreign client PID69440 (public GameTest,1280x720), untouched. Current source state and all paths: F:/MKTEMP/tib-universal-ai-continuation-20261104/CURRENT_STATE.json.


### 2026-11-05: native replay rejects the old ladder setup
Read-only replay review reached29184 and closed cleanly (ownPID65280 independently absent). Native replayInfo confirms actual map is the requested v2 packed path, player1Terran/VeryHard and player2Random→Zerg/Medium, named Bot. Therefore neither requested mirror nor player2 difficulty/script activation may be inferred from GameInfo/request or packed-source hash. This is NOT a universal-AI match; truncated replay Tie is not an engine result. Full proof: F:/MKTEMP/tib-universal-ai-continuation-20261104/ladder-newkirk-v2-match-2/review/proof.json.
V3 derives explicit two-Terran scenario metadata through the public map owner and combines it with31 byte-preserved original world files (Objects/terrain/resources/regions/etc), then packs and reads back42 members. Dependencies now explicitly VoidMulti; this is historical ladder geometry under these rules, not original Liberty balance/current ladder pool. Native start bindings and controller execution remain pending. Bootstrap manifest limits the separate diagnosis to2048loops; no short-run victory claim.


### 2026-11-05: first valid ordinary Elite mirror and quantity-selection fix
Ordinary pilot-v6 completed on preserved Newkirk world under VoidMulti: native engine Victory1/Defeat2 at loop13824. Full replay review confirms actual Terran/Terran and both VeryHard; player2 commands came from the map script (APM0), stock player1 developed workers, multiple bases, upgrades and a mixed army. Replay18039bytes SHA2912bcf26b2b005529a4671b141af2384f89563a20c344f1af4ec4599e7c8e42. Own player: first Marine observed3200, max16workers/1base/4Barracks/23simultaneous Marines,41distinct Marines, gas0/upgrades0, peak bank4905. Sampling128loops; loss-analysis.json retains supply-full intervals. This is a valid loss, not an accepted victory or modern-pool/other-mirror/late-game/many-bot qualification.
Bootstrap correction: PlayerIsUnderAIControl is not a proof that a Computer's stock melee brain is active/stopped. Native probe-v4 gave flags216 (old ready guard false, forced DefaultStart true) and AIPlayerDifficulty7/7. Probe-v5, using existing AIMeleeStart(1) only and removing the wrong opponent-underAI guard, gave flags248: ready/defaultStart/enabled true. Never call global MeleeInitAI for a player handed to this library. Ordinary LadderMatchMap now uses the existing stock routine for the opponent only; InitLib alone still does not hand over control. Fixed Computer slots may retain scenario lobby settings despite API requests; open-user slots assigned as API Computers produced the verified mirror. Earlier v2/v3 replay Medium labels describe lobby metadata; they do not prove runtime tier after PlayerSetDifficulty. Those attempts remain rejected for setup/controller reasons.
Production owner now has a selection revision separate from quantity revision. New products/priority changes invalidate bounded scans; changing desired counts alone preserves progress and is revalidated before issue. Construction uses the same selection revision. Economy raises supply priority only for a new uncovered shortage. No extra timer/parser/registry or higher16orders/64scans/2macro budget. QuantityChurn native negative8/12 (3474quantity updates,15workers,army0) versus fixed12/12 (898updates,16workers,army3 by4224); both faults0/peak4. Public MapScript readback verifies current neutral runtimeSHAe3bea2bda6afc91ddd79053eb17b5e44aa92011ded75e31332cf67e6e81bfb40.
Current source also passed Zerg23/23 and stock generic139/139. Original139 assumes Tib/older building prices and failed136/139 on stock with exactly42/62/68 BOTH before and after the fix. Incorrect1050budget variant failed134/139 and remains retained. Native ConstructionQuoteRecipe correctly credits consumed Drone50 against Hatchery unit value325: actual recipe275. Correct separate stock fixture uses initial950, first-set475, finalzero, retaining all139assertions and no refill during six builds. Native diagnostics confirm recipe sum475/bank475/Hatchery275. Full qualification: F:/MKTEMP/tib-universal-ai-continuation-20261104/selection-version-qualification.json. All own regression clients exited independently before ordinary pilot-v7.
Pilot-v7 is a fresh current-runtime build, same world31files and seed1, without diagnostic spawns or funding. Result pending. Main packed tib-data and standalone AI.SC2Mod delivery remain untouched/uncompleted; no Elite victory or many-bot frame-time claim.


### Native gas construction checkpoint, 05.11.2026

`ConstructionRequestOnUnit(p, builder, abilityNode, command, target)` reuses the original single construction job, quote, reservation, payment and lifecycle. A disappearing target ends an unissued job even with zero cash; it never falls back to point placement. `ConstructionRequestOnBuiltOn(p, builder, abilityNode, command, anchor)` walks the existing catalog BuiltOn edges and searches locally within24, capped8 candidates/query, one native candidate check per work slice. No new parser, timer or order budget.

Unit-target39/39 plus stock construction139/139 passed at runtime063e5848..., with public MapScript readback and independent process exit. BuiltOn auto-placement39/39 passed at591452a0.... These do not qualify subsequent policy edits. Current economic integration remains WIP: first gas after opening army, three gas slots, worker saturation; provider fallback improved native test from9/16/noGas to15/16/400Gas/18SCV. Candidate filtering uses genuine quote and existing construction retry owner; no race IDs. Resource-building auto-worker classification is now under A/B test. Full autonomous gas qualification, all-race progression, upgrades/expansions/Elite wins and many-bot frame performance remain open.


## 05.11.2026 — topology/economy source v1 (native acceptance pending)

`build.py --runtime-only --topology <map-navigation.json> --output <library.galaxy>`
accepts the existing SC2 map navigation owner's `serializeNavigation` result.
`topology.py` serializes facts only: no map/archive parser, clustering or route search.
The source map, resolved catalog and generated library must be packaged together; the
JSON digest is provenance, not automatic validation of the running map identity.
Without `--topology`, the original automatic discovery remains available.

Prepared-map mode groups observed initial resources by imported economic site, uses
the analyzed town-hall centre, and distinguishes mineral reserves from geyser reserves.
Native path cost ranks expansion candidates; native placement/order validation remains
required. HQ placement stays within one unit of the analyzed centre.
Nodes, original edge polylines, conditions, blockers and capability names are retained
in one shared DataTable; `TopologyEdgePoint` reads a stored edge waypoint. A full route
consumer for armies, capability-aware transitions and dynamic blocker updates is still
required. Imported blocked expansion sites remain unavailable in this version.

Harvest owns the aggregate worker-slot capacity. Updates and removals use the same
site registration; four incremental capacity checks reconcile depleted/lost sites.
New and stalled workers enter a wake queue; two of four visits prioritize it, preserving
two background visits and the existing per-slice limits. This does not yet prove low
latency at many-player scale. Gas no longer waits for a combat unit and its preliminary
saturation policy scales with workers/bases. Technology-based gas forecasting and
per-base refinery placement remain unfinished. Expansion can proceed during army
rebuilding at 85% saturation; existing worker spending protection still applies.

Only Python source syntax and a plain runtime library build were checked.
`test_topology.py` was added but not executed; no SC2, Editor or replay test was started.
No real ladder topology package was generated/installed yet; the packed playable mod
and previous game results do not contain these changes.
