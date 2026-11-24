"""Migration contract checks; native behavior is tested by NodProductionTests."""
import json
from pathlib import Path
import unittest

HERE = Path(__file__).parent

class NodProductionTest(unittest.TestCase):
    def test_all_native_blueprint_slots_are_bound_once(self):
        rows = json.loads((HERE / "nod-production.json").read_text())["blueprints"]
        self.assertEqual([r["index"] for r in rows], list(range(20)))
        self.assertEqual(len({r["product"] for r in rows}), 20)
        self.assertTrue(all(r["queue"] in {"primary", "support"} for r in rows))
        self.assertTrue(all(type(r[k]) is int and r[k] >= 0 for r in rows for k in ["minerals", "vespene"]))

    def test_galaxy_binding_table_matches_the_reviewable_source_receipt(self):
        source = (HERE / "NodProduction.galaxy").read_text()
        rows = json.loads((HERE / "nod-production.json").read_text())["blueprints"]
        for r in rows:
            i = r["index"]
            with self.subTest(product=r["product"]):
                for variable, value in [("Product", '"' + r["product"] + '"'),
                                        ("BuildAbility", '"' + r["ability"] + '"'),
                                        ("Support", str(r["queue"] == "support").lower()),
                                        ("Minerals", str(r["minerals"])), ("Vespene", str(r["vespene"]))]:
                    self.assertEqual(source.count(f"libCAI1_Nod{variable}[{i}] = {value};"), 1)

    def test_adapter_has_no_unbudgeted_orders_threads_or_map_scans(self):
        source = (HERE / "NodProduction.galaxy").read_text()
        for call in ["UnitIssueOrder", "Wait", "TriggerExecute", "TriggerCreate", "RegionEntireMap"]:
            self.assertNotRegex(source, r"\b" + call + r"\s*\(")
        self.assertNotIn("libCAI2_gv_", source)
        self.assertIn("libCAI2_gf_TrySpendScan(p)", source)
        self.assertIn("libCAI2_gf_TryAbility(p, builder,", source)

if __name__ == "__main__":
    unittest.main()
