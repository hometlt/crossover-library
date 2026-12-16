# Глоссарий и проверка боевых программ, 13.12.2026

Владелец crossover-library. [Каталог после исправления](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup/resolved.json>) · [Инвентаризация](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup/inventory-fixed.json>) · [Сводка по 21 фракции](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup/coverage.json>) · [Размены](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup/exchange.json>) · [182 теста](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup/tests-all.log>).

В каталоге 954 записи, включая структуры и штатные расы. Отбор по доступной команде атаки и маске целей без структур дал 325 кастомных типов и 36 штатных ориентиров. Сюда входят вооружённые рабочие. Заклинатели, особые формы, поддержка и другие юниты вне этого отбора требуют отдельной проверки. outsideControls обозначает выход за выборку, сам по себе не доказывает ошибку ссылки.

Первый экспорт units.json потерял массив строк GlossaryStrongArray при чтении. В resolved.json восстановлены ссылки из строк и индексированных записей. Контроль Prot/Adept точно совпал по шести ссылкам и AIEvaluateAlias. Старые файлы units.json и inventory.json нужны для проверки происхождения боевых программ. Сводка сравнила все данные за исключением glossary и потребовала равенства состава. Runtime проверял установленные моды отдельно от каталога кампании. Для двух пар со штатным Marine сопоставлены здоровье, броня, радиус, тип цели, атрибуты, оружие, период и дальность.

## Результаты

Оба списка заполнены у 116 типов, только один у UmojanMoira, TalDarimWarmistress, GrimGlider, Torrent и UmpireCraft, оба отсутствуют у 204. Нет повторов, ссылок на себя и пересечений внутри этих списков. Из 116 только у 45 все ссылки входят в 36 штатных ориентиров. Частично используются юниты своего мода, здания и отдельные формы. У 27 записей Тибериума AIEvaluateAlias равен Marine, в том числе у инженеров и командиров. Нельзя присваивать по этому полю общий боевой класс.

| Фракция | Типов | Оба списка | Собрано с оружием |
|---|---:|---:|---:|
| UED | 16 | 15 | 5 |
| UPLL | 18 | 4 | 6 |
| TerU | 16 | 13 | 5 |
| PrTD | 16 | 12 | 2 |
| ZHBR | 16 | 6 | 4 |
| Dragon | 13 | 11 | 3 |
| Keir | 15 | 0 | 0 |
| Gen | 15 | 13 | 2 |
| Xayi | 14 | 0 | 1 |
| Luxoria | 18 | 7 | 6 |
| Synd | 16 | 12 | 2 |
| Nod | 27 | 0 | 2 |
| GDI | 23 | 0 | 5 |
| Scrin | 14 | 0 | 3 |
| Human | 16 | 0 | 0 |
| NightElf | 14 | 0 | 0 |
| Orc | 18 | 0 | 0 |
| Undead | 14 | 0 | 0 |
| BWTe | 11 | 10 | 0 |
| BWPr | 9 | 8 | 0 |
| BWZe | 6 | 5 | 0 |

У 55 типов ошибку вернул этап Data, у 223 этап Runtime, для ScrinAnnihilator доступная атака не подтверждена. 46 собранных программ требуют проверки исполнения. Успешная сборка не гарантирует учёт способностей и всех эффектов. Для каждой строки проверять receipt.nodes[].notExecuted и behaviorsNotExecuted. Нулевой результат означает ограничение стенда.

## Передача владельцам

- [Hyperwar](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup/runtime-Human.json>) — 50 из 62 типов отвергнуты с Attributes names undeclared flags. Пример [Hamg](<C:/Apps/StarCraft II/Mods/crossover-warcraft/mods/Hyperwar-Versus-Vise-Data.SC2Mod/Base.SC2Data/GameData/UnitData.xml:1332>) объявляет ancient со значением 0. [Проверка Data](<C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/modules/data/services/uvd/unit-slice.ts:189>) проверяет все имена, включая выключенные. Сверить со схемой War3 и разрешением регистра. Встречаются sapper, mechanical, ancient и wall. Без подтверждения значения не отбрасывать. Для остальных 12 проверить публикацию CWeaponLegacy. Отдельное ограничение локального расчёта — отрицательная броня у 16 героев.
- [Тибериум](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup/tiberium.json>) — NodBike и NodScorpionTank требуют поддержки фильтров поиска, NodMantis требует throwRotationType. У [Orca](<C:/Apps/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/GDI/Aircraft/GDIOrca.xml:122>) ссылка ##id##CP поступает буквально, GDIOrcaRocketsCP объявлен на строке 163. Проверить подстановку в Data и полный цикл перезарядки. ScrinStormrider требует сравнения числа поведений RTSAirplaneCasterDocked.
- [Brood War](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup/runtime-BWTe.json>) — проверить неопубликованный MarineSCBWWeapon@Damage. [Synd](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup/runtime-Synd.json>) — у Griffon нет исполнения проверки числа поведений ValidateInterferenceMatrix. Код Runtime и моды не менялись.
- Для автора All Races подготовлен [патч](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup/raptor-carrier.patch>) только для [UPL_Vehicles.xml](<C:/Apps/StarCraft II/Mods/crossover-allraces/mods/UPL-Data.SC2Mod/Base.SC2Data/GameLotcData/UPL_Vehicles.xml:6668>) с каноническим регистром Carrier. git apply --check прошёл. Контрольный каталог и авторская папка ведут к одному файлу через junction. Перед записью сохранить старую версию контрольного входа и пересобрать манифест. Отдельно проверить ссылки на MarauderACGluescreenDummy у UEDUnitSpartan, SiegeTankSkinPreview у Tesla и RailCannonWalker, SJHyperion и SJFighter1 у SynoidCapitalShip. Из названия ссылки нельзя определить выгодность размена.

