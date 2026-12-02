"""Verify independent measurement and exercise boundaries without MuJoCo dependencies."""
from decimal import Decimal as D
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from analyze_amp import FIXTURES, LOGS, MANIFEST, analyze


class ArchiveAnalysisTests(unittest.TestCase):
    def test_full_window_matches_recorded_results(self):
        report = analyze(D("0"), D("5"))
        self.assertEqual(report["scope"], "archived_simulation_analysis")
        self.assertEqual(report["window"]["control_cycles"], 250)
        self.assertEqual([row["requested_vx_m_s"] for row in report["trials"]], [0., .25, .5])
        self.assertEqual([row["distance_x_m"] for row in report["trials"]], [.001399, 1.112563, 2.413803])
        self.assertEqual([row["maximum_tilt_deg"] for row in report["trials"]], [1.065234, 8.727001, 11.391965])

    def test_window_uses_start_position_and_excludes_start_from_statistics(self):
        report = analyze(D("0.02"), D("0.04"))
        self.assertEqual(report["window"]["control_cycles"], 1)
        for name, row in zip(LOGS, report["trials"], strict=True):
            trace = json.loads((FIXTURES / name).read_text(encoding="utf-8"))["trace"]
            displacement = trace[2]["x_m"] - trace[1]["x_m"]
            self.assertEqual(row["distance_x_m"], round(displacement, 6))
            self.assertEqual(row["maximum_tilt_deg"], round(trace[2]["tilt_deg"], 6))
            self.assertEqual(row["mean_vx_minus_command_m_s"], round(displacement / .02 - row["requested_vx_m_s"], 6))

    def test_boundaries_fail_without_fabricating_samples(self):
        for start, end in (("0", "0.01"), ("0.01", "2"), ("1", "1"), ("3", "2"), ("1.00000000000000000000000000001", "2"),
                           ("-0.02", "1"), ("1", "5.02"), ("NaN", "1")):
            with self.subTest(start=start, end=end), self.assertRaises(ValueError):
                analyze(D(start), D(end))

    def test_exact_bytes_are_rejected_if_changed(self):
        with TemporaryDirectory(dir=FIXTURES.parent) as path:
            scratch = Path(path)
            for name in (*LOGS, MANIFEST):
                shutil.copyfile(FIXTURES / name, scratch / name)
            with (scratch / LOGS[1]).open("ab") as file:
                file.write(b"\n")
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                analyze(D("0"), D("5"), fixtures=scratch)

    def test_student_json_is_created_once(self):
        with TemporaryDirectory(dir=FIXTURES.parent) as path:
            output = Path(path) / "my-evidence.json"
            args = [sys.executable, "-B", "analyze_amp.py", "--start-s", "1", "--end-s", "4", "--output", str(output)]
            run = subprocess.run(args, cwd=FIXTURES.parent, capture_output=True, check=False)
            self.assertEqual(run.returncode, 0)
            self.assertEqual(json.loads(output.read_text(encoding="utf-8"))["window"]["control_cycles"], 150)
            rerun = subprocess.run(args, cwd=FIXTURES.parent, capture_output=True, check=False)
            self.assertEqual(rerun.returncode, 2)


if __name__ == "__main__":
    unittest.main()
