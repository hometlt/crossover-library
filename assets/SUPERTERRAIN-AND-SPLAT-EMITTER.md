# Земля под зданиями: модели SuperTerrain и эмиттер сплэтов

Два способа нарисовать на земле SC2 своё покрытие (пепел, радиус строительства, слизь):
- **модели SuperTerrain** — отдельный проектор на каждый объект (`CActorSplat`);
- **эмиттер сплэтов** — одно общее поле на всю карту (`CActorBlob` + `SYSTEM_ActorConfig`).

Всё ниже проверено в игре (SC2 5.0, декабрь 2026), если не сказано иначе. Кадры, рецепты и отчёт —
`crossover-stormgate/reports/Infernals-Fidelity` (разделы «Земля Пелены» и «Модели SuperTerrain»,
папки `superterrain/` и `shroud/field/`).

Общее для обоих способов: сплэт SC2 рисует не сетку модели, а её проектор (секция `PROJ` в M3).
Модель без проектора как сплэт невидима.

## 1. Модели SuperTerrain (`common-assets.SC2Mod/Base.SC2Assets/Models`)

Файлы `NanaKey_BG_SuperTerrain_*.m3` (12 штук; в git пока не добавлены). Ни одни данные в `Mods` на них не
ссылаются; другие модели того же автора (`NanaKey_*`) использует карта coop `30-SkyFall`, но не эти.

| Модель | Что это |
| --- | --- |
| `Layer00` | коробчатый проектор 5×5, один материал земли (цвет, блик, нормали), проекция сверху в координатах проектора (UV-режим 4) |
| `Layer00LightAccepter` | то же, 4×4, проекция в мировых координатах (UV-режим 5): соседние пятна сливаются без шва |
| `Layer01`–`Layer03` | проектор 5×5 с композитным материалом из 5 секций; секции отличаются только маской края |
| `Layer01LightAccepter` | вариант `Layer01` с мировой проекцией |
| `Layersolid*` | плоские сетки с тем же материалом; рельеф не повторяют, как сплэт не годятся |

### Как выбирается вид

- Цвет, блик и нормали всех моделей — текстура-заглушка `agria_concrete`. Её подменяют данными, без правки модели:
  ```xml
  <CModel id="MyGround">
      <Model value="Assets\...\NanaKey_BG_SuperTerrain_Layer00.m3"/>
      <TextureDeclares Prefix="agria_concrete">
          <Adaptions TriggerOnSubstring="agria_concrete" Slot="main"/>
      </TextureDeclares>
  </CModel>
  <CTexture id="MyGround_D" Slot="main.diffuse"> ... </CTexture>   <!-- и main.specular, main.normal -->
  ```
  Актёр выбирает текстуру сообщением `TextureSelectById MyGround_D`.
- В `Layer01`–`Layer03` секции композита включаются анимацией `Stand A`–`Stand E` (дорожки `alpha_factor`
  секций). `Layer03` ещё имеет `Death`.
- **`CActorSplat` анимаций не проигрывает** (ни `AnimPlay`, ни частота последовательности не действуют). Он рисует
  композит по значениям по умолчанию этих дорожек, а там включена секция 0 — материал без маски. Поэтому
  `Layer01`–`03` в сплэте дают квадрат. Чтобы получить круг, в самой модели меняют значения по умолчанию:
  секция 0 → 0, секция с нужной маской → 1. Перевод секции 0 на другой материал делает сплэт невидимым.
- Маски из цепочки модов: `fractalsmoke2`, `largesmoke1` (`Layer02 Stand D/E`) — неровные тёмные пятна с мягким
  краем; `smokeLit`, `smoke1` почти или совсем не видны. Масок `fractalsmoke1bas` и
  `NanaKey_BG_SuperTerrain_Layer_Alpha01`–`04` в цепочке нет — такие секции рисуют сплошной квадрат.

### Своя модель на основе SuperTerrain

