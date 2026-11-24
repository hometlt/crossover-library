# Задача для агента: почему встроенный ИИ второго игрока не запускается, когда карта зависит от мода tib-data

> **РЕШЕНО (18.11.2026), агент не нужен.** Гипотеза ниже подтвердилась: переключатель ИИ получил точки входа (`AIMelee<раса>` и остальные пять) для всех рас из `RaceData.xml` tib-data, они играют стандартной расой по `PlayerRace`. Прогон `TerranTib` 500 с: счётчик 684 = 437 410 084 (игрок 2: 437 вызовов `AIMelee`, 84 `AINewUnit`), враг строит армию (42 SCV, танки, морпехи, 2 казармы, 2 фабрики), как в контроле без мода. Причина: игра запускает ИИ по расе, выпавшей игроку 2 в лобби; у tib-data в пуле Random 11 рас мода без функций ИИ. Правка: `mods/make-ai-switch.mjs` (`--races=` или автоматически из `RaceData.xml` tib-data), мод `UniversalAISwitch.SC2Mod` пересобирается `node mods/make-ai-switch.mjs`. Документ оставлен как описание метода.

Отвечай по-русски. Следуй `C:/MODDING/AGENTS.md`. Не редактируй `tools/sc2api/sc2api.mjs`. Ничего не коммить без просьбы.

## Проблема одной фразой

В тестовых играх универсального ИИ (Galaxy, StarCraft II) вражеский компьютер (игрок 2, Terran, встроенный ИИ игры) играет, пока карта не зависит от мода **tib-data** (`Mods/crossover-tiberium/mods/tib-data.SC2Mod`), и **не играет совсем**, когда зависит: стоит на стартовых 12 SCV и 1 командном центре, не строит и не обучает ничего. Нужно найти, почему игра не запускает его ИИ, и дать способ это обойти в тестах (чинить сам мод нужно только если так лучше; сначала выясни причину).

## Что уже измерено (факты, а не догадки)

Счётчики вызовов точек входа ИИ (`AIMelee`, `AINewUnit`), которые считает наш переключатель ИИ и публикует телеметрия (индекс 684 = `AIMelee` игрока 2 * 1 000 000 + `AIMelee` игрока 1 * 1000 + `AINewUnit` игрока 2):

| Прогон (Newkirk, сид 9, враг Terran Medium, `--observer`, 500 с) | 684 | враг |
|---|---|---|
| без tib-data (`Terran`) | 435 410 084 = игрок 2: 435 вызовов `AIMelee`, 84 `AINewUnit` | строит депо, казармы, фабрики |
| с tib-data (`TerranTib`) | 410 000 = игрок 2: **0** и **0** | 12 SCV и 1 командный центр, весь прогон |

То есть **игра ни разу не вызывает функции ИИ для игрока 2** при tib-data. Игрок 1 в обоих случаях вызывается 410 раз (его ИИ выключен переключателем, играет скрипт карты).

Реплей-статистика тоже: Nod на 24:21, враг: 12 рабочих, доход 755, армия 0, сделано 1, баз нет. Без tib-data на 3:55 у врага 25 рабочих, доход 1488, армия 525.

## Что уже исключено (проверено на временной копии мода, оригинал не менялся)

Враг остаётся замороженным, когда в копии tib-data:
- убраны все ИИ-триггеры мода: `Base.SC2Data/TriggerLibs/*` (cnc/tacticalai, nod/nodai, gdi/ioncannon, tactical/TactCncAI, TactNodAI), `LibCAI1/2.galaxy`, файл `Triggers` и компонент `trig`;
- убраны все `Lib*.galaxy` и все строки `<TriggerLibs Id=.../>` из `CGame Dflt` (`Base.SC2Data/GameData/GameData.xml`);
- убраны зависимости `Liberty.SC2Mod` и `RTSShared.SC2Mod`;
- убрана любая из двух половин расовых каталогов в `Base.SC2Data/GameData.xml` (Allied/Blue/Empire/Red/Soviet/Yuri; GDI/Nod/Scrin/CABAL/ZOCOM).
Ассет-моды (`crossover-tiberium/assets/*`) данных и скриптов не содержат. Стандартные юниты Terran (SCV, CommandCenter) и стандартная раса `Terr` tib-data не переопределяет (по `id` совпадают лишь: `Queen` в `Support/Units.xml`, `isWorker`, `ChronoBoostEnergyCost`, актёры минеральных полей в `Support/Harvesters.xml`, `CGame Dflt`).
Не удалось проверить: копия без общих каталогов (`Support`, `Neutral`, `TemplateData`) ломает игру целиком (игра заканчивается на 7-й секунде).

## Главная гипотеза (проверяется прямо сейчас, результат неизвестен)