## Экономический результат

126 стационарных боёв под WASM с повтором из снимка, по три зерна и смена сторон на дистанциях 2, 4 и 5. Лимит 60 секунд. В каждом случае учитывались целые оплаченные партии. Метрика равна разности стоимости потерь Marine и Nod, делённой на исходный бюджет одной стороны. Остаток здоровья выживших, лечение и восстановление, движение и активные способности не оценивались.

- Десять NodMilitantRocket против восьми Marine при бюджете 400. На 2 и 4 потеряны все ракетчики без потерь Marine. На 5 потеряны восемь с каждой стороны, экономический перевес Nod 20%.
- Для 2, 4 и 6 NodAwakened при цене газа 1 минерал против 3, 6 и 9 Marine преимущество Nod от 67% до 100%. При цене газа 2 против 4, 8 и 12 Marine на дистанции 2 проигрыш Nod от 33% до 50%, на 5 преимущество 100%. На 4 в группе 6 против 12 все шесть запусков дошли до лимита и не засчитаны как победы. Кнопка Train8 имеет статус unconfirmed.
- В обеих парах знак результата меняется. До проверки движения, улучшений, поведения и стоимости восполнения не записывать эти пары в постоянные рекомендации. Оснований править цены или урон по данным боевым пробам нет.

## Повтор

В tools/ai использовать новый свободный каталог вывода внутри C:/Temp/crossover-library/matchup. Переменные phase и scope заданы в [рецепте](PRODUCTION_QUEUE.md). Путь к каталогу источника и ключи повторяют [экспорт](PRODUCTION_HUMAN.md).

```powershell
$w='C:/Temp/crossover-library/matchup/repeat'
New-Item -ItemType Directory -Path $w
$env:TEMP=$env:TMP=$w
$env:MULTIVERSE_KERNEL_WASM='C:/Projects/ModKit/multiverse/runtime/provider/dist/kernel.wasm'
$tsx='C:/Projects/ModKit/modkit-extensions-blizzard/starcraft2/node_modules/.bin/tsx.CMD'
$d='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/matchup'
$src='C:/MKTEMP/viseai-mcv-21/catalog-source.json'
node game/build-tech-targets.mjs $src "$w/resolved.json" '--casc=C:/Apps/StarCraft II' --battle-facts --trace-requirements --race=Terr --race=Prot --race=Zerg @scope
node sim/matchup-inventory.mjs "$w/resolved.json" "$w/inventory-fixed.json"
$catalog=Get-Content "$w/resolved.json" -Raw | ConvertFrom-Json -AsHashtable
$queue=Get-Content $src -Raw | ConvertFrom-Json -AsHashtable
$groups=$phase | Group-Object { $catalog['$catalog'].races[$_].packageGraphSha256 }
foreach($g in $groups){
  $target=Join-Path 'C:/Apps/StarCraft II/Mods' $queue.packageGraphs[$g.Name].roots[1].Substring(10)
  $races=@($g.Group)
  $id=$races[0]
  & $tsx sim/matchup-runtime.mts "$w/inventory-fixed.json" $target "$w/$id" "$w/runtime-$id.json" @races
}
node sim/matchup-coverage.mjs "$w/resolved.json" "$w/resolved.json" "$w/inventory-fixed.json" "$w/coverage.json" (Get-ChildItem "$w/runtime-*.json").FullName
node sim/matchup-coverage.mjs --exchange "$d/units.json" "$d/pairs" "$w/exchange.json" (Get-ChildItem "$d/Nod*.json","$d/split*.json").FullName
foreach($line in '2 3 1','2 4 2','4 6 1','4 8 2','6 9 1','6 12 2'){
  $a,$b,$gas=$line.Split(' ')
  & $tsx sim/matchup-exchange.mjs "$d/units.json" "$d/pairs/NodAwakened-Marine.json" "$w/run-$a-$b.json" $a $b $gas
}
& $tsx sim/matchup-exchange.mjs "$d/units.json" "$d/pairs/NodMilitantRocket-Marine.json" "$w/rocket.json" 10 8 1
```

Проверки состава и программ завершаются с кодом 1 при наличии открытых типов. Для восстановления пар из каталога указать Nod Terr --pair=NodMilitantRocket,Marine --pair=NodAwakened,Marine при запуске matchup-runtime.mts на tib-data.SC2Mod и использовать для боя тот же каталог, из которого составлена инвентаризация.