Образец — `crossover-stormgate/assets/stormgate-assets.SC2Mod/.../Assets/Splats/Infernals/ShroudPatch.m3`
(земля Пелены Infernals):
1. Копия `Layer01.m3` писателем Modkit с переименованием путей текстур (`agria_concrete*` и `Layer_Alpha*` → свои файлы).
2. Построчная правка M3-кодека через Modkit MCP (`edit.field`): значения по умолчанию композита (секция 0 = 0,
   секция 1 = 1) и UV-режим 5 у цвета, блика и нормалей, чтобы соседние пятна сливались; маска остаётся в UV0.
3. В данных — `CActorSplat` на каждый объект: `Model`, `Scale` (у копии `Layer01` масштаб = радиус в клетках / 2,11),
   `FadeIn`/`FadeOut`, `HoldTime -1`, создание и уничтожение по событиям поведения
   (`Behavior.<id>.Create` / `.Destroy`; `.On` / `.Off` не срабатывают).

Полезные смещения M3 (схема Modkit `models/src/m3/native/structures.xml`): у `LAYR` версии 26 флаги — `+36`,
UV-режим — `+40`; запись `CMS_` занимает 24 байта: индекс материала (u32), затем ссылка на анимацию float,
значение по умолчанию — `+12` от начала записи. Рецепт — `superterrain/patch-model.mjs`, `patch-rows.py`.

Свойства: пятен может быть сколько угодно, у каждого свой вид, текстура и масштаб; с мировой проекцией
перекрывающиеся пятна одного вида выглядят одной поверхностью. Своего свечения у материала нет.

## 2. Эмиттер сплэтов (`SYSTEM_ActorConfig`)

Используется в RTSShared (`crossover-library/mods/RTSShared.SC2Mod/.../Support/Construction.xml`) для радиуса
строительства и в стоке coop (поле Стетманна).

Как устроен:
- Один на игру. Настраивается полем `SplatEmitterInit` единственного `CActorGlobalConfig SYSTEM_ActorConfig`;
  второго эмиттера с другим видом не бывает.
- Каждый источник поля — `CActorBlob`. При создании он шлёт `SplatEmitterAddBlob` (и при желании
  `::Scene SplatEmitterUpdateTint r,g,b,a` — оттенок общий для всех блобов).
- Игра рисует все блобы маской `MaskBlobPath` (у RTSShared `stetmannpowerfieldmask.dds`, круг с жёстким краем)
  в одну текстуру размером `TextureResolution` (512×512) на всю карту и накладывает её на землю одним проектором
  `ProjectorModel`. `MaterialInfo/ReplacementLayers` указывает, какие слои материала проектора заменяются этой
  маской (`AlphaMask`, у материала 1 ещё `AlphaMask2`).
- Поэтому перекрывающиеся поля сливаются без внутренних кромок, а ширина кромки одинакова в клетках у любого
  поля: это полоса фильтрации маски 512×512.
- Размер блоба задаёт `MaxScale`, но **квантуется**: эмиттер прибавляет к масштабу блоба его `ScaleDeltaTime`,
  пока масштаб меньше `MaxScale`, так что итог — `MaxScale`, округлённый вверх до кратного шагу (проверено
  калибровкой 06.12.2026). С шагом 0,15, как у RTSShared, размеры прыгают ступенями ~8 клеток: поля 8,5 и 10,5
  клетки одинаковы, 12 — вдвое больше. Шаг больше `MaxScale` даёт сразу огромный блоб. Точный размер —
  `ScaleDeltaTime` = `MaxScale` / N, округлённое вверх в последнем знаке (иначе из-за округления добавится
  лишний шаг). `ScaleDeltaTime` — величина шага: больше — быстрее и грубее. Эмиттер обновляет блобы по очереди,
  поэтому мелкий шаг с большой базой растит поля минутами.
- `MaxBlobScale` у RTSShared 0,11, при этом блобы с `MaxScale` больше рисуются; в пробе огненного контура стоит 1.
- После гибели источника его поле сжимается и исчезает, остальные остаются.

