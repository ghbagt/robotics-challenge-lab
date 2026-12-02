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

    def test_scene_stops_at_equal_timeout(self):
        self.assertEqual(run("raicom-scene", {"visible": False, "since_valid_s": 2,
                                               "timeout_s": 2})["action"], "stop")

    def test_bad_video_frame_order_is_rejected(self):
        with self.assertRaises(ValueError):
            run("sprint-prepare", {"start_frame": 20, "finish_frame": 15, "fps": 25})

    def test_evidence_events_have_order(self):
        result = run("raicom-video", {"trace": [{"event": "observe", "time_s": 0},
                                               {"event": "preflight", "time_s": 1}]})
        self.assertEqual(result["missing_in_order"], ["observe", "perform", "stop", "review"])

    def test_embodied_checks_safety_first(self):
        self.assertEqual(run("embodied-task", {"safety_ok": False, "target_valid": True,
                                                "finished": True})["next"], "stop")

    def test_field_descriptor_calculates_hashes(self):
        from hashlib import sha256
        if not (ROOT.parent / 'hardware' / 'capture.py').exists():
            self.skipTest('field evidence helper is shipped in the hardware ZIP')
        from hardware.capture import descriptor

        archive = ROOT.parent / "requirements.lock"
        evidence = ROOT / "expected.json"
        keys = ("model", "asset_id", "firmware", "os", "ros", "controller", "station",
                "recorded_at", "operator", "conditions", "criteria")
        data = {key: "fixture" for key in keys}
        data["outcome"] = "aborted"
        result = descriptor(data, archive, [evidence])
        self.assertEqual(result["outcome"], "aborted")
        self.assertEqual(result["package_sha256"], sha256(archive.read_bytes()).hexdigest())
        self.assertEqual(result["evidence"][0]["sha256"], sha256(evidence.read_bytes()).hexdigest())


if __name__ == '__main__':
    unittest.main()
