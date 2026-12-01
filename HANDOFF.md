# Shared RTS packages — Tiberium integration handoff

30 November 2026. The shared repository provides gameplay and media dependencies for SC2 crossover mods. This section covers Tiberium consumers. AI, lobby, other consumers and releases retain separate owners. See `../crossover-tiberium/HANDOFF.md` for the end-to-end roadmap.

- Source packages in `mods/` include RTSShared for common catalog templates, RTSPower for power, RTSAircraft for aircraft/slots, and RTSNaval for water. Common media is under `assets/common-assets.SC2Mod`. Tiberium pins its own dependency list in DocumentInfo and DocumentHeader. Check load order and actual declarations.
- A later parent patch may leave already-declared children with their earlier inherited fields. Verify early and late declarations independently. Repair drone inheritance was a concrete case. Water and aircraft behavior need actual game checks.
- Reproduction starts at `tools/build-rts-shared-dist.mjs`. Check whether the current script and all required inputs are tracked before relying on it from a clean checkout. Generated packages live under `dist/`. Preserve a verified archive only when it contains material that cannot be rebuilt.
- P0: owners reconcile staged/live split changes and check the native dependency graph for all consumers. P1: rerun power toggle, Orca dock/return, naval spawning/pathing and shipyard placement. P2: pair documented source inputs with reproducible dist outputs. The shared AI directory remains with ALLRACE AI.

## Common assets and Changeling retention — 30 November 2026

The authored Changeling dispatcher lives in `mods/RTSShared.SC2Mod/Base.SC2Data/GameData/Support/Changeling.xml`. Faction catalogs contribute validator/effect pairs as described in [shared-catalogs.md](docs/shared-catalogs.md). The 29 November AllRaces-CNC-Merged archive was checked for 49 custom branches and passed all 54 native disguise cases. See the [assembly handoff](../crossover-allraces/HANDOFF.md) for archive SHA, commands and test scope. Build RTSShared with `node tools/build-rts-shared-dist.mjs` through the shared dist owner.

Historical asset install/readback and deduplication receipts, initial installed hashes, and preimages of renamed, replaced or removed assets live in [.temp/shared-assets-20261130](.temp/shared-assets-20261130). The local Git exclusion keeps them out of commits. [Manifest](.temp/shared-assets-20261130/manifest.json) maps each original E:/MKTEMP path to its retained file, size and SHA-256. This is archival evidence, especially for superseded content and recovery. Repeat the normal packers for a fresh candidate and verify current consumer contexts independently.

The [retention supplement](.temp/shared-assets-20261130/supplement.json) maps the pre-transfer UPL_Units.xml and the renamed-candidates receipt to their verified copies.

## ViseAI — передача 1 декабря 2026

Инструкция для новой машины, SHA-256 переносимого ZIP и открытая приёмка приведены в [передаче ViseAI](tools/ai/HANDOFF.md). ZIP лежит в локальной .temp и переносится отдельно от Git.
