# Передача: общий мод RTSShared и tib-data (20–21.11.2026)

Работа по выносу общих RTS-механик из Tiberium (`crossover-tiberium/mods/tib-data.SC2Mod`) в общий мод
`crossover-library/RTSShared.SC2Mod`, переименованию общих имён в префикс `RTS`, а также по ИИ на картах tib.
Предыдущие этапы (18–19.11: энергия, стройка, ремонт, продажа, анонсер, ветераны и др.) описаны в
`crossover-tiberium/reports/RTS_SHARED_2026-11-18.md` и README обоих репозиториев.

Корень игры: `F:/GAMES/Blizzard/StarCraft II/Mods`. Репозитории `crossover-tiberium` и `crossover-library` — отдельные git, работа в `main`.

## Правила, которые действуют

- Чужие процессы SC2 не закрывать. Свой SC2 запускать на отдельном порту (5681) в скрытом окне; закрывать только свой
  процесс, найденный по порту в командной строке. Параллельно работают другие агенты (порты 9620, 9621, 5711 и др.).
- Временные файлы — только в `C:/MKTEMP/...`. `git stash` не использовать, всегда `git -c safe.directory=*`.
- Коммитить только свои пути. Если в файле есть чужие правки, коммит делать «только индексом»: в индекс кладётся
  `transform(HEAD)` (`git hash-object -w --path` + `git update-index --cacheinfo`), рабочая копия не трогается.
- Никогда не коммитить:
  - `<InitOff />` у триггера `217E90DC` (библиотека CCUT) в `tib-data.SC2Mod/Triggers` и строку в `LibCCUT.galaxy`;
  - неотслеживаемые `(attributes)`, `(listfile)`, `.x3-edit-*.tmp`;
  - разделы README `crossover-library` после «## Универсальный ИИ» (другой агент);
  - `crossover-library/tools/ai` и `crossover-library/mods/` (ViseAI и др. — работа другого агента, неотслеживаемые);
  - чужие правки юнитов в tib (Century, Akula, Bunker, GigaFortress, VX, Ships, SteelRonin…).
