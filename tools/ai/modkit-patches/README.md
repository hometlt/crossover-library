# Packed SC2 document replacement — owner review

Это patch существующих владельцев Modkit, проверенный в изолированных копиях.

**Дополнение 02.11, native launch:** прежняя проверка packed writer ниже доказывает
commit/readback, но не совместимость результата с клиентом SC2. На главном MPQ v3
даже штатный edit.field Speed 3.9→3.5 воспроизвёл обрыв joinGame. MCP undo восстановил
исходный SHA и рабочий запуск. Новые packed изменения в основной мод этим путём
не интегрировать до устранения причины. Штатный public extract_container всех824
файлов и редактирование компонентов directory writer уже прошли joinGame;
подробности и контрольные SHA — reports/UNIT_FIXES_2026-11-02.md. Исторические
результаты planner/schema и readback ниже остаются действительными в своих пределах.
Общие source, dist и `.acceptance` не менялись. Patch не применён к ним автоматически.
`git apply --check --ignore-space-change` в C:/MODDING/modkit-extensions-blizzard
прошёл; команды применения в этой работе не выполнялись.

`packed-documents.patch` затрагивает только:

- `starcraft2/modules/mod/services/editing/directory-documents.ts`: общий planner
  для существующих UTF-8 документов, SHA/лимиты/отмена, прежний folder adapter.
- `starcraft2/modules/mod/codecs/mod/src/codec.ts` и его `codec.json`:
  объявление `blizzard/sc2-mod.write-documents` и native member targets.
- `mpq/src/mpq/codec.js`: плоское регулярное выражение вместо вложенных повторений
  при проверке base64. Прежнее переполняло стек V8 на корректном payload около10 МиБ.
  Проверки padding bits, квартетов, алфавита и decoded-byte bound сохранены.

Новых MPQ writer/parser нет. Запись использует прежние Host/coordinator,
`container.pack` и native-preserving writer. Создание отсутствующих entries
не реализовано; бинарный DocumentHeader этому UTF-8 writer не передавать.

Проверено:0 TypeScript diagnostics,25 planner/schema tests,3 MPQ regression tests.
На копии настоящего MPQ v3: commit двух документов, fresh reopen/readback,
отказ устаревшего SHA, первый undo и redo с точным совпадением SHA всего архива.
Остальные822 entries сохранены прежним native writer. Повторный undo после redo
вернул `not-applied / plan-invalid`; полный повторный цикл истории не принят.
История требует открытого исходного subject. При перезаписи scratch-пути вне
coordinator наблюдался старый retained mod context: использовать новый путь или
проверенный reload, а не считать повторное open гарантией обновления этого cache.

Повтор тестов после сборки owning SC2 extension:

```powershell
$env:MODKIT_SC2_EXTENSION='F:/MKTEMP/tib-sandbox-20261101/extension-map'
$env:MODKIT_MPQ_EXTENSION='F:/MKTEMP/tib-sandbox-20261101/extension-mpq'
node --experimental-loader file:///F:/MKTEMP/tib-sandbox-20261101/resolve-packed-dependencies.mjs --test tools/ai/modkit-patches/document-planner.test.mjs tools/ai/modkit-patches/mpq-large-payload.test.mjs
```

MCP-стенд запускает официальный server через SDK:
`F:/MKTEMP/tib-sandbox-20261101/driver-packed.mjs`.
Это частная квалифицированная конфигурация; после завершения сервер закрывается.
В другом MCP сервере операцию сначала нужно обнаружить, её глобальная установка
этой работой не выполнена. `manifest.json` содержит SHA и результаты.
Подробные квитанции: `F:/MKTEMP/tib-sandbox-20261101/packed-documents-owner/`.

Применение writer уже проверено на отдельной копии всего мода с ядром в CAI2:
`F:/MKTEMP/tib-sandbox-20261101/ai/cai2-stage/TibData-SharedCore-Stage.SC2Mod`.
Синхронно заменены Triggers, Galaxy/header и12 локализаций,15 существующих файлов.
Это подготовка подключения; Nod adapter и удаление старой зависимости ещё не сделаны.
