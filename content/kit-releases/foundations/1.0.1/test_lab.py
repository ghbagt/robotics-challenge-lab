import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
import unittest

from git_snapshot import FIXTURE, ROOT, exercise, git
from lab import revision


class SnapshotTests(unittest.TestCase):
    def test_portable_model(self):
        wanted = json.loads((ROOT / "fixtures/expected.json").read_text(encoding="utf-8"))["git"]
        source = json.loads((ROOT / "fixtures/git.json").read_text(encoding="utf-8"))
        self.assertEqual(revision(source), wanted)
        with self.assertRaises(ValueError):
            revision({"changed": ["README.md"], "staged": ["notes.local.txt"]})

    @unittest.skipUnless(shutil.which("git"), "Git CLI required for actual repo checks")
    def test_first_commit_keeps_staged_snapshot_and_peer_uses_exact_object(self):
        with TemporaryDirectory(prefix="git-test-", dir=ROOT) as name:
            work = Path(name)
            rates = json.loads(FIXTURE.read_text(encoding="utf-8"))
            report = exercise(work, **rates)
            selected = report["selected_commit"]
            self.assertEqual(report["baseline"]["files"], ["README.md"])
            self.assertEqual(report["before_commit"]["short_status"], ["MM README.md", "?? notes.local.txt"])
            self.assertEqual(report["after_selected_commit"]["short_status"], [" M README.md", "?? notes.local.txt"])
            self.assertIn("+sensor_rate_hz=10", report["staged_diff"])
            self.assertIn("+sensor_rate_hz=5", report["unstaged_diff"])
            self.assertEqual(selected["files"], ["README.md"])
            self.assertEqual(selected["recorded_readme"], "sensor_rate_hz=10")
            self.assertEqual(report["later_commit"]["recorded_readme"], "sensor_rate_hz=5")
            self.assertEqual(git(work / "practice", "show", selected["id"] + ":README.md"), "sensor_rate_hz=10")
            self.assertEqual(git(work / "peer", "rev-parse", "HEAD"), selected["id"])
            self.assertEqual(report["independent_checkout"], {
                "id": selected["id"], "readme": "sensor_rate_hz=10", "clean": True, "notes_present": False, "remotes": [],
            })

    @unittest.skipUnless(shutil.which("git"), "Git CLI required for actual repo checks")
    def test_new_values_make_a_distinct_history(self):
        with TemporaryDirectory(prefix="git-variant-", dir=ROOT) as name:
            report = exercise(Path(name), 30, 15, 8)
            self.assertEqual(report["before_commit"]["head"], "sensor_rate_hz=30")
            self.assertEqual(report["independent_checkout"]["readme"], "sensor_rate_hz=15")
            self.assertEqual(report["later_commit"]["recorded_readme"], "sensor_rate_hz=8")

    def test_invalid_values_issue_no_git_operations(self):
        with TemporaryDirectory(prefix="git-invalid-", dir=ROOT) as name:
            work = Path(name)
            for rates in ((20, 20, 5), (0, 10, 5), (20, 61, 5), (20, 10., 5)):
                with self.subTest(rates=rates), self.assertRaises(ValueError):
                    exercise(work, *rates)
            self.assertEqual(list(work.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
