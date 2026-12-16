# Резерв газа и доступные атаки, 13.12.2026

Владелец crossover-library. Две базы с недавней добычей газа могут запланировать лабораторию до накопления 100 газа. За последние 35 секунд строительства можно придержать газ под доступное исследование. Срок резерва 6 секунд, при следующем решении условия проверяются заново. Отдельно проверять срочную оборону и первый ответ на авиацию.

## Проверка ответа на конкретную цель

**Последний результат — [4 из 6 пар](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/direct-commands.json>).** [Полный экспорт](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/commands.json>) добавил проверку наличия команды атаки. После projectProduction и исключения самого поля attackCommand данные остальных пяти фракций совпали с использованными ранее. Повторно исполнена только [пара Synd](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/commands-Synd.json>). В ней больше нет Buoy в роли обычного бойца. ИИ самостоятельно заказал три SynoidGriffon против нуля в контроле. Снабжение в воздушной ветке 63/78, 98/102, 150/166. Исследование завершено на 450 / 475 с.

У SynoidGriffon атака Synoifbiobattery ведёт в CEffectSwitch AR2_Synoid@GriffonVerifiyInterenceMatric, который пока не поддержан в модели урона. Источник — Synoid-Data.SC2Mod/Base.SC2Data/GameData/EffectData.xml, строки 32–36. Следующий шаг — проверить обе ветки с AR2_Synoid@ValidateInterferenceMatrix и без него. Для альтернативы UmpireCraft требуется SuperHangar на самом производителе, а его морф длится 50 с и требует пространственного валидатора BREitherOr. Это ограничения стенда, дефект мода не доказан.

Для последней сводки в команде ниже заменить первый вход active-Synd.json на commands-Synd.json, добавить аргумент "--catalog=$pr/commands.json" и использовать новое имя результата. Для всех повторов задать TMP и TEMP в C:/Temp/crossover-library/production-study.

[Сравнение после раскрытия условий](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/direct-six.json>) собрано из трёх экспортов. У Dragon взят loadouts.json, у Human и Synd planes.json, у остальных start.json. Здесь ещё не применялось исключение записей без команды атаки. Во всех 12 мирах баланс сходится, число готовых бойцов растёт на каждом минутном срезе с 360 по 600 с. Снабжение указано для воздушной ветки. ПВО считается по новым бойцам с прямым уроном после сигнала.

| Фракция | ПВО земля → воздух | Исследование земля / воздух, с | Снабжение 6, 8, 10 мин | Итог |
|---|---|---|---|---|
| [Nod](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/gates-Nod.json>) | 10 → 19 | 465 / 465 | 44/48, 62/72, 80/88 | зачёт |
| [GDI](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/gates-GDI.json>) | 12 → 17 | 385 / 385 | 41/56, 56/64, 75/88 | зачёт без двух APC |
| [Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/gates-Scrin.json>) | 3 → 4 | 520 / 650 | 37/50, 50/50, 63/74 | позднее исследование |
| Dragon | 0 → 8 | 474 / 596 | 68/72, 104/112, 136/136 | зачёт |
| Human | 26 → 27 | 418 / 418 | 56/60, 84/92, 104/108 | слабый прирост |
| Synd | 0 → 0 | 415 / 420 | 62/78, 110/110, 159/174 | нет прямого ответа |

Scrin при сигнале строит Warp Sphere к 354 с, выпускает Gun Walker к 384 с и достраивает Stasis Chamber к 417 с. На 440 с в банке 115/84 при цене 100/100, на 442 с заказан третий Gun Walker. На 480 с в банке 70/114. Исследование поставлено на 490 с, 650 с обозначает расчётный срок. Проверить перераспределение после появления первого ответа без задержки защиты.

Повтор проверки сохранённых файлов из tools/ai с новым именем результата в рабочем каталоге

```powershell
$pr='C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study'
$cases=@('Synd','Human','Dragon'|ForEach-Object {"$pr/active-$_.json"})+@('Nod','GDI','Scrin'|ForEach-Object {"$pr/gates-$_.json"})
node sim/production-checkpoints.mjs "$env:TEMP/direct-six-repeat.json" "--catalog=$pr/planes.json" "--catalog=$pr/loadouts.json" "--catalog=$pr/start.json" --target=GDIOrca @cases
```

Ожидается код 1 при открытых парах. Для нового прогона всех шести использовать рецепт ниже.