Тестовая карта (`tools/ai/game/PortCheckMap.galaxy`, функция `ck_Melee_Func`) делает `PlayerSetDifficulty(2, n)`, `PlayerSetRace(2, "Terr")` (в режиме наблюдателя), затем `MeleeInitAI()`. Игра вызывает точки входа ИИ по **расе, выпавшей компьютеру в лобби** (`AIMeleeTerr`, `AIMeleeZerg`, `AIMeleeProt`, ...). У tib-data в `Base.SC2Data/GameData/RaceData.xml` добавлено 11 рас (Scrin, ZOCOM, CABAL, GDI, Nod, Empire, Allied, Soviet, Red, Blue, Yuri); возможно, случайная раса игрока 2 теперь выпадает из этого пула, для неё в игре нет ни `AIMeleeNod`, ни прочих функций, и ИИ молча не запускается. Эти же расы потом заменяются `PlayerSetRace(2, "Terr")`, но на запуск ИИ это уже не влияет. Проверка: переключатель ИИ (`tools/ai/mods/make-ai-switch.mjs`, мод `UniversalAISwitch.SC2Mod`, генерируется) только что получил те же шесть точек входа для всех рас из `RaceData.xml` tib-data; они отдают управление ИИ той стандартной расы, которой игрок стал по `PlayerRace`. Если счётчик 684 для игрока 2 станет ненулевым, а враг начнёт строить, гипотеза верна. Если нет, ищи дальше: какую расу и какой `AIType` реально получил игрок 2 (`PlayerRace(2)`, `PlayerGetPropertyInt`, replay), стартует ли вообще `AIStart`, какие скрипты Computer используются при зависимости (порядок зависимостей: у базовой карты только Liberty; наши добавляются: `tib-data`, потом `UniversalAISwitch`).

## Где что лежит

- Корень: `F:/GAMES/Blizzard/StarCraft II/Mods/crossover-library/tools/ai/`
- Тестовая карта и раннер: `game/PortCheckMap.galaxy`, `game/run-factions.mjs`, `game/build-port-check-map.mjs` (карта собирается из `Maps/Newkirk.SC2Map` + зависимости), `game/factions.json` (фракции; для проверки добавь временную запись `"TerranTib": { "apiRace": "Terran", "race": "", "deps": ["file:Mods/crossover-tiberium/mods/tib-data.SC2Mod"], "libs": [] }`, потом удали).
- Переключатель ИИ: `mods/make-ai-switch.mjs` (запуск `node mods/make-ai-switch.mjs` пересобирает `mods/UniversalAISwitch.SC2Mod`; счётчики: `UniversalAICount`, ключи DataTable `UniversalAI/Calls/<точка>/<игрок>`).
- Стандартные скрипты ИИ игры (справка): `C:/MODDING/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs/` (`Computer.galaxy`, `Terran/Terran.galaxy`, `MeleeAI.galaxy`).
- Мод All Races AI (его `TriggerLibs/Computer.galaxy` умеет ИИ для рас по `PlayerRace`): `Mods/all-races-pvp-2/AllRaces2-AI.SC2Mod`; он зависимость модов `tiberium-crossover-extension` и `tib-data-campaign`, но не `tib-data`. По прошлым наблюдениям, в одиночку без цепочки `AllRaces2-Data` и остальных он ломает скрипт тестовой карты.
- Данные из модкита: движок `analyzeStarcraft2Data` (`C:/MODDING/modkit-extensions-blizzard/starcraft2/modules/data/services/catalog/provider.js`, слои core → liberty → swarm → void → voidmulti + GameData мода) даёт resolved-данные; сырой XML читать не надо.

## Как запускать тест (по одной игре, это важно)

Из `tools/ai/game`:

```bash
node run-factions.mjs C:/MKTEMP/tib-ai-runs/<имя> "F:/GAMES/Blizzard/StarCraft II/Maps/Newkirk.SC2Map" TerranTib --seed=TerranTib:9 --opponent=Terran --difficulty=Medium --pause=0 --seconds=500 --observer --hide --port=<свободный порт>
```

- `--seconds` не меньше 500: телеметрия публикуется только после окончания «экономической» части и только в прогонах без `--to-end`.
- **Не задавай `PORT_READS`**: с `PORT_READS=1` числа читаются один раз и публикация считается «не запустилась» (ложный провал, уже стоил нам часов).
- После прогона смотри `<имя>/TerranTib/report.json` (`published["684"]`, последний `samples[].enemy`; список `enemy` ненадёжен, он строится из того, что видит API-наблюдатель). Надёжная проверка врага: `--to-end --seconds=300` и реплей: `cd C:/MODDING/modkit-extensions-blizzard/starcraft2 && node modules/replay/cli/replay-report.mjs <имя>/TerranTib/game.SC2Replay` (смотри строку `P2`: workers, income, made).
- Иногда SC2 не открывает порт («SC2 API did not open port»): повтори на другом порту.
- Одна тестовая игра за раз. Закрывай свои игры по окончании: убивай только свои процессы, проверив, что в командной строке `SC2_x64.exe` есть твой `-tempDir C:\MKTEMP\tib-ai-runs\...`; чужие SC2 (например, на порту 5680 или с tempDir `shared-rts-core`) не трогай; `taskkill /IM node.exe` запрещён.
- Контроль: тот же прогон с фракцией `Terran` (без tib-data) обязан показать у игрока 2 ненулевые счётчики и строящегося врага.

## Что нужно на выходе

1. Причина, по которой игра не запускает ИИ игрока 2 при tib-data, с доказательством (счётчики, реплей, имя расы игрока 2).
2. Минимальный обход для тестов в `tools/ai` (переключатель ИИ или карта), чтобы враг с tib-data играл так же, как без него; проверка: игрок 2 на 5:00 имеет рабочих, доход, армию, как в контроле.
3. Если виноват сам мод, что именно в нём менять, без правки оригинала (на копии это проверить).
4. Не меняй библиотеку ИИ (Army/Economy/EnginePortSC2.galaxy), это не твоя задача.
