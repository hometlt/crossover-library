# ViseAI 1.0 · решения на подходе к проходу

15.12.2026 · [План](PLAN_VISEAI_DEVELOPMENT.md) · [Проверяемая версия](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-strategy/manifest.json>)

## Штатный ИИ

В этом сценарии имя сложности относится к параметру [run-factions.mjs](game/run-factions.mjs#L144). Он передаёт индекс в SC2 API. Сопоставление с [AI.galaxy](<C:/Projects/ModKit/references/SC2GameData/mods/core.sc2mod/base.sc2data/TriggerLibs/AI.galaxy:227>) и [BaseAI.galaxy, AIMeleeStart](<C:/Projects/ModKit/references/SC2GameData/mods/core.sc2mod/base.sc2data/TriggerLibs/BaseAI.galaxy:99>) даёт следующую таблицу. Имена из комментариев Blizzard отличаются от имён API. В зачётной команде сохраняем Hard и проверяем число 5.

| API | Индекс и имя в комментарии | Выбор открытия | Изменение параметров |
|---|---|---|---|
| MediumHard | 4 Hard | MdHd | Разрешён отход |
| Hard | 5 Harder | Hard | Включены уход волны от опасности, бегство при уроне, ранняя разведка обороны, дополнительные разведчики и удержание проходов |
| Harder | 6 Very Hard | HdVH | Разрешён кайтинг, снято общее ограничение APM. Боевое ограничение остаётся |
| VeryHard | 7 Elite | VyHd | Снято боевое ограничение APM, включено распознавание подменышей, выключен флаг SplitAttacking |
| CheatVision, CheatMoney, CheatInsane | 8, 9, 10 | ChVi, ChRe, ChIn | С 8 отключена обычная видимость. С 9 вызывается AIMeleeCheatResources и разрешён флаг AllowDropAttack |

Brutal в этом дереве обозначает кампанию, `c_campExpert = 4`. В списке параметров данного запуска такой сложности нет. В melee значение 4 выбирает MdHd. Отдельный случай Auto (0) в AIPlayerDifficulty возвращает 7. Бонусы ресурсов и видимости в ViseAI не переносим. Значение флага само по себе не подтверждает, что нативный движок выполнил манёвр.

| Исходник и функция | Наблюдаемое правило | Гипотеза для ViseAI и парная проверка |
|---|---|---|
| [AIMeleeTerr](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Terran/Terran.galaxy:274>), [AIMeleeZerg](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Zerg/Zerg.galaxy:289>), [AIMeleeProt](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Protoss/Protoss.galaxy:271>) | Диспетчер выбирает Init, Open, Mid и Late. Open, Mid и Late зависят от числовой сложности | При одинаковом старте фиксировать отдельно сложность, фазу и причину смены плана. Сравнить Hard и Harder на одном seed |
| [TerranMidInitHard](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Terran/TerranHard.galaxy:593>), [ZergMidInitHard](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Zerg/ZergHard.galaxy:665>), [ProtossMidInitHard](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Protoss/ProtossHard.galaxy:605>) | В середине игры включены разведка и обнаружение. Построение армии меняется по фазам | Для ArmyLooked и ArmyAim сравнить свежую и просроченную разведку. Учитывать неудачу разведчика отдельно от подтверждения пустой цели |
| [MeleeHighAI, AISetAttackStatus](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/MeleeHighAI.galaxy:129>) | Вне кооперативной ветки достаточно minSelf готовых бойцов. При minAlly требуется атака союзника или запрос защиты | Сравнить готовую и ещё собирающуюся группу. Проверить порог выхода отдельно от порога отхода |
| TerranOpenRushMarine [HdVH](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Terran/TerranHdVH.galaxy:126>) и [VyHd](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Terran/TerranVyHd.galaxy:158>) | В этой ветке учитываются 14 SCV и три готовые казармы для разведки. Для Marine пороги 2 и 7 | Удерживать резерв при неполной группе. Сравнить собранную волну и ту же численность с отставшими подкреплениями |
| ZergOpenRush6Pool [HdVH](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Zerg/ZergHdVH.galaxy:125>) и [VyHd](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Zerg/ZergVyHd.galaxy:161>) | Для разведки проверяются рабочие и начатый Spawning Pool. Для Zergling встречаются пороги 2 и 6 | Не считать заказанную партию готовым пополнением. Проверить до и после появления бойцов |
| ProtossOpenRushZealotStalker [HdVH](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Protoss/ProtossHdVH.galaxy:128>) и [VyHd](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Protoss/ProtossVyHd.galaxy:161>) | Вызовы с minSelf 999 практически закрывают одиночный выход. Для Stalker есть отдельный вызов с 1 и 2 | Проверить момент появления нужной роли при одинаковой общей цене армии |
| [AIEarlyDefenseScouting](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/MeleeHighAI.galaxy:219>), [AIHighCurrentlyUnderHeavyAttack](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/MeleeHighAI.galaxy:540>) | Дополнительная разведка зависит от времени и разведданных. Реальная угроза дому проверяется отдельно | Сравнить перекрытый выход без угрозы базе и тот же выход при раннем давлении. Проверять приоритет рабочих и приказ армии отдельно |
| [TerranHDRecoveryStart](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Terran/TerranHigh.galaxy:873>), [ZergHDRecoveryStart](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Zerg/ZergHigh.galaxy:854>), [ProtossHDRecoveryStart](<C:/Projects/ModKit/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/Protoss/ProtossHigh.galaxy:871>) | High содержит общую логику старших уровней. При восстановлении задаются база, рабочий, снабжение и цель 12 рабочих | После потери базы сравнить наличие и отсутствие доступного строителя. Брать способ восстановления из каталога |

Эти пары задают проверки. Статический разбор скриптов не заменяет сравнительного матча с Blizzard.

## Правило кандидата

[ArmyAim](Army.galaxy) обновляет угрозы по памяти о строениях и видимым мобильным контактам. Для группы с наземным бойцом подтверждённая ПВО без наземного урона не закрывает путь. Неизвестный урон сам по себе не даёт права игнорировать контакт. Воздушный путь транспорта по-прежнему выбирают [Drops](tactics/Drops.galaxy) и [Raids](tactics/Raids.galaxy).

ArmyAdvance использует прежний [RouteFind](MapRoutes.galaxy). После выбора пути ArmyReviewAdvance сверяет опасность ближайшего перехода с ценностью армии. При превышении порога основная волна возвращается в Gather. У вышедшей группы включается существующий отход. На старте безопасное ожидание снимает ограничение найма рабочих, если сила не ниже паритета, нет местной угрозы и раннего давления, а рабочих меньше цели. Выбор следующей базы остаётся в StrategyStep и Economy. Покупку базы этот тест не измеряет.

Порог экспериментальный. Мобильная угроза равна (минералы + 2 × газ) / 20, известная огневая постройка даёт 30. Условие отказа строгое, когда сумма на первом переходе выше OwnValue / 20. Это приближение без оценки времени под огнём, состава подкреплений и дохода противника. Оно не измеряет коэффициент обмена K. До подтверждения видимых сведений о доходах и производственных мощностях скидка за экономическое преимущество отсутствует.

## Первый результат

Карта синтетическая, два прохода шириной 4 на (71,61) и (71,85). Успех задан на один вызов функции. В этом тесте нет секунд реакции, расхода здоровья или движения. [Приказы и входы](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-strategy/manifest.json>) · [сборка](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-strategy/package-check.log>) · [воздушный путь](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-strategy/air-final.log>).

В [командной пробе](sim/StrategyAccess.galaxy) у 12 бойцов цена NodMilitant из каталога, группа на (40,70), цель (85,50), сбор (20,70). Все позиции и видимые контакты задаёт стенд. Подставлены роли и урон для различения типов целей. Каждый вызов начинает атаку в одинаковом состоянии. Это изолирует реакцию ArmyCommand от исполнения предыдущего приказа.

| Что видит группа | Исходный Galaxy | Кандидат |
|---|---|---|
| Открытый путь | 12 AttackTo к (47,68 · 67,77) | То же |
| Огонь по земле у первого прохода | 12 AttackTo к (47,20 · 73,48) | То же |
| Огонь по земле у обоих | 12 AttackTo к первому проходу | 12 KeepMove к точке сбора |
| Только ПВО на первом | Обход | Прямой путь |
| Угроза с неизвестным уроном на первом | Обход | Обход |
| После снятия угроз | Прямой путь | Прямой путь |

Знак поля orders в журнале обозначает вид запроса. Положительное число означает AttackTo, отрицательное — OrderMove из KeepMove. Порт записывает запрос и координаты, OrderMove возвращает false, AttackTo возвращает void. Шесть проб не устанавливают, сколько юнитов реально дошло. Владелец UV Runtime подтвердил границу и получил воспроизведение для [исполнителя S158](<C:/Projects/ModKit/multiverse/runtime/reports/runtime-migration-2026-12-01.md:624>). Нужны принятие приказа, позиция, первое попадание, изменение HP и стоимость потерь в одной сессии.

В отдельной последовательности ArmyKnow → ArmyAim при двух известных базах группа выбирает x=40. Видимая защита меняет цель на x=60. Потеря видимости и скрытая смена защиты сохраняют x=60. Повторная разведка без защиты возвращает x=40. Обе версии дали одинаковую последовательность. Тест проверяет память о позиции, возраст сведений пока не оценивается.

В пробе ArmyAdvance и ArmyReviewAdvance восемь условий развёрнуты в обе стороны. Для каждой из 21 фракции из каталога взята стоимость 12 одинаковых мобильных наземных единиц с командой атаки. Это 336 проверок одних правил при разных ценах, не 336 независимых боёв. В исходной версии 210 совпадений, 126 ложных продвижений. В кандидате 336 совпадений, ложных продвижений и пропущенных разрешённых атак нет. В трёх закрытых вариантах различаются безопасное ожидание, угроза ранней атаки и отход уже вышедшей группы. В условиях с угрозой обе двери получают по 100, в слабом контроле по 5. Установленный в пробе исходный приоритет армии проверяется отдельно.

В [воздушном тесте](game/test-strategy-air.mjs) исполняются функции исходного Galaxy через имеющийся JS-адаптер. При закрытии центра и затем ближних обходов выбираются отклонения 16 и 28. При закрытии всех вариантов возвращается отказ. Увеличение радиуса ПВО с 6 до 8 при том же расположении трёх постов перекрывает наклонные участки. Работа транспорта в игре не проверялась.

В отдельной проверке границы без изменения Galaxy использованы все 21 цены и оба направления. Для каждой пары проверены опасность на единицу ниже порога, равенство, превышение на единицу дома и в пути, обход и повторное открытие. Совпали 252 из 252 решений. Код допускает продвижение при равенстве. Этот результат проверяет реализацию выбранного правила. Для калибровки порога нужны реальные размены.

## Производство и технологии

На исходных Army.galaxy `085b6b07` и runtime-map.ts `68f41460` заново проверены **21 пара** RankedProduction600 на ядре `f415402a`, каталог `314d5e01`. [Строгая проверка состава](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-strategy/production-21.json>) прошла у всех. Для каждой ветки совпали с прежним прогоном checkpoints, research840.checkpoints, research840.studies и completed. Все 13 проверяемых файлов Runtime одинаковы. Появление нового бинарного ядра потребовало повтора. На кандидате `02f51347` [проверена пара Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-strategy/candidate-check.json>) со стендом `c124cdaf`. Массивы rows совпали полностью. В кампании исключён ArmyCommand, поэтому из этой сверки нельзя выводить боевое преимущество.

Историческая серия capacity содержит отчёты для 20 участников и контрольного Zerg. У GDI есть только журнал отказа budget/state-cells при инициализации. Повтор capacity-final содержит GDI, Keir, BWZe, Xayi и Zerg. Хеши всех пяти отчётов совпали с [архивом](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/affected.zip>). В обоих наборах каждый существующий отчёт имеет passed в контроле и при авиации. Старый runner `d3087abe` выделял по 512 мест для любого spawn. Версия `68f41460` делает это только при пополнении расходуемого производителя, остальным достаточно 384. Это объясняет обход лимита GDI. По исходникам восстановлены три хеша наборов Galaxy. К общему `25729bb2` у Orc и Undead добавлен SimProductionMorph (`badb39fe`), у UED — SimBuilderCall (`565f4b5a`). Проверены состав, порядок и содержимое файлов.

В таблице даны занятое и доступное снабжение на 6, 8 и 10 минутах. В двух последних столбцах порядок — контроль, затем воздушный сигнал. Ожидание учитывает секунды, в которые выпуск хотя бы у одного производителя упирался в снабжение. Это отдельный показатель от заполненного лимита и остановки найма рабочих. Последний столбец показывает число завершённых к 840 с исследований среди кандидатов текущего стенда. Выборка не покрывает все технологии.

| Фракция | Контроль | Авиация | Ожидание, с | Исследования |
|---|---|---|---|---|
| UED | 42/54 · 70/70 · 106/126 | 41/54 · 62/78 · 92/102 | 5 / 1 | 5/9 · 4/9 |
| UPLL | 40/46 · 61/62 · 92/94 | 40/46 · 61/70 · 91/110 | 0 / 6 | 5/11 · 5/11 |
| TerU | 60/62 · 87/94 · 122/126 | 56/62 · 87/102 · 120/134 | 0 / 2 | 5/6 · 5/6 |
| PrTD | 62/70 · 94/102 · 142/150 | 60/70 · 90/102 · 142/166 | 5 / 0 | 5/15 · 7/15 |
| ZHBR | 48/62 · 68/70 · 108/126 | 48/62 · 68/70 · 104/118 | 3 / 13 | 2/3 · 2/3 |
| Dragon | 61/72 · 110/112 · 152/152 | 68/72 · 106/112 · 149/152 | 65 / 5 | 2/6 · 4/6 |
| Keir | 42/72 · 63/90 · 92/108 | 42/84 · 75/96 · 104/126 | 0 / 0 | 6/9 · 5/9 |
| Gen | 52/62 · 86/94 · 130/142 | 52/62 · 86/94 · 130/142 | 0 / 0 | 4/6 · 4/6 |
| Xayi | 54/62 · 84/94 · 122/134 | 54/62 · 94/102 · 140/150 | 1 / 2 | 5/11 · 7/11 |
| Synd | 62/70 · 85/94 · 135/142 | 63/78 · 92/102 · 135/142 | 0 / 0 | 4/5 · 5/5 |
| BWTe | 53/62 · 86/94 · 135/150 | 51/62 · 80/86 · 131/142 | 12 / 10 | 2/2 · 2/2 |
| BWPr | 58/62 · 91/94 · 129/134 | 58/62 · 86/102 · 132/142 | 0 / 0 | 4/12 · 2/12 |
| BWZe | 36/52 · 56/72 · 86/102 | 36/52 · 57/72 · 86/102 | 0 / 0 | 3/3 · 3/3 |
| Luxoria | 36/46 · 64/70 · 91/94 | 35/46 · 57/70 · 86/86 | 0 / 0 | 3/5 · 3/5 |
| Human | 62/72 · 110/116 · 164/180 | 60/72 · 108/116 · 160/172 | 0 / 0 | 3/3 · 3/3 |
| NightElf | 65/78 · 105/122 · 151/170 | 65/70 · 105/114 · 153/170 | 14 / 15 | 1/1 · 1/1 |
| Orc | 61/70 · 102/130 · 156/178 | 60/70 · 104/130 · 152/178 | 6 / 6 | 1/2 · 2/2 |
| Undead | 37/43 · 45/51 · 68/82 | 35/43 · 45/59 · 62/82 | 0 / 0 | 1/1 · 1/1 |
| Nod | 43/56 · 63/72 · 76/88 | 44/48 · 64/72 · 80/80 | 0 / 11 | 3/4 · 3/4 |
| GDI | 41/56 · 58/72 · 72/88 | 42/56 · 60/72 · 74/96 | 0 / 0 | 4/4 · 4/4 |
| Scrin | 37/50 · 47/62 · 61/62 | 37/50 · 48/62 · 62/74 | 11 / 0 | 3/3 · 1/3 |

**Открытые вопросы.** У Dragon в контроле 65 с ожидания выпуска за 600 с и 93 с заполненного лимита. Следующая парная проверка должна разделить задержку заказа снабжения и время его появления. Максимальная остановка найма рабочих из-за снабжения — 6 с у UED. У Nod при авиации лимит 80/80 к 600 с, 11 с ожидания выпуска и 0 с остановки найма рабочих из-за снабжения. За 42 ветки из 242 возможностей исследования начаты 155, завершены 144. Нужна проверка доступности и причин пропуска по каждой цепочке.

В наземном контроле Nod у производителя 47 пусто с 418 с до конца десятиминутного окна. На 36 пятисекундных отсчётах с пустой очередью денег и газа на NodScorpionTank (150/25) хватало 11 раз, после обычного резерва дважды. В 550 с шло накопление 350 минералов на базу. В 595 с было 190/60 без этого резерва, а первый такой боец завершён в 666 с. Пустую очередь нельзя целиком записать в предотвратимый простой. Дополнительно нужны проверка снабжения, доступности конкретной команды и распределения расходов в тот же такт.

У Dragon с 383 по 589 с в контроле все десять Razorback выпустил один производитель №20. По каталогу каждая единица даёт 8 снабжения и требует 21 с. Интервалы между завершениями составили 22–25 с. На 540 с при банке 320/93 занято 128/128, ещё 8 ожидаются, а последняя причина по роли снабжения равна [OrderRefused](Economy.galaxy#L154). На 545 с появился Razorback. Для следующей проверки записать попытки по каждому доступному производителю, его текущую очередь и причину отказа порта. Простое увеличение резерва денег требует отдельного обоснования.

## Повтор из tools/ai

Пути результатов должны быть свободны. При повторе использовать папку задачи после обработки заменяемых результатов по AGENTS.md. Каталог можно восстановить из [facts.zip](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/facts.zip>), SHA-256 проверяется по manifest.json. Для исходного контроля подставить в отдельной копии [Army.before.galaxy](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-strategy/Army.before.galaxy>) вместо Army.galaxy и добавить `--observe` только к проверке стратегии.

```powershell
$t='C:/Temp/crossover-library/vise-strategy'
$env:TMP=$env:TEMP=$t
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MODKITX_SC2_ROOT='C:/Apps/StarCraft II'
$env:MULTIVERSE_KERNEL_WASM="$env:MODKIT_ROOT/multiverse/runtime/provider/dist/kernel.wasm"
$tsx="$env:MODKIT_ROOT/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD"
$facts='C:/Temp/crossover-library/vise-universality/facts.json'
& $tsx sim/runtime-map.ts --strategy $facts
node --test game/test-strategy-air.mjs game/test-production-loss.mjs
& $tsx sim/runtime-army-retreat.mts
& $tsx sim/runtime-raid-target.mts
& $tsx sim/runtime-ferry-return.mts
& $tsx sim/check-game-build.ts
node mods/make-ai-switch.mjs --vise-data "$t/packages"
node mods/make-ai-switch.mjs --vise "$t/packages"
& $tsx sim/check-game-build.ts "--vise=$t/packages/ViseAI.SC2Mod/Base.SC2Data/TriggerLibs/Vise" "--roster-facts=$facts" "--audit-report=$t/audit.json"
```

Для сравнения [установки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-universality/capacity/sha256.json>) с кандидатом проверены все 59 файлов, отличается только сгенерированный Army.galaxy. Файлы установленных модов не изменены. Для разрешения установки отдельно согласовать `crossover-library/mods/ViseAI.SC2Mod/Base.SC2Data/TriggerLibs/Vise/Army.galaxy`. SC2 и редактор не запускались.

## Отдельный контроль производства и потерь

Владелец crossover-library. [Архив исходников и результатов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-strategy/replay.zip>) содержит source с окончательным стендом, before с исходными файлами и strategy с промежуточной версией стенда. Для воспроизведения использовать переменные выше и свободные пути. В отчётах из reports сохранены исходные версии и обе ветки. После изменения ядра или каталога формировать новую пару с одинаковыми входами.

```powershell
$e='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-strategy'
Expand-Archive "$e/replay.zip" "$t/replay"
$s="$t/replay/source"
node "$t/replay/threshold.mjs" "$t/border"
Set-Location "$t/border"
& $tsx sim/runtime-map.ts --strategy $facts
node "$t/replay/check.mjs" $facts
Copy-Item $s "$t/production" -Recurse
Copy-Item "$t/replay/before/Army.galaxy" "$t/production"
Copy-Item "$t/replay/before/sim/*" "$t/production/sim"
Copy-Item $s "$t/preloss" -Recurse
Copy-Item "$t/replay/strategy/sim/*" "$t/preloss/sim"
Set-Location "$t/production"
$ids=Get-Content game/phase-one.json -Raw | ConvertFrom-Json
$files=foreach ($id in $ids) {
    $env:VISE_TRACE_PRODUCTION = [int]($id -in 'Nod','Undead','Orc','GDI')
    & $tsx sim/runtime-map.ts --production-campaign $facts "$t/$id.json" --ranked-research "--race=$id" *> "$t/$id.log"
    if ($LASTEXITCODE) { throw $id }
    "$t/$id.json"
}
node sim/production-checkpoints.mjs "$t/production-21.json" "--catalog=$facts" --target=GDIOrca --ranked-research "--roster=$($ids -join ',')" @files
Set-Location "$t/preloss"
$env:VISE_TRACE_PRODUCTION='1'
& $tsx sim/runtime-map.ts --production-campaign $facts "$t/candidate-Nod.json" --ranked-research --race=Nod
node sim/production-checkpoints.mjs "$t/candidate-check.json" "--catalog=$facts" --target=GDIOrca --ranked-research --roster=Nod "$t/candidate-Nod.json"
$env:VISE_TRACE_PRODUCTION='0'
& $tsx sim/runtime-map.ts --research-chain-campaign $facts "$t/Nod-control-1200.json" Nod NodArmyResearch NodOperationsCenter 1 1200
Set-Location $s
& $tsx sim/runtime-map.ts --research-chain-campaign $facts "$t/Nod-recovery.json" Nod NodArmyResearch NodOperationsCenter 1 1800 --loss-drill
node "$t/replay/compare.mjs" "$t/recovery.json" $t $t $facts Nod
```

Контроль на 1200 с нужен даже при незавершённой цепочке. При коде возврата 1 проверить наличие обеих строк, причины unresolved и времена улучшений. Для [прежней сверки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/loss-drill/compare.mjs>) изменены имена файлов, пропуск необязательного reviews допускается только при отсутствии в обоих отчётах. Внутренние причины выбора исследований в этих прогонах не записывались. Старый опыт Nod с другим слотом нельзя использовать в качестве контроля для этой цепочки.

### Nod · 30 минут, цепочка лёгкого вооружения с первого слота

[Сверка версий и срезов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-strategy/final.json>) · [потери, заказы и исследования](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-strategy/recovery.json>). Контроль до 1200 с на прежнем стенде и длинная ветка до вмешательства совпали по заказам, событиям и поминутным срезам. В каждой ветке сняты 12 уникальных готовых бойцов. В наземной среди них был один NodMilitant с нулевой долей снабжения. Первые заказы приняты на отметке 1200 с. Обе цепочки на 1200 с ещё не завершены, уровень 3 готов на 1267 и 1381 с соответственно.

| Ветка | Бойцы / из них ПВО до → после → на 1440 и 1800 с | Освобождено | Снабжение на 1800 с | Банк на 1800 с |
|---|---|---|---|---|
| Наземная | 102/58 → 90/47 → 98/49 | 18 | 199/200 | 8100/731 |
| Воздушная | 90/86 → 78/74 → 87/83 | 15 | 200/200 | 8130/925 |

В обоих случаях две базы на 20-й и 30-й минутах. Все восемь и девять замещающих бойцов соответственно готовы к 1240 с. Позднее новых боевых заказов до 1800 с нет. В наземной ветке после 1240 с завершены ещё три завода и пять авиабашен, в воздушной — казарма, завод и пять авиабашен. Проверить, когда принято решение о расширении мощностей при дефиците снабжения, и сравнить с резервом на восполнение нужной роли. Накопленный банк сам по себе не доказывает наличие доступной траты.

Оба итоговых статуса unresolved. Численность не восстановлена, в воздушной ветке также не хватает трёх бойцов ПВО. Исследования и выпуск замещений подтверждены отдельно. Потери заданы стендом, урон противнику и обмен в бою не измерены.

Первый [прогон со снятием бойцов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-strategy/Nod-1800.log>) остановился на 1200 с. [SimEconomy](sim/SimEconomy.galaxy) распределяет целочисленное снабжение между членами партии. При расходе одной единицы на двоих один боец получает нулевую долю. [ProductionAccess](sim/ProductionAccess.galaxy) теперь допускает её для типа с расходом снабжения. [Стенд](sim/runtime-map.ts) проверяет исчезновение бойца, отказ при повторном снятии, суммарное снабжение, неизменность банка и уменьшение ценности армии. [Четыре теста](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/vise-strategy/node.log>) прошли. На окончательном стенде повторены 347 наблюдений стратегии, включая 6 проб приказов и 5 проб памяти. Все совпали с промежуточным кандидатом.
