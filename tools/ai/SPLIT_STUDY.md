# Исследование в melee и применение в combat

14.12.2026. Владелец отчётов crossover-library. [Сценарий](sim/check-amphion-live-conditions.mts) с --combat проверяет порядок исполнения Amphion в тестовом мире Runtime с двумя модулями UVB. Работают Galaxy TechSpend, очереди и бой. В этом тесте здания и банк уже выданы, используются три конкурирующие команды и фиксированное попадание на 6. Самостоятельное строительство, полноценная карта и матч против Hard остаются открытыми.

| Фракция и отчёт | Проверки | Получатели | Вызовы в Chrome |
|---|---:|---:|---:|
| [Xayid](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/split-study/Xayiforms.json>) | 77 | 7/7 | 38 037 |
| [Zerg](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/split-study/Zergforms.json>) | 80 | 8/8 | 38 058 |

При потере здания после первого уровня атаки TechSpend сам переключается на броню. Модуль Galaxy завершает её в world.tick-ended. На такте завершения удар по Assailant ещё наносит 6, на следующем 5. Для Corruptor получено 4 и 3. Бонус активен только у владельца. В боевом модуле нет второй очереди. Это отличается от изолированного теста, который завершает исследование перед боем внутри одного модуля. Порядок событий SC2 в этом опыте не измерялся.

ZergFlyerArmorsLevel1 имеет шесть записей для интерфейса и восемь эффектов LifeArmor, включая BroodLordCocoon и OverlordCocoon. Экспорт сохраняет отдельные фактические цели при уникальных явных прибавках, покрывающих весь список интерфейса. [Отрицательный контроль](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/split-study/Zergnegative.log>) отклоняет вход без бонуса. [Тесты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/split-study/tech.log>) и [проверка неизменности производственных списков](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/split-study/roster.log>). Дополнительные формы экспортированы отдельно в armorForms.

## Повтор изолированных исследований

Шесть заказов из [первой проверки](PAID_ARMOR.md) после общего выделения тестового среза на прежнем входе дали побайтно те же результаты. С дополнительными формами проверены 92/98 пар вместо 73/98. В этих шести случаях приказ задан тестом, при этом оплата, очередь и эффекты исполняются в WASM.

- [NodInfantryArmorsLevel1](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/split-study/NodInfantryArmorsLevel1.json>) — 12/12
- [NodVehiclesArmorsLevel1](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/split-study/NodVehiclesArmorsLevel1.json>) — 20/20
- [GDIInfantryArmorsLevel1](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/split-study/GDIInfantryArmorsLevel1.json>) — 9/9
- [GDIVehiclesArmorsLevel1](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/split-study/GDIVehiclesArmorsLevel1.json>) — 28/28
- [ScrinLightArmorsLevel1](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/split-study/ScrinLightArmorsLevel1.json>) — 9/9
- [ScrinHeavyArmorsLevel1](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/split-study/ScrinHeavyArmorsLevel1.json>) — 14/20

Не засчитаны шесть целей Scrin со щитами, перечисленные в excluded. Попадание по форме проверяет только изменение урона, доступность самой формы для атаки в игре проверяется отдельно. Суммарно восемь прогонов дали 93 969 вызовов ядра с совпадением в Chrome.

## Повтор в PowerShell

Из tools/ai. Для восстановления installed.json использовать команду refresh-match-queue из [PAID_ARMOR.md](PAID_ARMOR.md). Предварительно освободить каталог вывода по правилам рабочей области.

```powershell
$ai=(Get-Location).Path
$env:MODKIT_ROOT='C:/Projects/ModKit'
$env:MULTIVERSE_KERNEL_WASM='C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm'
$loader='file:///C:/Projects/ModKit/.temp/Owners/crossover-library/retained/flight-orders/types.mjs'
$w='C:/Temp/crossover-library/split-study'
New-Item -ItemType Directory -Force $w|Out-Null
$env:TEMP=$env:TMP=$w
$mk=$env:MODKIT_ROOT
$data="$mk/.temp/Owners/crossover-library/retained"
$env:MULTIVERSE_BROWSER_EXECUTABLE='C:/Program Files/Google/Chrome/Application/chrome.exe'
node game/build-tech-targets.mjs "C:/Temp/crossover-library/paid-armor/installed.json" "$w/forms.json" "--casc=C:/Apps/StarCraft II" --battle-facts --trace-requirements --race=Nod --race=GDI --race=Scrin --profile-fixture=Nod --profile-fixture=GDI --profile-fixture=Scrin --landing-effect=RTS@LandFinalize --race=Xayi --race=Zerg
if ($LASTEXITCODE) {throw 'catalog'}
foreach ($race in 'Xayi','Zerg'){
 node --import $loader sim/check-amphion-live-conditions.mts $mk "$data/amphion-tech-aliases/catalog.json" $env:MULTIVERSE_KERNEL_WASM "$w/$($race)forms.json" $ai "$w/forms.json" $race --combat
 if ($LASTEXITCODE) {throw $race}
}
Set-Location $mk
$w='C:/Temp/multiverse/split-study/forms'
New-Item -ItemType Directory -Force $w|Out-Null
$env:TMP=$env:TEMP=$w
$env:MULTIVERSE_KERNEL_WASM='C:/Projects/ModKit/.temp/Owners/multiverse/retained/vise-catalog-wasm/multiverse_runtime_kernel.wasm'
Set-Location multiverse
$env:MULTIVERSE_BROWSER_EXECUTABLE='C:/Program Files/Google/Chrome/Application/chrome.exe'
node runtime/tools/check-amphion-paid-armor.mjs C:/Temp/crossover-library/split-study/forms.json Nod NodInfantryArmorsLevel1 NodAvatar > "$w/NodInfantryArmorsLevel1.json"
if($LASTEXITCODE){throw 'armor'}
node runtime/tools/check-amphion-paid-armor.mjs C:/Temp/crossover-library/split-study/forms.json Nod NodVehiclesArmorsLevel1 NodMilitant > "$w/NodVehiclesArmorsLevel1.json"
if($LASTEXITCODE){throw 'armor'}
node runtime/tools/check-amphion-paid-armor.mjs C:/Temp/crossover-library/split-study/forms.json GDI GDIInfantryArmorsLevel1 GDIAPC > "$w/GDIInfantryArmorsLevel1.json"
if($LASTEXITCODE){throw 'armor'}
node runtime/tools/check-amphion-paid-armor.mjs C:/Temp/crossover-library/split-study/forms.json GDI GDIVehiclesArmorsLevel1 GDIRifleman > "$w/GDIVehiclesArmorsLevel1.json"
if($LASTEXITCODE){throw 'armor'}
node runtime/tools/check-amphion-paid-armor.mjs C:/Temp/crossover-library/split-study/forms.json Scrin ScrinLightArmorsLevel1 ScrinDevourer > "$w/ScrinLightArmorsLevel1.json"
if($LASTEXITCODE){throw 'armor'}
node runtime/tools/check-amphion-paid-armor.mjs C:/Temp/crossover-library/split-study/forms.json Scrin ScrinHeavyArmorsLevel1 ScrinDisintegrator > "$w/ScrinHeavyArmorsLevel1.json"
if($LASTEXITCODE){throw 'armor'}

```
