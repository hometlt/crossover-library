# Hyperwar, проверка требований из XML

14.12.2026. [Согласованные исправления Hyperwar и Synoid внесены в моды и проверены на свежем экспорте](ROSTER_REPAIRS.md). Упоминания копий и согласования ниже относятся к предыдущим проверкам.

## Кандидат на согласование, 14 требований

Владелец crossover-warcraft. Единственный предлагаемый файл [RequirementData.xml](<C:/Apps/StarCraft II/Mods/crossover-warcraft/mods/Hyperwar-Versus-Vise-Data.SC2Mod/Base.SC2Data/GameData/RequirementData.xml>). [Патч на 14 требований](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/hyperwar-halls/hyperwar-requirements.patch>) заменяет промежуточный вариант ниже. Их нельзя складывать. [Отпечатки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/hyperwar-halls/source.json>) · [Сравнение](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/hyperwar-halls/comparison.json>) · [Каталог](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/hyperwar-halls/facts.json>). В копии дополнительно объявлены etol и ogre для расширения баз. В четырёх выборках осталось 9, 8, 8 и 8 неразрешённых ссылок. Установленный пакет не менялся.

В Army.galaxy функция libCCAI_gf_TechEarlyStudy допускает раннее исследование при 2–3 бойцах стоимостью от двух STRAT_RushWorth и не дешевле замеченного противника. Нужна готовая лаборатория, при срочной местной угрозе с воздуха ветка закрыта. Порог свободных минералов учитывает 100 и цену рабочего, это проверка перед выбором исследования, без гарантии остатка после оплаты. У Undead одни только условия стоимости армии привели к остановке роста на 6 бойцах в наземной ветке. [Проверка стоимости](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/hyperwar-input/study-check.json>) · [Порог с рабочим](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/hyperwar-input/worker-check.json>).

На установленном [Human](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/worth-Human.json>) исследование завершилось на 500-й секунде вместо 515-й, по 27 стрелков без изменения состава. [Nod, GDI, Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/worth-check.json>) совпали с серией limit во всех шести ветках. [197 тестов](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/worth-tests.log>) · [Набор для Runtime](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/worth-release/manifest.json>) · [Завершение партий](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/yard-release/worth-release/completion.json>).

## Итог на копии с 14 требованиями

[Production600](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/hyperwar-halls/base-check.json>) прошли 8/8, прямой ответ на GDIOrca 4/4. Слева наземная угроза, справа воздушная. На десятой минуте у всех две базы. До шестой минуты NightElf потерял одну секунду выпуска рабочих по снабжению, затем накопительный счётчик не вырос. У Undead вторая база появилась между восьмой и десятой минутами. Состав проверен при заданной угрозе после 240 с без сражения. Это не оценка экономического размена.

| Фракция | Бойцы | ПВО | Исследование, с | Остаток минералов и газа на 600 с |
|---|---:|---:|---:|---|
| Human | 55 / 57 | 22 / 29 | 372 / 375 | 120+152 / 315+52 |
| NightElf | 49 / 52 | 35 / 49 | 460 / 450 | 85+317 / 80+621 |
| Orc | 43 / 51 | 30 / 49 | 446 / 446 | 60+20 / 305+99 |
| Undead | 7 / 7 | 1 / 3 | 580 / 555 | 265+485 / 205+271 |

## Промежуточная серия с 12 требованиями до изменения Army

Владелец стенда crossover-library. Изменения на согласование владельцу crossover-warcraft. [Патч](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/hyperwar-input/hyperwar-requirements.patch>) · [Отпечатки](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/hyperwar-input/source.json>) · [Изменение зависимостей](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/hyperwar-input/comparison.json>) · [Каталог](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/hyperwar-input/facts.json>) · [Четыре пары WASM](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/hyperwar-input/base-check.json>).

Одна правка предложена для [RequirementData.xml](<C:/Apps/StarCraft II/Mods/crossover-warcraft/mods/Hyperwar-Versus-Vise-Data.SC2Mod/Base.SC2Data/GameData/RequirementData.xml>). Добавлены объявления CRequirement с Use на существующие одноимённые узлы CRequirementAnd без операндов. Они трактуются как отсутствие дополнительных условий в автономном стенде. Перед применением нужно подтвердить замысел по каждой команде и проверить работу в редакторе и игре. Установленный мод не изменялся. На копии из 154 файлов изменён только этот XML. git apply --check прошёл на исходном пакете.

Обновление очереди обнаружило изменение одного пакета в одном из 15 графов. В компараторе вызван probeMissingRequirements для исходного каталога и удалены только соответствующие записи missingRequirements из ожидаемого результата. Получено точное совпадение со всеми четырьмя экспортированными наборами, включая цены, требования, атаки и исследования. В самих восьми симуляциях использован экспорт копии без отключения требований. Для цели сравнения включён GDIOrca.

| Фракция | Добавлены требования | Осталось неразрешённых ссылок в выборке | Армия, земля / воздух | ПВО, земля / воздух | Исследование, с | Базы, 600 с |
|---|---|---:|---:|---:|---:|---:|
| Human | hfoo | 9 | 55 / 57 | 22 / 29 | 372 / 375 | 2 / 2 |
| NightElf | emow, eaom, earc | 9 | 34 / 32 | 27 / 30 | 400 / 400 | 1 / 1 |
| Orc | otrb, obar, ogru | 9 | 34 / 36 | 21 / 31 | 379 / 379 | 1 / 1 |
| Undead | unpl, uzig, usep, ugol, ugho | 8 | 7 / 6 | 1 / 2 | 580 / 645 | 2 / 2 |

У всех выросли количество и доля прямых ответов на GDIOrca. У Undead против воздуха с 480 по 540 с численность армии не выросла. Это отдельный незачёт вместе с поздним исследованием. Сведения о прохождении относятся только к копии. На установленных модах сохраняется [основной результат](SUPPLY_LIMIT.md).

## Повтор итогового варианта на копии

Исходный прогон в C:/Temp/crossover-library/hyperwar-halls. Для повтора подготовить свободную папку из команды ниже по [PROFILE_CONTACT](PROFILE_CONTACT.md). В runtime/Mods для crossover-warcraft создать настоящий каталог, внутри него настоящий mods, скопировать туда Hyperwar-Versus-Vise-Data.SC2Mod. Только assets и два остальных пакета из mods подключить как ссылки для чтения. Остальные корни и Versions подключить по прежней процедуре. Применить патч на 14 требований только в физической копии из её корня crossover-warcraft. Затем из tools/ai с переменными окружения из [YARD_RELEASE](YARD_RELEASE.md) выполнить следующие команды.

```powershell
$tmp='C:/Temp/crossover-library/hyperwar-halls-repeat'
$env:TEMP=$env:TMP=$tmp
$out=$tmp
$src='C:/Temp/crossover-library/contact/current.json'
node game/refresh-match-queue.mjs $src "$tmp/queue.json" "$tmp/runtime"
node game/build-tech-targets.mjs "$tmp/queue.json" "$out/facts.json" '--casc=C:/Apps/StarCraft II' --battle-facts --trace-requirements --race=Human --race=NightElf --race=Orc --race=Undead --race=GDI
$env:VISE_TRACE_PRODUCTION='1'
$races='Human','NightElf','Orc','Undead'
foreach($r in $races){
  & $tsx sim/runtime-map.ts --production-campaign "$out/facts.json" "$out/$r.json" "--race=$r"
}
$files=@($races|ForEach-Object {"$out/$_.json"})
node sim/production-checkpoints.mjs "$out/base-check.json" "--catalog=$out/facts.json" --target=GDIOrca --uniform @files
```
