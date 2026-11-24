"""Configuration tests. Native planner cases live in StrategicTests.galaxy."""
import copy
import json
import re
from pathlib import Path
import unittest

from build import generate_nod_adapter, generate, validate, native_test_map


class ProfilesTest(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((Path(__file__).parent / "profiles.json").read_text())

    def test_direct_native_map_has_one_bootstrap_and_no_generated_gui_variables(self):
        text = native_test_map(self.data, 1024)
        self.assertEqual(text.count("void InitMap()"), 1)
        self.assertNotIn("libCCAI_gv_", text)
        self.assertIn("const int c_AITestArmySize = 1024;", text)
        self.assertIn("void libCCAI_gt_TestSense_Init();", text)
        self.assertIn("libCCAI_gf_RunSchedulerTests();", text)
        self.assertIn("libCCAI_gf_RunTaskTests();", text)
        self.assertEqual(text.count("struct libCCAI_TaskRecord {"), 1)
        self.assertLess(text.index("void libCCAI_gt_TestSense_Init();"), text.index("void libCCAI_InitTriggers()"))

    def test_direct_nod_fixture_uses_the_same_core_namespace(self):
        text = native_test_map(self.data, nod_tests=True)
        self.assertNotIn("libCAI2_", text)
        self.assertNotIn("libCAI1_", text)
        self.assertNotIn("libCCAI_gv_", text)
        self.assertEqual(text.count("void libCCAI_gf_NodProductionInit()"), 1)
        self.assertIn("    libCCAI_gf_RunNodProductionTests();", text)
        self.assertLess(text.index("void libCCAI_gf_RunNodProductionTests()"), text.index("bool gt_RunStrategyTests_Func"))

    def test_settings_fixture_is_opt_in_and_uses_one_shared_runtime(self):
        normal = native_test_map(self.data)
        fixture = native_test_map(self.data, settings_tests=True)
        self.assertNotIn("void libCCAI_gf_RunSettingsTests()", normal)
        self.assertIn("void libCCAI_gf_RunSettingsTests()", fixture)
        self.assertIn("    libCCAI_gf_RunSettingsTests();", fixture)
        self.assertEqual(fixture.count("struct libCCAI_SettingsProfile {"), 1)
        self.assertLess(fixture.index("void libCCAI_gt_TestCapability_Init();"), fixture.index("void libCCAI_InitTriggers()"))
        with self.assertRaises(ValueError):
            native_test_map(self.data, settings_tests=1)

    def test_resource_fixture_is_opt_in_and_reservations_have_one_owner(self):
        ordinary = generate(self.data)
        fixture = native_test_map(self.data, resource_tests=True)
        self.assertNotIn("gf_RunResourceTests", ordinary)
        self.assertEqual(fixture.count("void libCCAI_gf_RunResourceTests()"), 1)
        self.assertEqual(ordinary.count("int[16] libCCAI_ReservedMinerals;"), 1)
        self.assertIn("reservedMinerals", ordinary)
        with self.assertRaises(ValueError):
            native_test_map(self.data, resource_tests=1)

    def test_nod_jobs_remain_in_the_opt_in_adapter(self):
        self.assertNotIn("gf_NodConstructionWork", generate(self.data))
        nod = generate_nod_adapter(self.data, "CAI2")
        self.assertEqual(nod.count("bool libCAI2_gf_NodConstructionWork(int p)"), 1)
        self.assertNotIn("libCAI1_", nod)
        self.assertNotIn("libCCAI_", nod)
        self.assertIn("gf_PlacementClearCorridor", nod)

    def test_direct_native_map_rejects_invalid_army_size(self):
        for size in (0, 1025, True, "128"):
            with self.subTest(size=size), self.assertRaises(ValueError):
                native_test_map(self.data, size)

    def test_existing_library_namespace_keeps_the_same_algorithm(self):
        default = generate(self.data)
        reused = generate(self.data, "CAI2")
        self.assertEqual(default.replace("libCCAI_", "libCAI2_"), reused)
        self.assertNotIn("libCCAI_", reused)
        # Explicit DefaultStart may attach; inclusion/profile configuration may not.
        for name in self.data["profiles"]:
            body = re.search(r"bool libCAI2_gf_Configure" + name + r"\(int p\) \{(.*?)\n\}", reused, re.S)
            self.assertIsNotNone(body)
            self.assertNotIn("gf_Attach", body.group(1))
            self.assertNotIn("gf_DefaultStart", body.group(1))
        init = re.search(r"void libCAI2_InitLib\(\) \{(.*?)\n\}", reused, re.S)
        self.assertIsNotNone(init)
        self.assertNotIn("gf_DefaultStart", init.group(1))
        self.assertNotIn("gf_Attach", init.group(1))

    def test_runtime_only_omits_faction_profiles_and_keeps_explicit_start(self):
        runtime = generate(self.data, "UAI1", include_profiles=False)
        self.assertIn("bool libUAI1_gf_DefaultStart", runtime)
        for name in self.data["profiles"]:
            self.assertNotIn("gf_Configure" + name + "(", runtime)
        with self.assertRaises(ValueError):
            generate(self.data, include_profiles=0)

    def test_library_namespace_cannot_inject_source(self):
        for value in ["Map", "", "CAI2);UnitKill(x)", "AI_2", "АИ22", "ABCDEFGHI", None]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                generate(self.data, value)

    def test_current_profiles_are_valid(self):
        validate(self.data)

    def test_delay_is_converted_to_global_ticks_once(self):
        text = generate(self.data)
        self.assertIn("12, 125, 80, 720, 16, 64, 2", text)
        self.assertNotIn("720 * 4", text)

    def test_build_is_reproducible(self):
        self.assertEqual(generate(self.data), generate(copy.deepcopy(self.data)))

    def test_examples_do_not_enable_or_attach_players(self):
        text = generate(self.data)
        examples = text[text.index("// TerranExample:"):]
        self.assertNotIn("gf_Attach(", examples)
        self.assertNotIn("Enabled[p]", examples)

    def test_invalid_profiles_fail_before_generation(self):
        for field, value in [
            ("workers", -1), ("workers", True), ("bases", 33),
            ("ordersPerSlice", 65), ("scansPerSlice", 257), ("macroPerSlice", 17),
            ("attackRatio", 1001), ("retreatRatio", 125),
            ("attackDelaySeconds", 0), ("usesPower", 1),
            ("resources", ["gold", "gold"]), ("resources", "gold"),
            ("specificMechanics", ["hero\ncommands"]), ("economy", ["worker-construction"]),
        ]:
            with self.subTest(field=field, value=value):
                data = copy.deepcopy(self.data)
                data["profiles"]["Nod"][field] = value
                with self.assertRaises(ValueError):
                    generate(data)

    def test_unknown_fields_are_not_silently_ignored(self):
        self.data["profiles"]["Nod"]["orderPerSlice"] = 16
        with self.assertRaises(ValueError):
            validate(self.data)

    def test_profile_names_cannot_inject_galaxy(self):
        self.data["profiles"]["Nod); UnitKill(x);"] = self.data["profiles"].pop("Nod")
        with self.assertRaises(ValueError):
            generate(self.data)

    def test_clock_quantum_cannot_drift_from_scheduler(self):
        self.data["pulseSeconds"] = 0.5
        with self.assertRaises(ValueError):
            validate(self.data)

    def test_future_adapter_metadata_does_not_require_a_new_core_branch(self):
        self.data["profiles"]["Nod"]["economy"] = "future-resource-ships"
        self.data["profiles"]["Nod"]["specificMechanics"] = []
        self.data["profiles"]["Nod"]["resources"] = ["credits", "fuel", "rare-metals"]
        validate(self.data)


if __name__ == "__main__":
    unittest.main()
