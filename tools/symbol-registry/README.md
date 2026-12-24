# Реестры символов редактора SC2: замер призрачных имён

У каждого каталога SC2 есть реестр имён, не больше 65 535. В него попадает каждое имя, на которое ссылаются данные, даже если такой записи нет. Это и есть «призрачные» имена. При переполнении реестра объявленные записи перестают находиться («Unable to find symbol»). Подробности — `C:/Projects/ModKit/HANDOFF_SC2_GHOST_SYMBOLS_2026-11-26.md`.

## Порядок замера

Временные файлы — в `C:/Temp/crossover-library/<задача>`.

1. Список объявленных имён цепочки (для классификации):
   ```
   node --max-old-space-size=12288 tools/ghost-links-mod.mjs --mode ids --mods Void.SC2Mod --select Core.SC2Mod,Liberty.SC2Mod,Swarm.SC2Mod,Void.SC2Mod --out C:/Temp/crossover-library/x/void-ids.json
   ```
2. Пробная карта. Редактор открывает из командной строки карту, а не мод, поэтому мод проверяется через карту, которая от него зависит. Карта берёт только рельеф шаблона:
   ```
   node tools/symbol-registry/make-probe.mjs --template "../../Maps/all-races-coop-maps/05-MinerEvacuation.SC2Map" --out C:/Temp/crossover-library/x/Probe.SC2Map --deps "bnet:Void (Mod)/0.0/999,file:Mods/Void.SC2Mod|file:Mods/crossover-library/mods/VoidGhostCleanup.SC2Mod"
   ```
3. Замер: запуск редактора, ожидание загрузки, дамп, закрытие своего процесса:
   ```
   powershell -ExecutionPolicy Bypass -File tools/symbol-registry/measure.ps1 C:/Temp/crossover-library/x/Probe.SC2Map C:/Temp/crossover-library/x/probe.jsonl
   ```
   Готовность — заголовок документа или окно «Messages» без видимого диалога «Activity»: «Messages» открывается ещё во время загрузки (23.12). Если редактор сперва докачивает данные игры («Preparing game data»), увеличьте третий аргумент (предел ожидания, с).
   Код 2 — редактор закрылся сам. Код 3 — модальное окно «Error», например «Dependency data could not be loaded». Текст окна можно прочитать любым перечислением окон процесса.
4. Классификация и сравнение с другим дампом:
   ```
   node tools/symbol-registry/classify.mjs C:/Temp/crossover-library/x/probe.jsonl C:/Temp/crossover-library/x/void-ids.json --compare C:/Temp/crossover-library/x/base.jsonl
   ```

## Мод очистки и слитые моды

`tools/ghost-links-mod.mjs`:

- `--mode cleanup` — отдельный мод с пустыми ссылками Sound/Model выбранных слоёв (`missingLinks: 'only'` экспорта Modkit).
- `--mode merge --links keep|clear [--no-triggers]` — слитый мод, как в `build-dist.mjs`.

Шаблонные записи не трогаются. Элементы массивов без `index` пропускаются (`skippedLinks`).

## Устройство реестра (SC2Editor 5.0.17)

- По `r+0xC8` лежит счётчик (u32), по `r+0xA0` — массив указателей на символы.
- У символа по `+0x40` лежит его индекс (u16), по `+0x08`/`+0x10` — начало и конец имени.
- После загрузки `byte[r] = 1`.
- У одного каталога бывает несколько копий реестра с одинаковыми именами; `classify.mjs` считает их один раз.
- С уже открытого редактора замер снимается без перезапуска: `python tools/symbol-registry/dump-registries.py <pid> <out.jsonl>`; `measure.ps1` запускает и закрывает свой.
- `measure.ps1` выходит с кодом 4 без дампа, если документ не загрузился за отведённое время (редактор может часами докачивать данные игры).
