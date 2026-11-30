# Общие каталоги RTSShared

Подключите `mods/RTSShared.SC2Mod` перед каталогами мода фракции.
`GameData/Support/GenericUtilities.xml` содержит общие проверки целей, состояния,
дальности, энергии и источников питания, а также вспомогательные эффекты, прицеливание
и rally. `GameData/Support/AttachmentMethods.xml` содержит фильтры точек Weapon.
ID перенесённых записей сохранены.

Чтобы расширить валидатор, объявите тот же класс и ID и допишите элементы без
`parent` и числового индекса. Например, мод Tiberium добавляет свои типы рабочих так:

```xml
<CValidatorCombine id="isWorker">
    <CombineArray value="isCNCWorker"/>
</CValidatorCombine>
```

Для нового фильтра укажите ID записи каталога Validator, которая проверяет нужный
юнит или свойство. Учитывайте исходный оператор списка. Для `And` новый элемент
добавляет обязательное условие. Так Tiberium расширяет `NotUncloakableUnit` запретом
маскировки для Nod Disruption Tower. Условия спасения от гибели и дополнительные
проверки транспорта тоже остаются в подключаемых данных.
Условия rally для Nod MCV и Emissary добавляются в слот `InfoArray index="0"`
записи `RTSRally` в Tiberium.

## Changeling

`GameData/Support/Changeling.xml` подключает к штатному `DisguiseEx3` ветку для
кастомных обликов. Она проверяется перед пятью штатными вариантами, чтобы моды
с обычным `Race` могли переопределять облик для своих конкретных типов юнитов.
`RTSChangelingHasCustomDisguise` распознаёт цель, а `RTSChangelingCustomDisguise`
выбирает эффект создания. Общий шаблон
`RTSChangelingCreateDisguise` наследует позицию, владельца нового юнита и завершающий
эффект из штатного `DisguiseEx3CU`. Здесь можно задать общие изменения для всех
новых эффектов, которые наследуют этот шаблон.

В каталоге фракции добавьте один и тот же валидатор в список допуска и в switch,
а также задайте создаваемый облик. Пример с советской веткой:

```xml
<CValidatorCombine id="RTSChangelingHasCustomDisguise">
    <CombineArray value="isSovietRace"/>
</CValidatorCombine>
<CEffectSwitch id="RTSChangelingCustomDisguise">
    <CaseArray Validator="isSovietRace" Effect="DisguiseAsSovietConscriptCU"/>
</CEffectSwitch>
<CEffectCreateUnit id="DisguiseAsSovietConscriptCU" parent="RTSChangelingCreateDisguise">
    <SpawnUnit value="ChangelingSovietConscript"/>
</CEffectCreateUnit>
```

Валидатор цели, юнит облика, его актор и ресурсы принадлежат моду фракции.
Для отдельного `CRace` используйте сравнение поля `Race`. Для фракций с общим
или незаданным `Race` регистрируйте типы их юнитов через `CValidatorUnitType`.
При нескольких подходящих условиях порядок `CaseArray` задаёт приоритет.
Добавляйте новые пары без числового индекса, чтобы сборщик мог объединить
ветки разных пакетов. Новый облик может унаследовать игровые свойства
`ChangelingMarine` и выбрать модель фракции в своём акторе.
