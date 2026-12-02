import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import lab


class ReproductionTests(unittest.TestCase):
    def setUp(self):
        self.reference = lab.ROOT / "fixtures" / "reference"

    def test_reference_is_labelled_as_offline(self):
        expected = json.loads((lab.ROOT / "fixtures" / "expected.json").read_text(encoding="utf-8"))
        report = lab.summary("reference_fixture", lab.load_capture(self.reference), False)
        self.assertEqual(report, expected["project-repro"])
        self.assertFalse(report["source_rechecked"])
        self.assertEqual(report["observations"]["variant"][0]["travel_m"], "0.050")

    def test_changed_or_incomplete_output_cannot_match(self):
        output = lab.load_capture(self.reference)
        output["variant"] = output["variant"].replace(b"0.150 rad", b"0.120 rad")
        with self.assertRaisesRegex(ValueError, "variant"):
            lab.verify_outputs(output)
        output["variant"] = b""
        with self.assertRaisesRegex(ValueError, "variant"):
            lab.verify_outputs(output)

    def test_record_digests_persist_raw_newlines_and_reject_rewrites(self):
        outputs = {run: text.replace(b"\n", b"\r\n") for run, text in lab.load_capture(self.reference).items()}
        environment = {"python": "3.12.10", "system": "Test", "git": "git version fixture"}
        with tempfile.TemporaryDirectory(dir=lab.ROOT) as folder:
            capture = Path(folder) / "new-record"
            lab.save_capture(capture, outputs, environment)
            self.assertEqual(lab.load_capture(capture), outputs)
            self.assertEqual(lab.verify_outputs(outputs), lab.verify_outputs(lab.load_capture(self.reference)))
            with self.assertRaises(FileExistsError):
                lab.save_capture(capture, outputs, environment)
            (capture / "variant.txt").write_bytes(outputs["variant"] + b"\r\n")
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                lab.load_capture(capture)

    def test_forged_parameter_and_version_are_rejected(self):
        outputs = lab.load_capture(self.reference)
        environment = {"python": "3.12.10", "system": "Test", "git": "git version fixture"}
        with tempfile.TemporaryDirectory(dir=lab.ROOT) as folder:
            capture = Path(folder) / "new-record"
            lab.save_capture(capture, outputs, environment)
            manifest = capture / "record.json"
            row = json.loads(manifest.read_text(encoding="utf-8"))
            row["runs"]["variant"]["argv"] = ["--turn", "right", "--seconds", "1.0"]
            manifest.write_text(json.dumps(row), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "参数"):
                lab.load_capture(capture)

    def test_wrong_commit_never_reaches_execution(self):
        with tempfile.TemporaryDirectory(dir=lab.ROOT) as folder:
            checkout = Path(folder).resolve()
            with patch("lab.run_command", side_effect=[str(checkout).encode(), b"1" * 40]) as command:
                with self.assertRaisesRegex(ValueError, "提交"):
                    lab.capture(checkout)
                self.assertEqual(command.call_count, 2)

    def test_changed_working_tree_source_is_rejected_before_execution(self):
        with tempfile.TemporaryDirectory(dir=lab.ROOT) as folder:
            checkout = Path(folder).resolve()
            entry = checkout / lab.LOCK["entry"]
            entry.parent.mkdir(parents=True)
            entry.write_bytes(b"edited")
            git_outputs = [str(checkout).encode(), lab.LOCK["commit"].encode(), lab.LOCK["repository"].encode(), b"edited"]
            with patch("lab.run_command", side_effect=git_outputs) as command:
                with self.assertRaisesRegex(ValueError, "原始字节"):
                    lab.capture(checkout)
                self.assertEqual(command.call_count, 4)


if __name__ == "__main__":
    unittest.main()