Пример настройки (RTSShared):
```xml
<CActorGlobalConfig id="SYSTEM_ActorConfig">
    <SplatEmitterInit>
        <TextureResolution value="512,512"/>
        <ProjectorModel value="RTSPowerFieldNeutral"/>
        <MaskBlobPath value="Assets\Textures\stetmannpowerfieldmask.dds"/>
        <ScaleDeltaTime value="0.1,0.1"/>
        <ScaleUpdateTime value="30"/>
        <MaxBlobScale value="0.110000,0.110000"/>
        <Tint value="255,255,255,255"/>
        <TerrainUVTiling value="1.000000,1.000000,0.001000,-0.001000"/>
        <MinHeightValue value="-1.000000"/>
        <MaterialInfo><ReplacementLayers index="AlphaMask" value="1"/></MaterialInfo>
        <MaterialInfo MaterialId="1">
            <ReplacementLayers index="AlphaMask" value="1"/>
            <ReplacementLayers index="AlphaMask2" value="1"/>
        </MaterialInfo>
    </SplatEmitterInit>
</CActorGlobalConfig>
```
Значение `ScaleUpdateTime`, `MaxBlobScale`, `TerrainUVTiling` и `MinHeightValue` отдельно не проверялось.

Проверено:
- Частичное переопределение `SplatEmitterInit` (например, только `ProjectorModel` и `TextureResolution`) работает.
- `Preload.xml` с `SYSTEM_ActorConfig` не нужен; но модель проектора должна быть в цепочке модов, иначе поля нет.
- Проектор — обычный M3 с `PROJ`, например `Deployment_Zone.m3` из common-assets
  (RTSShared сейчас берёт поле Стетманна, `Assets/Coop/Stetmann/Effects/PowerRadius_Stetmann`).
- Собственные триггеры блобов RTSShared (`...; ValidatePlayer IsPlayer`) не срабатывают: валидатора `IsPlayer` нет.
  Радиус строительства рисует движок через `CActorPower` (`VisualArray`): только у игрока, выделившего своё
  здание с радиусом или ставящего постройку.
- Две фракции с эмиттером в одной игре мешают друг другу: в игре с tib-data и Stormgate выделение
  Construction Yard рисовало поле Nod проектором Пелены и красило кромку Пелены. Поэтому Пелена и радиус Nod
  на эмиттер больше не опираются.

## Оба вместе: пепел SuperTerrain и огненный контур эмиттера (проба)

Пепел — `CActorSplat` на каждое здание (SuperTerrain), а эмиттер с собственным проектором рисует только кромку
общего поля: у копии `Deployment_Zone.m3` выключен внутренний материал (значение по умолчанию секции 0 композита —
0), у кромки режим Add и эмиссия текстурой пламени. Своя маска блоба с мягким рваным краем (`MaskBlobPath`) даёт
ровную широкую полосу при `TextureResolution` 512. Соседние поля получают одну общую огненную кромку.
Рецепт, кадры на двух ландшафтах и недостатки — `crossover-stormgate/reports/Infernals-Fidelity`, раздел
«Пелена: пепел SuperTerrain + огненный контур эмиттера», папка `superterrain/fire/`.

## Что выбрать

| | SuperTerrain (`CActorSplat`) | Эмиттер (`CActorBlob`) |
| --- | --- | --- |
| Сколько видов одновременно | любое | один на игру |
| Слияние перекрытий | только при мировой проекции, без общего контура | одно поле, общий контур |
| Кромка | маска модели, масштабируется с пятном | постоянной ширины в клетках |
| Анимация модели | не проигрывается | — |
| Где сейчас | круги Nod (`NodRadius`, `CActorSplat` с копией `Deployment_Zone.m3`); Пелена Infernals пробовалась (`ShroudPatch`) и возвращена к эмиттеру 06.12.2026 | радиус строительства RTSShared, Пелена Infernals |
