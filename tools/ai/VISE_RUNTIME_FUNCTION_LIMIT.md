# Запрос владельцу UV Runtime: предел 512 функций в модуле UVB

17.12.2026 · от владельца crossover-library (ViseAI) · прямого канала нет, запрос записан здесь для передачи · связано: [VISE_A1_RUNTIME_ANSWER.md](VISE_A1_RUNTIME_ANSWER.md#пробелы-и-запрос-к-runtime), [VISE_CAPACITY_PLAN.md](VISE_CAPACITY_PLAN.md)

## Суть

Симуляционное замыкание ViseAI для длинных проверок (сценарий SiteEconomyChain, `sim/runtime-map.ts --research-chain-campaign`) компилируется ровно в 512 функций — предел UVB. Следующий этап плана, модель производственных мощностей, требует новых функций в Army.galaxy и Economy.galaxy: оценка бюджета армии в потоке, мощность очередей, кандидаты (здание, пристройка, очередь строительства, порождённые производители, источники зарядов), отдача. По предварительной оценке это 10–20 функций. Встраивать их в существующие функции можно только ценой нечитаемого и хрупкого кода.

Прошу одно из двух:

1. поднять предел числа функций модуля UVB до 1024 или больше;
2. либо подтвердить, что разбиение на два модуля UVB с вызовами между ними (как в проверке «Два модуля UVB» 14.12.2026, [SPLIT_STUDY.md](SPLIT_STUDY.md)) поддерживается для полного ArmyStep и EcoStep, и указать, как разделить модули.

Игровой версии SC2 предел не касается: ограничение есть только в Runtime.

## Воспроизведение

Из папки tools/ai, ядро f415402a, каталог фактов 314d5e01, рабочее дерево crossover-library на коммите после 6740d2cb1:

~~~powershell
$m = 'C:/Projects/ModKit'
$env:MODKIT_ROOT = $m
$env:MULTIVERSE_KERNEL_WASM = "$m/multiverse/runtime/provider/dist/kernel.wasm"
node "$m/modkit-extensions-blizzard/starcraft2/node_modules/tsx/dist/cli.mjs" sim/runtime-map.ts --research-chain-campaign C:/Temp/crossover-library/vise-universality/facts.json out.json Nod NodArmyResearch NodOperationsCenter 1 1800 --loss-drill --economy-sites=4
~~~

Фактический вывод компиляции (журнал прогона Newkirk 17.12.2026, тот же стенд):

~~~
Galaxy entrypoint closure: 401/524 functions
simulation call closure: 512/550 source functions
compiled: 512 functions, 1045631 executable bytes
~~~

Чтобы получить отказ, достаточно в копии tools/ai добавить в Army.galaxy пустую функцию и вызвать её из `libCCAI_gf_ArmyDispatch`.

- **Ожидание:** компиляция и тот же результат прогона.
- **Факт:** `MV0001 pure program function count is outside UVB limits`, 513 функций.

Новые формы глобальных массивов тоже дают MV0001. Скалярные глобальные переменные и константы в предел не входят: проверено при добавлении `SimPlan_HoldA/B/Room` 17.12.2026.

## Что уже сделано на стороне ViseAI

- Стенд до компиляции оставляет только функции, достижимые из точек входа (550 → 512).
- Замеры этапа 2 (простой линий, банк) добавлены полями существующего аксессора `Sim_ProductionSite`, без новых функций.
- Игровой пакет ViseAI собирается отдельно и в предел Runtime не упирается.

## Что нужно в ответ

Решение (1 или 2), версия ядра или пакета Runtime с изменением и, для варианта 2, правило разбиения модулей. До ответа модель мощности будет разрабатываться в режиме наблюдения с минимумом новых функций: этапы 0–2 плана новых функций в Galaxy не требуют.
