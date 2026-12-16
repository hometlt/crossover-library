# Видимость цели и фокусировка 13.12.2026

Владелец crossover-library. [Манифест](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/visibility-release/manifest.json>) · [Пакеты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/visibility-release/packages>) · [Исходники](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/visibility-release/source>) · [Статическая проверка](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/visibility-release/galaxy-check.log>) · [Партии](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/visibility-release/completion.json>) · [202 теста](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/visibility/tests.log>).

SHA-256 набора 0ee2be7b1ecbc68bd70803e6f35a3a2254fa5d9399134eac5f0247c3c0eb9fcc. Повторены 72 входа, 59 файлов пакетов и проверка стоимости и завершения пяти партий. В сравнении с worth-release изменены только Focus.galaxy и Cloak.galaxy в ViseAI.SC2Mod. Сборка находится в retained, в установленную игру не записана. Текущая экономика и выпуск описаны в [NOD_CONTACT](NOD_CONTACT.md). Ни полноценного матча с этой сборкой, ни повторного прогона 21 пары не было.

## Galaxy

Focus заново проверяет контакт из текущего приказа до оценки оставшегося здоровья и назначения урона. Если контакт потерян, другой видимый противник может получить приоритет. Действующий приказ не отменяется автоматически. Поиск целей и близких угроз для маскировки использует общий порт VisibleEnemies. При выборе момента для маскировки проверяются все ближайшие детекторы с тем же правилом видимости. Обзор местности восстанавливает обычные контакты, не раскрывает закопанного или замаскированного бойца без прямой видимости. Тесты отдельных функций Galaxy с подстановками API охватывают смену цели, отсутствие альтернативы, обнаружение, второго детектора и паузу 8 с. Пакет прошёл проверку 42 файлов против 114 библиотек. Выполнение нативных функций в SC2 не проверено.

## Контроль для Runtime

В sim/matchup-exchange.mjs задано окно видимости второй стороны через acquisitionPredicate штатной amphionCombatProgram. [Исходные данные пары](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/visibility/NodAwakened-Ghost.json>). Четыре NodAwakened против одного Ghost при бюджете 300 на сторону, газ по 1. На режим по четыре дистанции, три зерна и две ориентации. Все 96 боёв завершились, каждый повторён из снимка. Контроль always сохранил все 24 записи боевых событий предыдущей серии при сравнении без нового поля impacts и хеша состояния. Хеши разных программ не взаимозаменяемы.

| Видимость Ghost | Выгодные размены Nod | Наблюдение |
|---|---:|---|
| [Постоянная](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/visibility/always.json>) | 24/24 | Первое попадание в Ghost на такте 2 или 29 |
| [Скрыт с начала](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/visibility/never.json>) | 0/24 | Попаданий в Ghost нет |
| [Открывается на такте 16](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/visibility/reveal.json>) | 24/24 | Первое попадание на такте 17 или 29 |
| [Исчезает на такте 16](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/visibility/lose.json>) | 18/24 | При старте на 2, 4 и 5 удары продолжаются после такта 38, на 12 захвата нет |

В modkit-extensions-blizzard/starcraft2/modules/runtime/services/combat-program.ts функция sc2CombatAcquire вызывает предикат для новой цели. Удержание row.victim повторно проверяет жизнь и дальность через sc2CombatChoose. Отдельного условия потери видимости в этой ветке нет. Фильтр новых целей сам по себе недостаточен для реализации маскировки. При интеграции следует разграничить прекращение новых атак и разрешение уже начатого удара. Предикат orderedTarget у Amphion используется для приказов, его семантику менять без отдельного контроля нельзя.

Сценарий не исполняет активацию способности, расход энергии, ЭМИ, радиус обзора или работу живого детектора. Скриптовые окна исключаются из обычных сводок экономических разменов. Безусловный GlossaryStrongArray для этой пары не добавлен. Изменений баланса нет.

## Воспроизведение

Из tools/ai с переменными из [YARD_RELEASE](YARD_RELEASE.md). Для повтора использовать свободное имя вместо исходного C:/Temp/crossover-library/visibility. Скрипты боёв запускать из рабочего репозитория. Пакет собирается из сохранённого source через node mods/make-ai-switch.mjs --vise-data и --vise с отдельным выходным каталогом.

```powershell
$m='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup'
$w='C:/Temp/crossover-library/visibility-repeat'
New-Item -ItemType Directory $w -ErrorAction Stop
$env:TEMP=$env:TMP=$w
$ghost='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/visibility/NodAwakened-Ghost.json'
foreach($mode in 'always','never','reveal','lose'){
 & $tsx sim/matchup-exchange.mjs "$m/resolved.json" $ghost "$w/$mode.json" 4 1 1 --advance "--visible-second=$mode"
 if($LASTEXITCODE){throw $mode}
}
$env:VISE_VISIBILITY=$w;$env:VISE_YARD_RELEASE=$pr;$env:VISE_PROFILE_COMPARISON=Join-Path (Split-Path $m) contact;$env:VISE_CONTACT_DISTANCE=Join-Path (Split-Path $m) contact-distance;$env:VISE_CONTACT=Join-Path (Split-Path $m) contact
$env:VISE_GLOSSARY_INVENTORY="$m/inventory-fixed.json"
$env:VISE_GLOSSARY_NOD=$env:VISE_GLOSSARY_TIB=Join-Path (Split-Path $m) yard-start/readback.json
$tests=(Get-ChildItem .,game,sim -File -Filter 'test-*.mjs').FullName
node --test --test-concurrency=2 @tests *> "$w/tests.log"
Get-Content "$w/tests.log" -Tail 11
```