- Исторические отчёты `*/reports/*` не переписывать. Отчёты пользователю — на русском.
- Сообщения коммитов заканчиваются строкой `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Что сделано (коммиты)

| Этап | crossover-library | crossover-tiberium | Суть |
|---|---|---|---|
| Базовый слой шаблонов | c62c035 | 5b966a25a | `CNCGround/Air/Missile/Object`, актёр `CNCBuilding`, `ABCaster` → общие `RTS*`; расовые шаблоны оставляют свои строки |
| Префикс RTS | 4399c3d | 3e775fa6e | все имена RTSShared с префиксами `CNC`/`Rts` → `RTS` |
| Имя папки | fa92a9e | 34cfab958 | `RtsShared.SC2Mod` → `RTSShared.SC2Mod`; флаги высоты слотов аэродрома (`RTSSlotHeight*`) перенесены |
| Раунды 3–4 | 3a50e1e | 754bd164a | `CNC`/`Rts` внутри имён → `RTS`; универсальные помощники (`HasRTSPowerGeneration*`, `RTSPowerShutdown*`, `CBU_RTSUnstableCloak`, `RTSAirport@CreateSlot`…) в RTSShared; старый ИИ CAI выключен (`InitOff`) |
| Раунд 5 | a110edf | 116deecdc | шаблоны требований (`UC`, `UQ`, `RC`, `RQ`, `RN`, `NB`, `ReqNot`…), мелкие помощники (`Support/Common.xml`), подсветка энергии `RTSUnpoweredAnim`/`RTSPowerShutdownAnim`, проверки диверсии и электростанций. Расовые части — патчами того же id в tib |
| Раунд 6 | 6380575 | — | восстановлены потерянные `RTSAirportDeathResponse` (продажа аэродрома → самолёты взлетают), `RTSAirplaneAutoTakeOff@RB`, `RTSRepairControllerABTarget`; модель `CNCNodRadius.m3` и её текстуры в `Base.SC2Assets` |
| Раунд 7 | f287435 | — | включён визуал зоны развёртывания `RTSDeployZoneVisual` в `RTSPowerMedium` |
| Раунд 8 | 0f57abe | 9a5534210 | аэродром, уничтоженный врагом, отпускает самолёты; помощники ScionPower → RTS; старый ИИ Nod снова по умолчанию |

Приём для рас: RTSShared не знает рас. Если у записи есть расовые строки, в RTSShared кладётся общая часть, а tib-data
объявляет тот же id ещё раз только с расовыми элементами (массивы при повторном объявлении в позднем моде дописываются).

### Раунд 8 подробно (21.11)

1. **Аэродром, уничтоженный врагом** (`RTSShared.SC2Mod/.../Support/Air.xml`): у баффа `RTSAirport` раскомментирован
   `<DamageResponse Fatal="1" Handled="RTSAirportDeathResponse">`. Проверено в игре (тест C, SovietAirfield + SovietMig,
   добивают два морпеха): с исправлением самолёт снимается со стоянки и взлетает (z 8,1 → 9,6), без исправления остаётся
   `RTSAirplaneDocked`. Тесты A (ручной взлёт) и B (продажа) тоже PASS.
2. **Помощники ScionPower** → `RTSShared/.../Support/ScionPower.xml`: пустые шаблоны `RTSMU`, `RTSETU`, `RTSConstant`,
   `RTSVitals`, `RTSArithmetic`, `RTSTracker`, `RTSSet`, `RTSSwitch`, `RTSCU`, `RTSEA`, `RTSCP`, `RTSATU`, `RTSRCU`, `RTSRN`;
   `DefaultDataAdd`; семейство `MaximumPowerRTS`, `MaximumPowerRTSArith`, `MirrorGenetronPowerSupplyRTSData/AB/RBSet/RB`
   с уровнями 25 и 100, `TrackGenetronPowerSupplyRTS25/100AB`; `RTSEnergyDrainPowerEnumPowerRate30/45`;
   `HasRTSPowerSupply25/100`. Расовые проверки электростанций в `HasRTSPowerSupply100` добавляет tib-data тем же id.
3. **Старый ИИ Nod по умолчанию** (tib-data, библиотека CAI1): возвращены выключенные в раунде 3 триггеры CAI1/CAI2, кроме
   `StartAI` (6D61ECB9, остаётся `InitOff`). Его работу делает новый пользовательский скрипт `Nod Default AI`
   (`CustomScript` id `CA61D0A1`, `InitFunc libCAI1_NodDefaultAI_Init`, строка в `TriggerStrings.txt`):
   - при инициализации библиотеки и в начале карты компьютер Nod без режима универсального ИИ получает
     `DataTable "UniversalAI/Mode/<игрок>" = 2` (ViseAI такой компьютер не трогает);
   - через 2 с для каждого компьютера Nod в режиме 2 запускается `NodAI1`;
   - карта, которая сама ставит компьютеру Nod режим 3, отдаёт его ViseAI;
   - melee-ИИ (`MeleeInitAI`) скрипт сам не запускает — как и старый `StartAI`.
   Проверено в игре: компьютер Nod с базой за 150 с построил электростанции, Руку Nod, кран, завод, святилище,
   обучил пехоту и мотоцикл.

### Проверки раунда 8

- Разрешённые данные RTSShared + tib-data (Modkit resolver, `snapshot-std.mjs`): 24 879 сущностей, 0 отличий через переименование.
- Дамп игровых данных из игры: 1918 юнитов, 9485 способностей, 0 отличий.
- Регрессионные наборы на уровне базы:
  - авиация/энергия 8/9 — `rearm` падает и в базе. Прогон `new9-air` показал ещё FAIL `power-shortage-without-plant`, но это
    артефакт: набор из `C:/MKTEMP/shared-rts-core/air-power-suite.mjs` ищет старое имя `CNCPowerShortage`, а у здания
    `RTSPowerShortage`. Для следующих прогонов брать переименованную копию `rtsname/game/air-power-suite.mjs` или `PREFIX=RTS`;
  - анонсер 8/9 — `training-canceled` падает и в базе;
  - shared3 7/8 — `auto-refinery-gas` падает и в базе;
  - отряды 7/7.
- Подсветка зданий в игре: без электростанций здания Nod синеватые и тусклее, при `RTSPowerShutdown` и диверсии
  `AlliedSpySabotaged` — тёмные, с питанием — обычные. Кадры: `C:/MKTEMP/shared-rts-core/rtsname/game/tint/*.png`.

## Открытые задачи

1. **ViseAI ломает скрипты карт tib (блокер).** Если добавить в tib-data зависимость
   `file:Mods/crossover-library/mods/ViseAI.SC2Mod` (DocumentInfo + двоичный DocumentHeader; скрипт `rtsname/vise-dep.mjs --apply`),
   скрипт тестовой карты Sandbox не работает: чат-команды не срабатывают, слоты аэродромов (LibCAIR) не создаются, самолёты не садятся.
   Без зависимости всё работает (подтверждено несколькими прогонами `game/script-alive.mjs`). Не помогли: режим 2 для игрока 2,
   удаление собственного `BaseAI.galaxy` карты. Совпадений глобальных имён Galaxy между библиотеками tib и ViseAI нет.
   Newkirk + tib-data + ViseAI у агента ИИ работает; Sandbox включает 16 библиотек tib (`LibCCCB`…`LibCAIR`).
   Поэтому зависимость **не закоммичена**, tib-data от ViseAI не зависит.
   **Причина найдена** (сессия «Find why ViseAI breaks tib map scripts», `local_2c08e888-17ad-4f21-b69d-d510921a24d8`, заметка
   `vise-tib-sandbox-cause-20261121.md` в общей папке заметок): развёрнутый `crossover-library/mods/ViseAI.SC2Mod` устарел
   (собран 20.11 в 10:20). Его `switch.galaxy` объявляет точки входа ИИ для id рас `_None_`, `_Default_`, `_Random_`
   (`AIMelee_None_` и т. п.); `_None_` или `_Random_` по отдельности ломают скрипт Sandbox (`_Default_` отдельно не проверен).
   Текущий `tools/ai/mods/make-ai-switch.mjs` (с 20.11 12:21) такие id уже отфильтровывает. Сборка текущим генератором
   (`F:/MKTEMP/vise-tib/gen-default/ViseAI.SC2Mod`) проходит пробу Sell и как зависимость карты. Текст ошибки движка не получен —
   вывод сделан бисекцией. Развёрнутый мод не заменён (это работа агента ViseAI); пересборка
   `node tools/ai/mods/make-ai-switch.mjs --vise` заодно выкатит его незавершённые правки движка (Army, Economy, EnginePortSC2,
   RaceConfig, UnitModel) — согласовать с агентом ViseAI. После пересборки подключить зависимость (`rtsname/vise-dep.mjs --apply`;
   двоичный DocumentHeader пишется через `replaceDocumentHeaderDependencies`), повторить `script-alive`, тест ИИ и регрессию.
2. **Библиотеку CAI1 не подключает ни одна карта tib** в `crossover-tiberium/maps` (проверено `game/maps-cai.mjs`). Поэтому на них
   нет ИИ. Карты, сохранённые редактором с зависимостью tib-data, подключают её сами; генерируемым тестовым картам нужно
   `include "LibCAI1"` и `libCAI1_InitLib()` (пример — `game/probe-nodai.mjs`). Решить, какие карты должны иметь ИИ, и пересобрать их.
3. **Один `libCAI1_gv_aIPlayer` на всех.** Старый ИИ хранит текущего игрока в одной глобальной переменной; несколько компьютеров Nod
   на одной карте не проверялись.
4. **Кольцо зоны развёртывания не проверено в игре.** Режим постройки через SC2 API недоступен, а модель `RTSDeployZoneVisual`,
   созданная отдельным актёром (`libNtve_gf_CreateModelAtPoint`), в кадре не видна. Проверить вручную в игре/редакторе
   (выбрать стройку Nod рядом с Construction Yard) или через скрытый редактор.
5. **Ссылки без определения** (в RTSShared): `RTSAirplaneCircling` (снят 27.09 как черновик), `RTSAirplaneMove`,
   `RTSAirplaneTargetAirpadSlot1–4`, звук `Obelisk_TimeWarpImpact`. Цепочка `RTSRepairCP` → `RTSRepairController` ничем не вызывается.
6. **Оставшиеся имена `CNC` в tib-data** — 327 id; в основном расовые строки анонсера (`CNCAllianceFormed_GDI` и т. п.).
   Это не общие помощники; переносить только при явной просьбе пользователя, по той же схеме (общая часть + расовый патч).
7. Регрессионный набор авиации из `shared-rts-core` переименовать на `RTSPowerShortage` или всегда запускать с `PREFIX=RTS`.

## Инструменты (C:/MKTEMP/shared-rts-core/rtsname)

- Переносы и правки (чистые преобразования, экспортируются для коммита): `move4.mjs`, `move5.mjs`, `move6.mjs`
  (`--apply` делает резервную копию `backup-move*-<время>`), `fix5–8.mjs`, `cai-nod.mjs`, `vise-dep.mjs`, `readme3–7.mjs`.
- Коммиты «только индексом»: `commit3–6.mjs` (без `--apply` — пробный прогон, показывает `add` / `index only`).
- Разрешённые данные: `node snapshot-std.mjs <out.json> <RTSShared.SC2Mod> <tib-data.SC2Mod>`; сравнение через переименование —
  `diff-mapped.mjs`, `diff6.mjs`. Сравнивать только снимки, сделанные одной версией инструмента (резолвер Modkit пересобирался 21.11).
- Игра (порт 5681): `game/airfix-suite.mjs` (+ `airfix-ab.sh` — сравнение с HEAD, переменные `SELLCHAT=1 DESTROY=1`),
  `game/script-alive.mjs`, `game/nodai-test.mjs`, `game/tint-shot.mjs`; пробные карты строятся `game/probe-*.mjs`
  (`readNativeMpqSnapshot` + `encodeFreshMpq`) в `game/maps/`. Полная регрессия — `regress9.sh` (подсветка, дамп
  `node layer/game-data-dump.mjs`, четыре набора); прошлый дамп — `game-final6.json`.
- SC2 API (`crossover-tiberium/tools/sc2api/sc2api.mjs`) не видит скрытые баффы, не входит в режим постройки; приказ `RTSSalvage`
  через API даёт NotSupported — продажа делается чат-командой пробной карты.

## Следующие шаги по порядку

1. Пересобрать ViseAI текущим генератором (согласовать с агентом ViseAI, задача 1), затем подключить ViseAI к tib-data, повторить
   `script-alive`, тест старого ИИ Nod с ViseAI (Nod — старый ИИ, другие расы — ViseAI, режим 3 для Nod — ViseAI), регрессию, коммит.
   Диск C: во время расследования заполнялся до 0 МБ — проверить свободное место перед прогонами.
2. Решить с пользователем, какие карты tib должны иметь ИИ, и подключить в них `LibCAI1` (задача 2).
3. Проверить вручную кольцо зоны развёртывания (задача 4).
4. По желанию пользователя — продолжать перенос оставшихся общих помощников (задачи 5–6).

# Финализация владельца 30.11.2026

Исторические пути выше сохранены без переписывания receipts. Это история состояния 21.11, а не утверждение о текущем продукте.

Проверенные текущие main: crossover-library 7f39bd0a519386b246296458d120f541c700d1bb; crossover-tiberium bfa55fe0ed1ca3460ecbcb47f2a487c8ed3d8e55. Мои последние функциональные коммиты: 0f57abe и 9a5534210 соответственно. Более поздние изменения других владельцев не пересматриваются этим отчётом.

Новая сохранённая область: .temp/shared-rts-20261130/shared-rts-core, структура относительно C:/MKTEMP/shared-rts-core сохранена. manifest.json содержит source/destination/bytes/SHA256 и причину сохранения. Сценарии авторинга и исторические свидетельства уникальны; карты, зависимости, игровые assets, дампы каталогов и резервные деревья не копировались. Ignored .temp не попадёт в git, перед удалением диска нужна отдельная резервная копия.

Команда сохранения и сверки: powershell -NoProfile -File C:/MODDING/rts-finalize-20261130.ps1. Копия этого сценария находится рядом с manifest. Исторические probe-*.mjs, airfix-suite.mjs, snapshot-std.mjs и regress9.sh сохранены как исходные рецепты. Они содержат старые абсолютные пути и требуют настройки на текущую структуру модов; повторная игра/редактор в этой финализации не запускались.

Блокер коммита: общий индекс уже содержит чужие staged изменения в mods/RTSAircraft.SC2Mod и mods/RTSPower.SC2Mod; tools/ai и другие области имеют чужой WIP. Индекс не очищался, чужие изменения не коммитились. Этот новый handoff подготовлен отдельно; для коммита нужно согласованное окно записи с текущим владельцем репозитория.

Не объявлено готовым к удалению: C:/MKTEMP/shared-rts-core целиком (исключённые backup/parked/worktree деревья ещё не сверены); F:/MKTEMP/vise-tib (материалы владельца расследования ViseAI). Ветки не удалялись; обнаружен один основной worktree crossover-library/main. Другие диски и временные области не прошли полный аудит. Никакого массового удаления, checkout/reset/clean или push не выполнялось.

Следующий шаг очистки: проверить terminal сохранения и manifest; проверить исключённые резервные деревья на уникальный WIP; согласовать commit handoff; только затем выдавать точный список удаляемых каталогов. Исторические функциональные задачи выше не расширялись.
