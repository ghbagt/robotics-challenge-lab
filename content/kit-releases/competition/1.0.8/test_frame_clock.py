import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from build_timing_fixture import animation, DELAYS_MS
from frame_clock import FIXTURES, analyze, read_source


class FrameClockTests(unittest.TestCase):
    def setUp(self):
        self.source = read_source(FIXTURES / "sprint-variable.png")

    def test_real_apng_reports_the_same_as_release(self):
        expected = json.loads((FIXTURES / "expected-timing.json").read_text(encoding="utf-8"))
        self.assertEqual(analyze(self.source, 1, 5), expected)
        self.assertEqual(expected["elapsed_s"], .58)
        self.assertEqual(expected["uniform_assumption_s"], .515)
        self.assertTrue(expected["variable_frame_intervals"])
        self.assertEqual(animation(DELAYS_MS), self.source)

    def test_change_one_delay_inside_or_after_the_measured_interval(self):
        for frame, expected in ((2, .68), (6, .58)):
            delays = list(DELAYS_MS)
            delays[frame] += 100
            with self.subTest(frame=frame):
                self.assertEqual(analyze(animation(delays), 1, 5)["elapsed_s"], expected)

    def test_same_frame_and_out_of_order_selection(self):
        self.assertEqual(analyze(self.source, 5, 5)["elapsed_s"], 0)
        for selection in ((5, 1), (1, 8), (-1, 2)):
            with self.subTest(selection=selection), self.assertRaises(ValueError):
                analyze(self.source, *selection)

    def test_corrupt_or_static_png_cannot_be_used_as_an_animation(self):
        altered = bytearray(self.source)
        altered[24] ^= 1
        with self.assertRaisesRegex(ValueError, "CRC"):
            analyze(bytes(altered), 1, 5)
        with self.assertRaisesRegex(ValueError, "course APNG"):
            analyze(read_source(FIXTURES.parent / "figures/sprint-start.png"), 0, 0)

    def test_probe_export_requires_real_presented_timestamp_fields(self):
        probe = read_source(FIXTURES / "probe-example.json")
        result = analyze(probe, 1, 5, is_probe=True)
        self.assertEqual((result["scope"], result["elapsed_s"]), ("ffprobe_timestamp_export", .58))
        for frames in ([{"best_effort_timestamp_time": "0.000000"}], [{"pts_time": "0.1"}, {"pts_time": "0.1"}]):
            with self.subTest(frames=frames), self.assertRaises(ValueError):
                analyze(json.dumps({"frames": frames}).encode(), 0, 0, is_probe=True)

    def test_cli_rebuilds_new_folder_without_overwriting(self):
        with TemporaryDirectory(dir=FIXTURES.parent) as folder:
            target = Path(folder) / "generated"
            run = [sys.executable, "-B", "build_timing_fixture.py", str(target)]
            first = subprocess.run(run, cwd=FIXTURES.parent, capture_output=True, check=False)
            self.assertEqual(first.returncode, 0)
            self.assertEqual((target / "sprint-variable.png").read_bytes(), self.source)
            self.assertEqual(subprocess.run(run, cwd=FIXTURES.parent, capture_output=True, check=False).returncode, 2)


if __name__ == "__main__":
    unittest.main()
