"""Build faction-neutral Galaxy sources; public Modkit owns native package writing."""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
FIELDS = {
    "status", "economy", "resources", "workers", "bases", "supplyBuffer",
    "usesSupply", "usesPower", "attackMinimum", "attackRatio", "retreatRatio",
    "attackDelaySeconds", "ordersPerSlice", "scansPerSlice", "macroPerSlice",
    "specificMechanics",
}


def validate(data: dict) -> None:
    """Reject partial, misspelled and unsafe profiles before producing Galaxy."""
    if not isinstance(data, dict) or set(data) != {"schemaVersion", "pulseSeconds", "profiles"}:
        raise ValueError("unknown or missing top-level fields")
    if type(data["schemaVersion"]) is not int or data["schemaVersion"] != 1 or data["pulseSeconds"] != 0.25:
        raise ValueError("this scheduler uses schema 1 and quarter-second ticks")
    if not isinstance(data["profiles"], dict) or not data["profiles"]:
        raise ValueError("at least one profile is required")
    for name, p in data["profiles"].items():
        if not isinstance(name, str) or not name.isascii() or not name.isidentifier():
            raise ValueError(f"invalid Galaxy profile identifier: {name}")
        if not isinstance(p, dict) or set(p) != FIELDS:
            raise ValueError(f"{name}: unknown or missing fields")
        if p["status"] not in {"adapter-migration", "example-not-enabled", "qualified"}:
            raise ValueError(f"{name}: invalid status")
        if not isinstance(p["economy"], str) or not p["economy"] or any(
            c not in "abcdefghijklmnopqrstuvwxyz0123456789-" for c in p["economy"]
        ):
            raise ValueError(f"{name}: invalid economy adapter identifier")
        for field in ("resources", "specificMechanics"):
            if not isinstance(p[field], list) or (field == "resources" and not p[field]) or any(
                not isinstance(v, str) or not v or not v.isascii() or
                any(c not in "abcdefghijklmnopqrstuvwxyz0123456789-" for c in v)
                for v in p[field]
            ) or len(set(p[field])) != len(p[field]):
                raise ValueError(f"{name}: invalid {field}")
        for field in ("usesSupply", "usesPower"):
            if type(p[field]) is not bool:
                raise ValueError(f"{name}: {field} must be boolean")
        ranges = {
            "workers": (0, 1000000), "bases": (1, 32), "supplyBuffer": (0, 1000000),
            "attackMinimum": (1, 1000000), "attackRatio": (100, 1000),
            "retreatRatio": (1, 999), "attackDelaySeconds": (1, 21600),
            "ordersPerSlice": (1, 64), "scansPerSlice": (1, 256), "macroPerSlice": (1, 16),
        }
        for field, (low, high) in ranges.items():
            if type(p[field]) is not int or not low <= p[field] <= high:
                raise ValueError(f"{name}: invalid {field}")
        if p["retreatRatio"] >= p["attackRatio"]:
            raise ValueError(f"{name}: retreat threshold must be below attack threshold")


