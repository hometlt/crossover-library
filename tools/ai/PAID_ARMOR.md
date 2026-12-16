# Оплаченное исследование брони в UV Runtime

14.12.2026. Владелец отчётов crossover-library. В шести независимых сценариях WASM использованы свежие данные трёх установленных фракций. Проверено 73 из 98 пар «улучшение первого уровня и получатель». Все 17 418 вызовов ядра воспроизвелись в Chrome с теми же результатами. [13 тестов технологии](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/paid-armor/tests.log>).

| Исследование и отчёт | Проверено | Вызовы |
|---|---:|---:|
| [NodInfantryArmorsLevel1](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/paid-armor/NodInfantryArmorsLevel1.json>) | 11/12 | 2875 |
| [NodVehiclesArmorsLevel1](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/paid-armor/NodVehiclesArmorsLevel1.json>) | 16/20 | 2995 |
| [GDIInfantryArmorsLevel1](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/paid-armor/GDIInfantryArmorsLevel1.json>) | 9/9 | 2827 |
| [GDIVehiclesArmorsLevel1](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/paid-armor/GDIVehiclesArmorsLevel1.json>) | 20/28 | 3091 |
| [ScrinLightArmorsLevel1](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/paid-armor/ScrinLightArmorsLevel1.json>) | 7/9 | 2779 |
| [ScrinHeavyArmorsLevel1](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/paid-armor/ScrinHeavyArmorsLevel1.json>) | 10/20 | 2851 |

Каждая команда списала 100 минералов и 100 газа из 200 и 200 один раз. Повторный заказ отклонён при занятости и после завершения. На 2559-м такте технология ещё закрыта. На 2560-м (160 с) попадание по первой цели уже учитывает +1 к броне. При уничтожении лаборатории за такт до конца технология остаётся закрытой, возврата ресурсов нет. Для каждого получателя сравниваются попадания в очереди, после завершения и у второго игрока. Проверен также юнит вне списка. У NodFanatic повтор ID не удваивает эффект, урон 6 → 5.

Каталог передаёт lifeArmorBonus при единственном аддитивном шаблоне LifeArmor (Nod, GDI) либо полном совпадении явных однотипных прибавок с получателями (Scrin). Повторное перечисление цели в интерфейсе устраняет существующий сборщик. Уровень и значок исключены. Для 20 целей отсутствует battle в этой выборке, ещё пять целей Scrin со щитами исключены. Их ID приведены в excluded. Это ограничение покрытия, не заключение о балансе.

Сценарий подаёт готовую команду на вход очереди и применяет контрольное попадание на 6 единиц из стандартной фикстуры. Выбор ИИ, доступность кнопки по ходу партии, реальные атаки этих юнитов и совпадение с SC2 требуют отдельных проверок. В amphionCombatProgram бонус активируется при передаче studies и таблиц определений. Полный prepare-amphion-combat-host пока их не передаёт. Далее связать выбор Galaxy с этой очередью в игровом хосте и сравнить с контролем S168.

## Повтор в PowerShell

Из crossover-library/tools/ai при доступной установке contact/runtime. Временные папки владельцев указаны ниже. Каждый JSON содержит SHA-256 входа, ядра и UVB.

```powershell
$env:MODKIT_ROOT='C:/Projects/ModKit'
$w='C:/Temp/crossover-library/paid-armor'
New-Item -ItemType Directory -Force $w|Out-Null
$env:TEMP=$env:TMP=$w

node game/refresh-match-queue.mjs C:/Projects/ModKit/.temp/Owners/crossover-library/retained/contact/source-queue/current.json "$w/installed.json" C:/Temp/crossover-library/contact/runtime *> "$w/installed-refresh.log"; if($LASTEXITCODE){ Get-Content "$w/installed-refresh.log" -Tail 9; exit 1 }
node game/build-tech-targets.mjs "$w/installed.json" "$w/final.json" "--casc=C:/Apps/StarCraft II" --battle-facts --trace-requirements --race=Nod --race=GDI --race=Scrin --profile-fixture=GDI --profile-fixture=Scrin --profile-fixture=Nod --landing-effect=RTS@LandFinalize
if ($LASTEXITCODE) { throw 'catalog' }
node --import file:///C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/types.mjs --test sim/test-technology.mjs
Set-Location C:/Projects/ModKit
$w='C:/Temp/multiverse/paid-armor'
New-Item -ItemType Directory -Force $w|Out-Null
$env:TMP=$env:TEMP=$w
$env:MULTIVERSE_KERNEL_WASM='C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm'
Set-Location multiverse
$env:MULTIVERSE_BROWSER_EXECUTABLE='C:/Program Files/Google/Chrome/Application/chrome.exe'
node runtime/tools/check-amphion-paid-armor.mjs C:/Temp/crossover-library/paid-armor/final.json Nod NodInfantryArmorsLevel1 NodAvatar > "$w/NodInfantryArmorsLevel1.json"
if($LASTEXITCODE){throw 'paid armor'}
node runtime/tools/check-amphion-paid-armor.mjs C:/Temp/crossover-library/paid-armor/final.json Nod NodVehiclesArmorsLevel1 NodMilitant > "$w/NodVehiclesArmorsLevel1.json"
if($LASTEXITCODE){throw 'paid armor'}
node runtime/tools/check-amphion-paid-armor.mjs C:/Temp/crossover-library/paid-armor/final.json GDI GDIInfantryArmorsLevel1 GDIAPC > "$w/GDIInfantryArmorsLevel1.json"
if($LASTEXITCODE){throw 'paid armor'}
node runtime/tools/check-amphion-paid-armor.mjs C:/Temp/crossover-library/paid-armor/final.json GDI GDIVehiclesArmorsLevel1 GDIRifleman > "$w/GDIVehiclesArmorsLevel1.json"
if($LASTEXITCODE){throw 'paid armor'}
node runtime/tools/check-amphion-paid-armor.mjs C:/Temp/crossover-library/paid-armor/final.json Scrin ScrinLightArmorsLevel1 ScrinDevourer > "$w/ScrinLightArmorsLevel1.json"
if($LASTEXITCODE){throw 'paid armor'}
node runtime/tools/check-amphion-paid-armor.mjs C:/Temp/crossover-library/paid-armor/final.json Scrin ScrinHeavyArmorsLevel1 ScrinDisintegrator > "$w/ScrinHeavyArmorsLevel1.json"
if($LASTEXITCODE){throw 'paid armor'}

```
