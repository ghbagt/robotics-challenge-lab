"""Independent archive, replay and field evidence checks. Run with python -m unittest."""

import csv
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from zipfile import ZipFile

from extract_archive import pinned_file
from lab import ARCHIVE, run
from telemetry import audit_sequence, check_window, read_distances, read_events


class ArchivedCourse(TestCase):
    def test_archive_source_projection(self):
        provenance = json.loads((ARCHIVE / "provenance.json").read_text(encoding="utf-8"))
        self.assertEqual(provenance["run_local_date"], "2026-05-31")
        self.assertEqual((provenance["source_event_rows"], provenance["source_distance_rows"]), (186, 48))
        for name, expected in provenance["projected_sha256"].items():
            self.assertEqual(hashlib.sha256((ARCHIVE / name).read_bytes()).hexdigest(), expected)
        with self.assertRaisesRegex(ValueError, 'SHA-256 mismatch'):
            pinned_file(ARCHIVE / "events.jsonl", next(iter(provenance["sources"].values())))

    def test_distance_counts_and_units(self):
        result = run("slalom-prepare")
        self.assertEqual(result["observation_count"], 48)
        self.assertEqual([row["accepted"] for row in result["missions"]], [14, 27])
        self.assertEqual(result["rejection_reasons"], {"jump_increase": 3, "low_quality_increase": 4})
        self.assertEqual([row["min_filtered_distance_cm"] for row in result["missions"]], [91.683, 102.419])
        self.assertIsNone(result["body_clearance_cm"])

    def test_confirmations_match_archived_controller_and_offline_change(self):
        baseline = run("slalom-prepare")["confirmation_windows"]
        self.assertEqual([row["confirmed"] for row in baseline], [False, True, True])
        self.assertTrue(all(row["confirmed"] == row["recorded_confirmed"] for row in baseline))
        variant = run("slalom-prepare", alternate_margin=35)
        self.assertEqual(variant["analysis_mode"], "what_if_margin")
        self.assertEqual([row["confirmed"] for row in variant["confirmation_windows"]], [True, True, True])
        self.assertEqual([row["recorded_confirmed"] for row in variant["confirmation_windows"]], [False, True, True])

    def test_confirmation_inclusive_boundary_and_required_sample_count(self):
        row = {"threshold_cm": 95, "margin_cm": 5, "required_samples": 2,
               "samples_cm": [75, 100], "max_sample_cm": 100, "confirmed": True}
        self.assertTrue(check_window(row)["confirmed"])
        self.assertFalse(check_window({**row, "required_samples": 3})["confirmed"])
        self.assertFalse(check_window(row, alternate_margin=4.99)["confirmed"])
        with self.assertRaisesRegex(ValueError, "logged maximum"):
            check_window({**row, "max_sample_cm": 99})

    def test_order_and_observed_software_duration(self):
        result = run("slalom-video")
        self.assertTrue(result["controller_trace_complete"])
        self.assertEqual(result["completed_bypasses"], ["red", "blue"])
        self.assertEqual(result["target_loss_events"], 1)
        self.assertAlmostEqual(result["software_segment_ms"], 28141.402, places=3)
        self.assertEqual(result["field_release"], "awaiting_on_site_review")

    def test_missing_stop_and_false_confirmation_fail_replay(self):
        events = read_events(ARCHIVE / "events.jsonl")
        invalid = audit_sequence([row for row in events if row["event"] != "final_stand_done"])
        self.assertFalse(invalid["controller_trace_complete"])
        self.assertFalse(invalid["stand_recorded"])
        window = next(row for row in events if row["event"] == "turn_threshold_confirm_done")
        invalid = audit_sequence([{**row, "confirmed": True} if row is window else row for row in events])
        self.assertFalse(invalid["controller_trace_complete"])
        self.assertTrue(any(issue.startswith("confirmation_disagrees") for issue in invalid["issues"]))

    def test_malformed_motion_timestamps_and_distance_rows(self):
        with TemporaryDirectory(dir=ARCHIVE.parent) as directory:
            work = Path(directory)
            source = work / "backwards.jsonl"
            source.write_text('{"time_ms":5,"event":"final_done","mission_index":2}\n'
                              '{"time_ms":4,"event":"competition_done","mission_index":2}\n', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, 'nondecreasing'):
                read_events(source)
            with (ARCHIVE / "distances.csv").open(encoding="utf-8", newline="") as stream:
                header, row, *_ = csv.reader(stream)
            with (work / "bad.csv").open("w", encoding="utf-8", newline="") as stream:
                writer = csv.writer(stream)
                writer.writerows([header, row, row])
            with self.assertRaisesRegex(ValueError, 'repeated vision frame'):
                read_distances(work / "bad.csv")

    def test_exact_archive_and_distinct_new_evidence_for_hardware_variant(self):
        if not (ARCHIVE.parents[1] / "hardware" / "capture.py").exists():
            self.skipTest("the field utility is in the hardware ZIP")
        from hardware.capture import FIELDS, descriptor

        with TemporaryDirectory(dir=ARCHIVE.parent) as directory:
            work = Path(directory)
            archive = work / "candidate.zip"
            with ZipFile(archive, "w") as bundle:
                bundle.writestr("KIT.json", json.dumps({"id": "competition", "mode": "hardware", "version": "1.0.2", "lessonId": "slalom-video"}))
            log = work / "现场样例.log"
            log.write_text("Only a unit-test fixture.", encoding="utf-8")
            station = {**dict.fromkeys(FIELDS, "fixture"), "model": "Mini Pi+", "recorded_at": "2026-11-30T09:00:00+08:00", "outcome": "aborted"}
            result = descriptor(station, archive, [log], "slalom-video")
            self.assertEqual(result["package_sha256"], hashlib.sha256(archive.read_bytes()).hexdigest())
            self.assertEqual(result["evidence"], [{"name": log.name, "sha256": hashlib.sha256(log.read_bytes()).hexdigest()}])
            with self.assertRaisesRegex(ValueError, "exact|original"):
                descriptor(station, archive, [log], "slalom-prepare")
            with self.assertRaisesRegex(ValueError, "Archived teaching data"):
                descriptor(station, archive, [ARCHIVE / "events.jsonl"], "slalom-video")
