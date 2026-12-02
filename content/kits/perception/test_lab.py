import json
from pathlib import Path
import unittest

from lab import ENTRIES, run

ROOT = Path(__file__).parent / "fixtures"


class ReferenceCases(unittest.TestCase):
    def test_all_fixtures_have_expected_outputs(self):
        expected = json.loads((ROOT / "expected.json").read_text(encoding="utf-8"))
        self.assertEqual(set(ENTRIES), set(expected))
        for lesson, wanted in expected.items():
            with self.subTest(lesson=lesson):
                value = json.loads((ROOT / (lesson + ".json")).read_text(encoding="utf-8"))
                self.assertEqual(run(lesson, value), wanted)

    def test_route_reports_first_collision(self):
        data = {"width": 2, "height": 1, "start": [0, 0], "heading": "E",
                "walls": [[1, 0]], "targets": [[1, 0]],
                "plan": [{"op": "move", "cells": 1}, {"op": "stop"}]}
        self.assertEqual(run("rookie-route", data)["reason"], "blocked")

    def test_line_and_mask_reject_inconsistent_inputs(self):
        with self.assertRaises(ValueError):
            run("vision-line", {"points": [[1, 1], [1, 1]]})
        with self.assertRaises(ValueError):
            run("vision-hsv", {"width": 2, "height": 2, "pixels": []})

    def test_no_target_has_null_centroid(self):
        result = run("vision-hsv", {"width": 1, "height": 1, "pixels": [[0, 255, 0]],
                                   "hue_ranges": [[0, 10]], "v_min": 0.5, "s_min": 0.5})
        self.assertIsNone(result["cx"])
        self.assertEqual(result["selected"], 0)

if __name__ == '__main__':
    unittest.main()