def generate(data: dict, library_id: str = "CCAI", *, include_profiles: bool = True, topology: dict | None = None) -> str:
    """Render configuration only; never generate another strategic algorithm."""
    validate(data)
    if type(include_profiles) is not bool:
        raise ValueError("include_profiles must be boolean")
    if not isinstance(library_id, str) or re.fullmatch(r"[A-Za-z0-9]{4,8}", library_id) is None:
        raise ValueError("library ID must contain 4..8 ASCII letters/digits")
    core = (HERE / "StrategicCore.galaxy").read_text(encoding="utf-8")
    marker = "// Called at configuration/load, never every frame. All limits are hard upper bounds."
    assert core.count(marker) == 1
    core = core.replace(marker, (HERE / "TaskRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "ResourceRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "PlacementRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "CatalogRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "RequirementsRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "CapabilityRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "SettingsRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "WorkerRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "TopologyRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "ProductionRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "EconomyRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "TechRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "ConstructionRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "IntelligenceRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "MapStrategyRuntime.galaxy").read_text(encoding="utf-8") + "\n" + (HERE / "ArmyPolicy.galaxy").read_text(encoding="utf-8") + "\n" + marker)
    from topology import generate_topology
    core = core.replace("    libCCAI_InitLib_completed = true;", "    libCCAI_InitLib_completed = true;\n    libCCAI_gf_LoadMapTopology();")
    parts = [core, generate_topology(topology), (HERE / "DefaultRuntime.galaxy").read_text(encoding="utf-8")]
    for name, p in (data["profiles"].items() if include_profiles else ()):
        args = [p[k] for k in ("workers", "bases", "supplyBuffer", "usesSupply", "usesPower",
                              "attackMinimum", "attackRatio", "retreatRatio")]
        args += [p["attackDelaySeconds"] * 4]
        args += [p[k] for k in ("ordersPerSlice", "scansPerSlice", "macroPerSlice")]
        values = ", ".join(str(v).lower() for v in args)
        parts.append(f"\n// {name}: {p['status']}. Configuration does not attach or enable an adapter.\n"
                     f"bool libCCAI_gf_Configure{name}(int p) {{\n"
                     f"    return libCCAI_gf_Configure(p, {values});\n}}\n")
    return "\n".join(parts).replace("libCCAI_", f"lib{library_id}_")


def generate_nod_adapter(data: dict, library_id: str = "CCAI") -> str:
    core = generate(data, library_id)
    adapter = "\n".join((HERE / name).read_text(encoding="utf-8") for name in
                        ("NodProduction.galaxy", "NodConstruction.galaxy", "NodDefense.galaxy", "NodEconomy.galaxy"))
    return core + "\n" + adapter.replace("libCAI1_", f"lib{library_id}_").replace("libCAI2_", f"lib{library_id}_")


