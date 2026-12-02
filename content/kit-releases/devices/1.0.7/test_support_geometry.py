import copy
import unittest

from lab import gait
from support_geometry import FIXTURES, convex_hull, distance_to_segment, estimate, inspect, load


class SupportGeometryTests(unittest.TestCase):
    def test_alternating_and_full_contacts_match_expected_geometry(self):
        result = inspect(load(FIXTURES / "support-baseline.json"))
        self.assertEqual(result, load(FIXTURES / "expected-support.json"))
        self.assertEqual([len(frame["observed_contacts"]) for frame in result["frames"]], [3, 6, 3, 6])
        self.assertEqual([frame["geometry_evidence"] for frame in result["frames"]], ["clear_inside"] * 4)

    def test_same_side_groups_can_pass_number_check_but_not_geometry(self):
        result = inspect(load(FIXTURES / "support-same-side.json"))
        self.assertTrue(gait({"support_phases": [[1, 2, 3], [4, 5, 6]],
                              "workspace_mm": 30, "targets_mm": [15, 0, -15]})["ready"])
        self.assertEqual([frame["signed_distance_mm"] for frame in result["frames"][::2]], [-45, -45])
        self.assertEqual(result["frames"][0]["geometry_evidence"], "clear_outside")

    def test_both_sides_of_the_boundary_can_be_uncertain(self):
        report = inspect(load(FIXTURES / "support-edge.json"))
        self.assertEqual([frame["region"] for frame in report["frames"]], ["inside", "edge", "outside"])
        self.assertEqual([frame["signed_distance_mm"] for frame in report["frames"]], [2, 0, -2])
        self.assertTrue(all(frame["geometry_evidence"] == "within_observation_band" for frame in report["frames"]))

    def test_hidden_and_collinear_supports_do_not_establish_a_region(self):
        report = inspect(load(FIXTURES / "support-occluded.json"))
        self.assertEqual(report["frames"][1]["unknown_contacts"], ["RM"])
        self.assertEqual(report["frames"][1]["geometry_evidence"], "contact_hidden")
        self.assertIsNone(report["frames"][1]["signed_distance_mm"])
        polygon = convex_hull([(-1, 0), (0, 0), (1, 0)])
        self.assertEqual(estimate(polygon, (0, 0), 4), ("no_area", None, "insufficient_support"))

    def test_distance_clamps_to_a_segment_endpoint(self):
        self.assertAlmostEqual(distance_to_segment((0, 0), (0, 10), (3, 14)), 5)

    def test_input_does_not_supply_fabricated_field_data_or_duplicate_times(self):
        current = load(FIXTURES / "support-baseline.json")
        altered = copy.deepcopy(current)
        altered["scope"] = "station"
        with self.assertRaisesRegex(ValueError, "classroom"):
            inspect(altered)
        current["frames"][1]["time_ms"] = 0
        with self.assertRaisesRegex(ValueError, "increasing"):
            inspect(current)


if __name__ == "__main__":
    unittest.main()
