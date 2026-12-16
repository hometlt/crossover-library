# Аудит универсальности ViseAI и UV Runtime

15 декабря 2026 г. · [Руководство по установке и разработке](../../mods/ViseAI.README.md) · [Состав первой очереди](game/phase-one.json)

## Вывод

Генератор поставляет ядро с тремя штатными расами. Для пяти нестандартных рас перенесли подсказки в данные владельцев. Для остальных 16 участников первой очереди проверенная выборка не содержала профиля версии 1. Тестовая карта Host пока ограничена двумя расами. Отдельно проверяйте модель возможностей, исполнение приказов и игру целиком.

| Уровень | Что установлено | Граница доказательства |
|---|---|---|
| Старый установленный пакет | [18 совпадений с каталогом и 8 лишних ветвей](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/installed-audit.json>) в RaceConfig | Empire, ZOCOM и CABAL найдены через проверку ветвей. В очередь из 21 расы не входят |
| Обновлённый пакет | [Аудит](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/release-audit.json>) охватывает 49 файлов Galaxy и 1 614 известных ID. Проверка 42 файлов сборки с 114 библиотечными файлами дала 0 замечаний | Строковые литералы и ссылки в обратных вызовах. Конструируемые строки и скрытые предположения о механике требуют поведенческих тестов |
| Данные | [Хеши пяти пакетов и результаты профилей](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/install-verified.json>). 21 кастомная раса и 3 контроля, без подстановки профилей | Офлайн-чтение установленных данных CASC и копий модов. Проверка хешей после установки. SC2 и редактор не запускались |
| Экономика | [Economy600](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/owned-eco.json>) для пяти перенесённых профилей, обычный старт в тестовой модели | За 600 с у каждого 2 базы, добыча газа и 0 секунд блокировки рабочих снабжением. Это не оценка полной партии |
| [Nod, два сценария WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/nod-production.json>) | В обоих случаях продолжался выпуск и завершилось исследование. Без воздушного контакта интервал 420–580 с, с контактом 291–451 с. Первый заказ ПВО на 324-й и 241-й секундах соответственно | Проверка с периодом исследования 3 по команде из README. Отдельный сценарий, результат не переносится на Host |
| Исследования | [Рецепт из каталога](<C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-study-host/study-validated.json>) и [9 отрицательных проверок](<C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-study-host/refusals.txt>) | Подготовка здания, без доказательства запуска и завершения исследования в этой партии |
| Расширения | [12 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/profile-tests.log>) включают JSON → BuilderCallCapability с обычной командой и без неё | Исполнение произвольного внешнего триггера в Host ещё не квалифицировано |

[Контроль Terran-A и Xayid](<C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-study-host/pair.json>) завершён на цикле 5778, 19 команд. MutagenChamber начата рабочим №2 на 3350, состояния 0, 7 и 11 на 3350, 3424 и 4144. Выпуск Xayidling завершился на 3350 до размещения в том же цикле. Наблюдатель проверяет свободную очередь и наличие бойца вместо требования ждать ещё один цикл. Marine появился на 5763. Заказ самого исследования, списание за улучшение и эффект брони остаются открытыми.

## Кому принадлежит логика

- [mods/make-ai-switch.mjs](mods/make-ai-switch.mjs) вызывает `readRaceConfig` со штатным списком. [race-config.json](race-config.json) содержит исходные примеры и поправки, из которых [экспортёр](game/race-config.mjs) формирует XML. Генерируемый в tools/ai файл RaceConfig.galaxy может содержать другие ветви. Проверяйте пакет, реально подключённый к карте.
- [tib-data](<C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/ViseProfiles.xml>) поставляет выбор разведчиков и подсказки о режимах обслуживания для Nod, GDI и Scrin. У Scrin нет назначенного BusyReturn. [UED](<C:/Apps/StarCraft II/Mods/crossover-allraces/mods/UED-Data.SC2Mod/Base.SC2Data/GameData/ViseProfiles.xml>) задаёт снабжение, разведчика и вызов строителя. [Dragons](<C:/Apps/StarCraft II/Mods/crossover-allraces/mods/Dragons-Data.SC2Mod/Base.SC2Data/GameData/ViseProfiles.xml>) задаёт разведчиков и источники усиления. Каждый пакет зависит от ViseAIData. Для обновления переносите XML в пакет владельца. Изменение примера в JSON не обновляет мод автоматически.
- [CapabilityRuntime.galaxy](CapabilityRuntime.galaxy) и EnginePortSC2 уже предоставляют контракт для вызова строителя и отдельных команд производства. Новый JSON-параметр `builder.capability` использует этот реестр. Поддержку внешних обработчиков в симуляторе проверяйте отдельно от штатных способностей.
- В [UnitModel](UnitModel.galaxy) назначение ролей зависит от состава и команд. Первый подходящий тип берётся при нескольких вариантах. Это потенциальная зависимость от порядка обхода. Не допускайте роли по имени юнита или по наличию единственной произвольной команды развёртывания.
- [Парный генератор](<C:/Projects/ModKit/multiverse/runtime/tools/amphion-vise-pair.mjs>) задаёт первые два слота, известные Worker/Hall, формы Worm/Cocoon, состав очередей и ожидаемые цены. Номера строк и стадии проверки привязаны к конкретному открытию. Сохраните этот тест как контроль. Перенос остальных фракций требует передачи профиля каждого игрока и фактических рецептов в общий Host. Следующий шаг — заменить фиксированные связи ресурсной базы, производителя и метрик наблюдателя на ссылки из одного разрешённого каталога. Отдельные списки имён в правилах принятия решений не нужны.

