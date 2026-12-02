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

    def test_travel_direction_and_invalid_duration(self):
        from lab import travel
        self.assertAlmostEqual(travel(-0.2, 0.5), -0.1)
        self.assertEqual(travel(0.2, 0.0), 0)
        with self.assertRaises(ValueError):
            travel(0.1, -1.0)

    def test_decision_boundary_and_missing_target(self):
        from lab import decide
        self.assertEqual(decide(True, -0.1, 0.3), "stop")
        self.assertEqual(decide(True, 0.1, 0.5), "forward")
        self.assertEqual(decide(False, 3.0, 0.02), "search")

    def test_relative_path_boundary(self):
        with self.assertRaises(ValueError):
            run("linux", {"cwd": "/course", "file": "../different.txt"})

if __name__ == '__main__':
    unittest.main()