def native_test_map(data: dict, army_size: int = 128, nod_tests: bool = False, settings_tests: bool = False, resource_tests: bool = False) -> str:
    """Compose direct Galaxy, without requiring a GUI conversion step."""
    if type(army_size) is not int or not 1 <= army_size <= 1024:
        raise ValueError("native army size must be 1..1024")
    if type(resource_tests) is not bool:
        raise ValueError("resource_tests must be boolean")
    if type(settings_tests) is not bool:
        raise ValueError("settings_tests must be boolean")
    if type(nod_tests) is not bool:
        raise ValueError("nod_tests must be boolean")
    core = generate(data)
    tests = (HERE / "StrategicTests.galaxy").read_text(encoding="utf-8")
    tests += "\n" + (HERE / "TaskTests.galaxy").read_text(encoding="utf-8")
    tests += "\n" + (HERE / "CatalogTests.galaxy").read_text(encoding="utf-8")
    if settings_tests:
        tests += "\n" + (HERE / "SettingsTests.galaxy").read_text(encoding="utf-8")
    if resource_tests:
        tests += "\n" + (HERE / "ResourceTests.galaxy").read_text(encoding="utf-8")
    # Galaxy resolves later declarations through explicit forward prototypes.
    declarations = "void libCCAI_gt_TestSense_Init();\nvoid libCCAI_gt_TestNoop_Init();\nvoid libCCAI_gt_TestTaskCleanup_Init();\n"
    init = "    libCCAI_gt_StrategicPulse_Init();"
    assert core.count(init) == 1
    core = core.replace(init, init + "\n    libCCAI_gt_TestSense_Init();\n    libCCAI_gt_TestNoop_Init();\n    libCCAI_gt_TestTaskCleanup_Init();")
    if settings_tests:
        declarations += "void libCCAI_gt_TestCapability_Init();\n"
        core = core.replace(init, init + "\n    libCCAI_gt_TestCapability_Init();")
    fixture = (HERE / "NativeTestMap.galaxy").read_text(encoding="utf-8")
    fixture = fixture.replace("libCCAI_gv_", "libCCAI_")
    fixture = fixture.replace("const int c_AITestArmySize = 128;", f"const int c_AITestArmySize = {army_size};")
    fixture = fixture.replace("    passed = libCCAI_gf_RunStrategyTests();", "    passed = libCCAI_gf_RunStrategyTests();\n    libCCAI_gf_RunTaskTests();\n    libCCAI_gf_RunCatalogTests();\n    passed = libCCAI_TestFailed == 0;")
    if settings_tests:
        fixture = fixture.replace("    libCCAI_gf_RunCatalogTests();", "    libCCAI_gf_RunCatalogTests();\n    libCCAI_gf_RunSettingsTests();")
    if resource_tests:
        fixture = fixture.replace("    libCCAI_gf_RunCatalogTests();", "    libCCAI_gf_RunCatalogTests();\n    libCCAI_gf_RunResourceTests();")
    adapter = ""
    if nod_tests:
        adapter = (HERE / "NodProduction.galaxy").read_text(encoding="utf-8")
        adapter += "\n" + (HERE / "NodProductionTests.galaxy").read_text(encoding="utf-8")
        adapter = adapter.replace("libCAI1_", "libCCAI_").replace("libCAI2_", "libCCAI_")
        fixture = fixture.replace("    passed = libCCAI_gf_RunStrategyTests();", "    passed = libCCAI_gf_RunStrategyTests();\n    libCCAI_gf_RunNodProductionTests();\n    passed = libCCAI_TestFailed == 0;")
    return 'include "TriggerLibs/NativeLib"\n' + declarations + core + "\n" + tests + "\n" + adapter + "\n" + fixture


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profiles", type=Path, default=HERE / "profiles.json")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--library-id", default="CCAI", help="existing Galaxy namespace; does not enable the AI")
    parser.add_argument("--with-tests", action="store_true", help="include isolated native test fixtures")
    parser.add_argument("--native-map", action="store_true", help="emit a complete direct-Galaxy native test MapScript")
    parser.add_argument("--army-size", type=int, default=128)
    parser.add_argument("--nod-tests", action="store_true", help="add Nod queue-policy checks to the direct native fixture")
    parser.add_argument("--settings-tests", action="store_true", help="include native UserData checks; requires SettingsTestData.xml in the map")
    parser.add_argument("--resource-tests", action="store_true", help="include native task resource reservation checks")
    parser.add_argument("--nod-adapter", action="store_true", help="include opt-in Nod construction jobs; does not attach a controller")
    parser.add_argument("--runtime-only", action="store_true", help="omit named example/faction profiles from the universal library")
    parser.add_argument("--topology", type=Path, help="existing map owner serializeNavigation JSON; no map parsing or path search")
    args = parser.parse_args()
    if args.topology and (args.native_map or args.with_tests or args.nod_adapter):
        parser.error("--topology requires an ordinary universal library build")
    if args.runtime_only and (args.native_map or args.with_tests or args.nod_adapter):
        parser.error("--runtime-only requires an ordinary universal library build")
    if args.nod_adapter and (args.native_map or args.with_tests):
        parser.error("--nod-adapter requires an ordinary library build")
    if args.resource_tests and not args.native_map:
        parser.error("--resource-tests requires --native-map")
    data = json.loads(args.profiles.read_text(encoding="utf-8"))
    if args.settings_tests and not args.native_map:
        parser.error("--settings-tests requires --native-map")
    if args.nod_tests and not args.native_map:
        parser.error("--nod-tests requires --native-map")
    if args.native_map and (args.with_tests or args.library_id != "CCAI"):
        parser.error("--native-map already includes tests and uses the CCAI namespace")
    text = native_test_map(data, args.army_size, args.nod_tests, args.settings_tests, args.resource_tests) if args.native_map else (generate_nod_adapter(data, args.library_id) if args.nod_adapter else generate(data, args.library_id, include_profiles=not args.runtime_only, topology=json.loads(args.topology.read_text(encoding="utf-8")) if args.topology else None))
    if args.with_tests:
        init = f"    lib{args.library_id}_gt_StrategicPulse_Init();"
        assert text.count(init) == 1
        text = text.replace(init, init + f"\n    lib{args.library_id}_gt_TestSense_Init();\n    lib{args.library_id}_gt_TestNoop_Init();")
        text += "\n" + (HERE / "StrategicTests.galaxy").read_text(encoding="utf-8").replace("libCCAI_", f"lib{args.library_id}_")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(text, encoding="utf-8")
    print(f"Built {args.output}: {len(text.encode('utf-8'))} bytes; adapters remain opt-in")
