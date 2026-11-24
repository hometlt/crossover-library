"""Adapter contract checks; these do not prove SC2 navigation or native execution."""
import copy
import unittest

from topology import generate_topology


def navigation():
    return {
        "version": 1, "width": 32, "height": 32,
        "expansions": [{"id": "B1", "position": [8, 8], "placementState": "AVAILABLE",
                        "mineralIds": ["M1"], "geyserIds": []}],
        "nodes": [{"id": "N1", "position": [8, 8]}, {"id": "N2", "position": [12, 8]}],
        "blockers": [{"id": "M1", "x": 8, "y": 13}],
        "edges": [{"id": "E1", "from": "N1", "to": "N2", "type": "GROUND",
                   "distance": 4, "path": [[8, 8], [12, 8]], "enabledCondition": "always",
                   "blockerIds": [], "requiredCapabilities": [],
                   "destructionHP": 0, "mineralAmount": 0, "traversalWidth": 2}],
    }


class TopologyAdapterTests(unittest.TestCase):
    def test_unknown_input_and_ambiguous_resources_refuse(self):
        for mutate in (
            lambda n: n.update(version=2),
            lambda n: n.update(width=True),
            lambda n: n["edges"][0].update(to="missing"),
            lambda n: n["expansions"][0].update(mineralIds=["M1", "M1"]),
            lambda n: n["blockers"][0].update(x=float("nan")),
        ):
            value = copy.deepcopy(navigation())
            mutate(value)
            with self.assertRaises(ValueError):
                generate_topology(value)

    def test_conditional_edges_remain_conditional(self):
        value = navigation()
        value["edges"][0].update(type="DESTRUCTIBLE", enabledCondition="blockers",
                                  blockerIds=["rock"], requiredCapabilities=["destroy"], destructionHP=2000)
        output = generate_topology(value)
        self.assertIn('/condition", "blockers"', output)
        self.assertIn('/requiredCapabilities/0", "destroy"', output)
        self.assertIn('/blockerIds/0", "rock"', output)
        self.assertLess(output.index("LoadTopologyChunk0();"), output.index("libCCAI_TopologyReady = true"))

    def test_unconfigured_build_has_no_required_map_data(self):
        self.assertEqual(generate_topology(None), "void libCCAI_gf_LoadMapTopology() {}\n")


if __name__ == "__main__":
    unittest.main()
