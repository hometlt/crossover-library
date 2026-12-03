# Shared RTS: сохранение перед cleanup, 30.11.2026

03.12.2026. Сохранённые наборы перенесены в
[`.temp/Owners/crossover-library/retained`](../../../../../Projects/ModKit/.temp/Owners/crossover-library/retained/).
Для `shared-rts-20261130` и `shared-assets-20261130` перечитаны все
1 584 записи исходных манифестов. Относительные пути сохранены,
абсолютные пути внутри манифестов отражают время их создания.
Сценарий `verify-retention.ps1` ниже — исторический сценарий копирования,
привязанный к прежним путям и прежней конфигурации ViseAI. Для текущей
копии используйте сохранённые размеры и SHA-256 из манифеста.

## Фактический итог

Завершена сверка уцелевшей частичной копии и сохранение исходных наблюдений ViseAI. Полнота прежнего shared-rts-core НЕ подтверждена: исходный каталог отсутствует. Пользователь сообщил, что он мог быть удалён. Проверены точные пути на C:, D:, E:, F: и верхние каталоги прежних MKTEMP/MKTEMP-TOREMOVE; список есть в manifest. Undelete не выполнялся.

Текущие owning repositories: F:/SC2/Mods/crossover-library и F:/SC2/Mods/crossover-tiberium. Проверенные в этой работе HEAD: library 6faf718a5c757cf7c5e199b32cef55316f068b35; tiberium 2656e61327c0776d44f545ee32501f426d021490. Это состояние на время чтения, другие владельцы продолжают работу.

## Сохранённые материалы

- .temp/shared-rts-20261130/shared-rts-core: 248 уцелевших файлов, 47 637 866 байт. SHA-256 и повторное чтение каждого сохранённого файла выполнены; исходника для сравнения нет. Файлов нулевого размера в этой области не обнаружено. Полнота, соответствие прошлым исходникам и отсутствие иных повреждений не доказаны.
- .temp/shared-rts-20261130/vise-raw: 35 исходных JSON/PNG/логов, 15 883 612 байт. Каждый файл сравнен с оригиналом по размеру и SHA-256 до/после копирования; ранее существовавшие совпадающие копии использованы повторно.
- .temp/vise-tib-20261121: все 17 файлов старого manifest проверены по записанным размерам и SHA-256. Его bytes и исторические receipts не переписывались.
- .temp/shared-rts-20261130/manifest-final-20261130.json: итоговая карта source→retained, hashes, bytes, проверки отсутствующих путей и disposition. SHA-256: E878BDF2C60C958A557E7A53205F993EAE9E3612977001CF6952F9C0E104B6D6.
- .temp/shared-rts-20261130/verify-retention.ps1: сохранён и сверён сценарий чтения/копирования. Повторная команда из owning repository: powershell -NoProfile -File .temp/shared-rts-20261130/verify-retention.ps1. Это повторная проверка текущей уцелевшей области, а не восстановление исчезнувшего исходника.

Область .temp игнорируется Git (check-ignore подтвердил); она не входит в docs-коммит и требует отдельного сохранения при переносе репозитория. Итоговый manifest учитывает payload; сам manifest и служебный сценарий в приведённые объёмы не входят. Две Vise-области намеренно сохранены без удаления старых receipts; объёмы не являются показателем уникального физического размера после дедупликации.

## Exact ready / keep

READY для последующей централизованной очистки: исходные raw-файлы F:/MKTEMP/vise-tib/runs, перечисленные в manifest.viseRawFiles, а также генерируемые каталоги из manifest.readyGeneratedDirectories (emb-def, emb-novise, emb-s1, emb-s2, emb-t1, emb-t2, gen-default, gen-s1, gen-s2, gen-t1, gen-t2, maps). Остальные исходные raw-файлы C:/MKTEMP/vise-tib/runs разрешены только по точному списку manifest.viseRawFiles. Удаления в этой работе не выполнялись.

KEEP: обе ignored области .temp/shared-rts-20261130 и .temp/vise-tib-20261121. Если исходный shared-rts-core найдётся в другом месте, KEEP до сверки с итоговым manifest; полноту нельзя выводить из текущей копии. Никакие не перечисленные временные каталоги, backups, parked или worktrees этой работой не разрешены к удалению.

Предсказуемые Vise outputs пересоздаются текущим генератором: node tools/ai/mods/make-ai-switch.mjs <scratch> --vise. Порядок бисекции, варианты stock-only/--races и построение Sell-пробы описаны в docs/VISEAI_TIB_SANDBOX_HANDOFF_2026-11-30.md. Исторические map/mod outputs не копировались; raw observations не подменялись новыми прогонами. Уцелевшие исторические RTS-сценарии содержат прежние абсолютные пути, требуют настройки на текущие owning repositories и не квалифицированы повторным запуском.

## Docs-only пакет и ограничения

Пакет к согласованному коммиту: только docs/SHARED_RTS_RETENTION_2026-11-30.md. Общий индекс не менялся; в нём остались чужие восемь staged файлов RTSAircraft/RTSPower. Никаких runtime/data/игровых правок, сборок, игровых или Editor тестов, Git stage/commit/reset/checkout и очистки не выполнялось. Старый HANDOFF_SHARED_RTS_OWNER_2026-11-30.md и C:/MODDING/RTS_SHARED_CLEANUP_BLOCKER_2026-11-30.md сохраняются как история прерванного ENOSPC; данный документ уточняет их состояние. Риск возможной утраты отсутствовавших в частичной копии рецептов/сырых свидетельств остаётся открытым.

## Удаление архивных копий снимка от 01.12

[Комплект восстановления Library](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/library-worktree-recovery-20261201>)
содержит `working-files.zip`, `git-and-overlay.zip` и `staged-objects.pack`.
Все три совпали по SHA-256 с прежними файлами в `MODDING-ARCHIVE` и с
сохранённой квитанцией. Все 223 записи манифеста вычитаны из ZIP и
проверены по размеру и SHA-256. Базовый коммит
`d234a908048ef09489da15ab441e96cf401b9f6d` доступен в репозитории Library.
Исходные архивные дубли удалены. Остальные журналы старого снимка сохранены.

## Восстановление проверки Extension Generic

[Манифест Library](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/allraces-extension-generic-20261203/manifest.json>)
сопоставляет 50 последних файлов `extension-generic` с членами
`recovery.tar.zst`. Старый каталог снят после полной сверки SHA-256.
Для повторной проверки извлеките `compare-common-data.mjs`,
`common-resolved-before.json` и `common-resolved-final.json` в одну
рабочую папку. Добавьте к ним сохранённый
[`common-data-transfer.json`](<C:/Projects/ModKit/.temp/Owners/crossover-library/retained/shared-assets-20261130/common-data-transfer.json>)
и выполните `node compare-common-data.mjs` из этой папки. Скрипт пишет
локальный `common-resolved-comparison.json`.

Проверка из архива подтвердила 55 неизменённых записей, пять штатных и
11 пользовательских веток маскировки. Пропущенных записей и неожиданных
различий нет. Отдельно учтено удаление повторяющихся условий
`NotUncloakableUnit`. Установка мода и игровой прогон сюда не входили.