[Первое сравнение шести пар](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/direct-before.json>) использует сохранённые SHA-256 исходных каталогов. После 240 с сравниваются количество и доля новых бойцов, способных повредить GDI Orca по данным raidWeaponStats. Это проверка положительной скорости прямого урона по свойствам цели. В ней нет перемещения, дальности первого выстрела, брони, боекомплекта и исполнения способностей.

* [Dragon](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/active-Dragon.json>) завершил исследование за 474 / 596 с. По воздуху добавлено 8 Fleshrender против нуля. Запас до порога всего 4 секунды.
* [Human](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/active-Human.json>) увеличил число ответов с 26 до 27 за счёт Hblm вместо Hpal. Стрелков в обеих ветках по 25. Слабая реакция с большим остатком минералов.
* [Synd](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/active-Synd.json>) формально увеличил число бойцов с воздушной маской с 20 до 22. Все они Buoy. В BuoyDudWeapon отсутствует подтверждённый эффект урона. Связанную способность AnathemaLightningStorm проверять отдельно с учётом энергии и перезарядки. Боевой зачёт открыт.
* [Scrin](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/active-Scrin.json>) не выпустил прямой ответ. Отключённое ScrinShockTrooperWeaponU требует отдельного улучшения. Выбранное ScrinGroundWeaponsLevel1 не снимает ограничение.

[Стартовые комплекты](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/loadouts.json>) включают вооружение через постоянный начальный CBehaviorBuff без валидаторов отключения и удаления. У GDIOrca доступно GDIOrcaRockets, у GDIFirehawk доступно GDIFirehawkRocketsAA. Альтернативы GDIOrcaSonic и GDIFirehawkRocketsAG остаются выключены. Проверка начальной конфигурации не подтверждает возврат на аэродром.

[Условия выпуска](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/start.json>) допускают единственную пустую конъюнкцию Use. Вложенная пустая конъюнкция, неизвестный узел, пустой Or и отдельное условие Show не получают такого разрешения. Экспорт открыл команды ScrinGunWalker, ScrinSeeker, ScrinStormrider и GDIPitBull среди прочих. Отдельная проекция Production600 сверяет CAbilAttack при наличии полного каталога. Это соответствует требованию EnginePortSC2.TypeAttacks для обычных бойцов.

В Production600 стоимость готовой армии учитывается при расчёте угрозы. Без этого счётчика стенд видел нулевую армию даже после выпуска бойцов. В паре Dragon время завершения исследования земля / воздух изменилось с [585 / 653](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/save-Dragon.json>) до [560 / 621](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/census-Dragon.json>) секунд до введения резерва на период стройки. События позже 600 с не дают зачёта.

[Каталоги для шести фракций](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/production-study/planes.json>) исключают из начальной маски отключённые атаки, включая ServitorB и вторые атаки Hmkg и Hpal. В SC2 доступность таких атак перечитывается по игроку. В симуляции маска статическая. В игре проверить изменения после улучшения, временное отключение при перезарядке и фактический урон по воздушной цели. Проверка маски сама по себе урон не доказывает.

Повтор из tools/ai с окружением [предыдущего прогона](PRODUCTION_IDLE.md), в свободной папке вывода. Для Dragon в исходном сравнении использован production-tech/direct.json. Для новой проверки взять planes.json. Исходный вход экспорта только для чтения.

```powershell
$dev='C:/MKTEMP/viseai-mcv-21'
$pr='C:/Temp/crossover-library/production-study/repeat'
New-Item -ItemType Directory -Force $pr
$env:TMP=$env:TEMP=$pr
node game/build-tech-targets.mjs "$dev/catalog-source.json" "$pr/planes.json" '--casc=C:/Apps/StarCraft II' --battle-facts --trace-requirements --race=Human --race=Synd --race=Dragon --race=Nod --race=GDI --race=Scrin
$env:VISE_TRACE_PRODUCTION='1'
foreach ($race in 'Dragon','Human','Synd','Nod','GDI','Scrin') {
  & $tsx sim/runtime-map.ts --production-campaign "$pr/planes.json" "$pr/active-$race.json" "--race=$race"
}
$files=(Get-ChildItem "$pr/active-*.json").FullName
if ($files.Count -ne 6) { throw 'Expected six completed pairs' }
node sim/production-checkpoints.mjs "$pr/results.json" "--catalog=$pr/planes.json" --target=GDIOrca @files
```
