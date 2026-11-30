# Shared RTS packages — Tiberium integration handoff

30 November 2026. The shared repository provides gameplay and media dependencies for SC2 crossover mods. This section covers Tiberium consumers. AI, lobby, other consumers and releases retain separate owners. See `../crossover-tiberium/HANDOFF.md` for the end-to-end roadmap.

- Source packages in `mods/` include RTSShared for common catalog templates, RTSPower for power, RTSAircraft for aircraft/slots, and RTSNaval for water. Common media is under `assets/common-assets.SC2Mod`. Tiberium pins its own dependency list in DocumentInfo and DocumentHeader. Check load order and actual declarations.
- A later parent patch may leave already-declared children with their earlier inherited fields. Verify early and late declarations independently. Repair drone inheritance was a concrete case. Water and aircraft behavior need actual game checks.
- Reproduction starts at `tools/build-rts-shared-dist.mjs`. Check whether the current script and all required inputs are tracked before relying on it from a clean checkout. Generated packages live under `dist/`. Preserve a verified archive only when it contains material that cannot be rebuilt.
- P0: owners reconcile staged/live split changes and check the native dependency graph for all consumers. P1: rerun power toggle, Orca dock/return, naval spawning/pathing and shipyard placement. P2: pair documented source inputs with reproducible dist outputs. The shared AI directory remains with ALLRACE AI.
