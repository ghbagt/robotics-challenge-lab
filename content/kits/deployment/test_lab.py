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

    def test_authorization_gates_host_match(self):
        data = {"instructor_fingerprint": "SHA256:FixtureOne", "client_fingerprint": "SHA256:FixtureOne",
                "authorized": False}
        self.assertTrue(run("ssh", data)["identity_match"])
        self.assertFalse(run("ssh", data)["may_proceed"])
        data["client_fingerprint"] = "SHA256:FixtureTwo"
        self.assertFalse(run("ssh", data)["identity_match"])

    def test_report_rejects_empty_trace(self):
        with self.assertRaises(ValueError):
            run("minipi-rl", {"dt_s": 0.01, "trace": []})

    def test_reproduction_tracks_all_changed_parameters(self):
        result = run("project-repro", {"commit": "1234567", "baseline": {"seed": 1, "gain": 1},
                                       "updated": {"seed": 2, "gain": 2}})
        self.assertFalse(result["controlled"])
        self.assertEqual(result["changed_parameters"], ["gain", "seed"])

    def test_seeded_trace_round_trip(self):
        from mini_balance_trace import run as simulate
        data = simulate(7, 2.0, 20)
        self.assertEqual(data, simulate(7, 2.0, 20))
        self.assertEqual(run('minipi-rl', data)['duration_s'], 1.0)

if __name__ == '__main__':
    unittest.main()
