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

    def test_joint_failure_identifies_frame(self):
        result = run("rosman-actions", {"frames": [{"a": 5}, {"b": 0}], "limits": {"a": [0, 4]}})
        self.assertEqual(result["unsafe"], [{"frame": 1, "joint": "a"}, {"frame": 2, "joint": "b"}])

    def test_image_wrong_target_is_rejected(self):
        example = "a" * 64
        result = run("image-setup", {"sha256": example, "reference": example,
                   "target_asset": "wrong-card", "approved_target": "training-card"})
        self.assertTrue(result["checksum_ok"])
        self.assertFalse(result["ready"])

    def test_watchdog_boundary_and_invalid_clock(self):
        update = {"requested": {"linear_x": 0.06, "angular_z": 0}, "now_s": 0.5,
                  "last_update_s": 0.25, "timeout_s": 0.25}
        self.assertTrue(run("minipi-motion", update)["stale"])
        update["last_update_s"] = 0.6
        with self.assertRaises(ValueError):
            run("minipi-motion", update)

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
