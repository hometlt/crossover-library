# AllRaces2 Extension

Исходник `../../mods/AllRaces2-Extension.SC2Mod/` содержит шаблон лобби
и игровые триггеры. Сборщик читает каталог рас в цепочке модификации и генерирует
варианты выбора, строки, preload и триггеры в расширении.
Релизная конфигурация встраивает `AllRaces-PvP2-Integrated-Data.SC2Mod`, который собирает
[`crossover-allraces`](../../../crossover-allraces/README.md) из исходников фракций,
SC Evo и AllRaces2-AI.

Из корня `crossover-library` (PowerShell):

```powershell
$env:CROSSOVER_LIBRARY_WORK = 'C:/Temp/crossover-library/pvp2-release'
node tools/build-allraces-extension.mjs
```

Результат: `dist/AllRaces2-Extension.SC2Mod`, свежий MPQ со сжатием zlib, и
`dist/AllRaces2-Extension.SC2Mod.build.json`. Исходник при сборке не меняется.
Рабочий каталог должен существовать; без переменной используется системный TEMP.
Modkit по умолчанию берётся из `C:/MODDING/modkit-extensions-blizzard`, другой
корень задаётся через `MODKIT_BLIZZARD_ROOT`.

Для комплекта PvP 2 со всеми игровыми данными в расширении сначала
соберите промежуточный Data профилем `--pvp2-integrated`. Затем из
`crossover-library` выполните:

```powershell
node --max-old-space-size=12288 tools/build-allraces-extension.mjs --data ../crossover-allraces/dist/AllRaces-PvP2-Integrated-Data.SC2Mod --embed-data --output dist/AllRaces2-Extension-PvP2-Integrated.SC2Mod
```

Сборщик объединяет Data с расширением и переносит общие бинарные ресурсы
в `dist/RTSShared-PvP2-Assets.SC2Mod`. Расширение подключает этот архив и
четыре пакета ресурсов фракций. Промежуточный Data используется при сборке.

Сборка только стандартных рас:

```powershell
node tools/build-allraces-extension.mjs --config tools/extension/vanilla.json --output dist/Vanilla-Extension.SC2Mod
```

Чтобы собрать расширение для другого мода данных, передайте путь внутри
`Mods` установленной игры:

```powershell
node tools/build-allraces-extension.mjs --data ../MyMod.SC2Mod --output dist/MyMod-Extension.SC2Mod
```

В режиме `discoverRaces` в выбор попадают расы с `Selectable=1`.
Если флаг отсутствует, учитывается наличие начального юнита. Сборщик использует авторские расы
из цепочки и три стандартные расы, доступные в каталоге.
Название берётся из строк мода данных с переходом на enUS, а иконка —
из доступного файлового поля расы. Имена, иконки и настройки конкретной
расы можно переопределить в массиве `raceOverrides`:

```json
{
  "id": "CatalogRaceID",
  "value": 20,
  "icon": "Assets\\Textures\\race-icon.dds",
  "names": {"enUS": "Race name", "ruRU": "Название расы"}
}
```

`id` должен совпадать с `CRace` в подключённых данных. Значения 1 и 17
атрибута 16 оставлены для Default и Random. Сборщик сохраняет настроенные ID
и назначает стабильные значения по ID каталога новым расам. При коллизии
задайте свободное значение в `raceOverrides`. Ассеты подключаются через
зависимости мода данных. Конфигурации с явным списком `races` продолжают
поддерживать фиксированный состав.
Сборка добавляет значение лобби, строки, иконку, прямой и случайный выбор,
а также preload расы. `random: false` исключает расу из случайного выбора;
в старой конфигурации Luxoria не входила в этот список, это сохранено.
`startingWorkers` необязателен и меняет только Count стартового рабочего в
RaceData. `additionalRacePatches` сохраняет прежние патчи рас вне селектора.

`ued-ai.json` сохраняет прежний контроллер UED, подключается только при наличии
UED в списке. `offline-test.json` сохраняет прежние назначения рас игрокам в
офлайн-тесте и вызов SetAIType. Подключайте его только в тестовой конфигурации.
Релизная конфигурация добавляет Luxoria с ID 19 и выпускает таблицы для 13
локалей. Ключи без локального текста заполняются из английского, а счётчики
добавленных строк сохраняются в отчёте сборки.
GUI-триггеры правятся в исходном `Triggers`; Galaxy и заголовок генерируются
штатным конвертером Modkit при сборке. Не правьте сгенерированный Galaxy отдельно.

Сборка проверяет цепочку зависимостей через ContentSources, согласованность
DocumentInfo/DocumentHeader, сохранение триггеров после записи, диагностику
Galaxy и неизменность исходника. Упаковщик повторно читает все записи MPQ и
сравнивает байты. Полный результат диагностики записан в build.json; это не
подтверждает игровой запуск или работу лобби в Battle.net.

Ограничения текущей проверки Modkit: у исходного кода используется
`PlayerOptionOverride`, для которого в загруженных штатных объявлениях нет
сигнатуры; это сохраняется в диагностике. Исходные девять ссылок `Label`
(метки оформления категорий/действий редактора) не поддерживаются семантическим
писателем Triggers. Иерархия, имена и исполняемый код проверяются отдельно;
полный оригинал до переноса сохранён в журнале переноса с SHA-256.

Локальный потребитель готовой AllRaces-конфигурации должен ссылаться на
`file:Mods/crossover-library/dist/AllRaces2-Extension.SC2Mod`.
`mods/AllRaces2-Extension.SC2Mod` — нейтральный редактируемый исходник.
Публикация этой командой не выполняется.

При переносе также исправлены локальные ссылки девяти зависимостей
`all-races-pvp-2/AllRaces2-Data.SC2Mod`: отсутствовавший каталог
`all-races-factions-data` заменён действующими пакетами `crossover-allraces/mods`
и `crossover-broodwar/mods/scevo-multi.SC2Mod`. Все `bnet:`-части сохранены,
содержимое каталогов Data не редактировалось. Метаданные до правки сохранены
в журнале `E:/MKTEMP/allraces-common-20261122/extension-generic/data-dependency-repair.json`.