## Когда вводить AI_* и подсказки о разменах

[Срез ролей](game/audit-universality.mjs) различает все формы каталога и реально стартующих юнитов. В каждом из 21 стартовых составов один тип добытчика. В Xayi есть Scavenger и ScavengerSpawn с добычей, но стартует только Scavenger. GDI имеет три развёртываемые формы, однако на старте есть GDIMCV, а от его двора доступен один подходящий аванпост GDISurveyor. У Nod и Scrin по тем же условиям однозначны NodEmissary и ScrinExplorer.

Для AI_HARVESTER, AI_MCV и AI_OUTPOST оснований менять все каталоги пока нет. Повторите диагностику при добавлении новых рас. Если появятся два допустимых варианта, проверьте перестановку стартовых юнитов, потерю здания и обе очереди производства. Вводите подсказку только для разрешения ничьей. Неверная метка не даёт новых команд. Прежде чем использовать TechAliasArray, проверьте потребителей в требованиях и производственных лимитах. Для оптимизации сравните число чтений и время прохода до и после изменения.

В 836 записях по 21 фракции Strong заполнено у 153, Weak у 162, оба у 148. В выборке Keir, Xayi, Human, NightElf, Orc и Undead нет ни одной из этих подсказок. В число записей входят рабочие, здания и формы. Для заполнения используйте серии боёв с одинаковым бюджетом, контролем движения и проверенными эффектами. Не присваивайте слабость из-за отсутствия данных о щитах или заклинаниях. [Методика разменов](MATCHUP_GROUND.md) · [Чтение и влияние на производство](COUNTER_FIT.md).

## Воспроизведение

Рабочее место — C:/Projects/ModKit и установленная игра в C:/Apps/StarCraft II. Используйте каталог tools/ai. Команды сборки ядра, проверки Galaxy и симуляции приведены в [README](../../mods/ViseAI.README.md). Для получения текущего графа на этой машине, после задания `$w` и переменных окружения из README, выполните

```powershell
$src="$env:MODKIT_ROOT/.temp/Owners/crossover-library/retained/contact/source-queue/current.json"
$runtime='C:/Temp/crossover-library/contact/runtime'
$queue="$w/queue.json"
node game/refresh-match-queue.mjs $src $queue $runtime
if ($LASTEXITCODE) { throw 'queue' }
```

При проверке до установки использовалась отдельная копия C:/Temp/crossover-library/vise-universality/runtime. После установки повторите сбор фактов из README без `--profile-fixture`. Для сверки авиации используйте дополнительный экспорт

```powershell
node game/build-tech-targets.mjs $queue "$w/flight.json" '--casc=C:/Apps/StarCraft II' --battle-facts --trace-requirements --race=Nod --race=GDI --race=Scrin --landing-effect=RTS@LandFinalize
node --import $loader sim/runtime-map.ts --economy-campaign $facts "$w/owned-eco.json" --race=Nod --race=GDI --race=Scrin --race=UED --race=Dragon
```

После обновления пакетов старые графы матчей и хеши входов Runtime нужно пересобрать. Проверка всей очереди исходных каталогов и анализ выборки ролей имеют разное покрытие. Для полных выгрузок с entities у check-game-build.ts сохранены параметры `--stock-catalog` и `--faction-catalog`. Для выборки экономических фактов используйте `--roster-facts`. Выходной JSON должен иметь свободное имя.

[План установки и хеши](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/installation-plan.json>) · [Исходные версии до обновления](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/original>) · [Проверка после установки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/release-check.log>). Владелец отчётов crossover-library. Зарезервировано 59 прежних файлов. Три новых файла ViseProfiles.xml отмечены пустым before. Перед любым откатом сверяйте текущие хеши и согласуйте изменения с владельцами.

