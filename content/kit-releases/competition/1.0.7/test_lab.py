import copy
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

from lab import ROOT, SCOPE, artifacts, experiment, export, read_json, verify, version_info
from route import simulate


class ClassroomTests(unittest.TestCase):
    def setUp(self):
        self.case = read_json(ROOT / "fixtures" / "rookie-scrimmage.json")

    def test_reference_recomputes_four_runs(self):
        results, traces, summary = experiment(self.case)
        self.assertEqual(summary, read_json(ROOT / "fixtures" / "expected.json")["rookie-scrimmage"])
        self.assertEqual([r["elapsed_ms"] for r in results], [2500, 2500, 2500, 1200])
        self.assertEqual([r["checkpoints"] for r in results], [3, 3, 3, 1])
        self.assertEqual([r["score"] for r in results], [9, 9, 9, 1])
        self.assertEqual(len(traces), 4)
        for result in results:
            events = traces[result["run_id"]]
            self.assertEqual([row["i"] for row in events], list(range(result["event_count"])))
            self.assertTrue(all(row["scope"] == SCOPE and row["run_id"] == result["run_id"] for row in events))
        fault = traces["variation-01"]
        self.assertEqual(fault[-2]["attempted_cell"], [3, 2])
        self.assertEqual(fault[-1]["cell"], [2, 2])
        self.assertEqual(fault[-1]["event"], "safe_halt")

    def test_plan_can_detour_without_changing_scoring_or_board(self):
        case = copy.deepcopy(self.case)
        case["controller"] = [
            {"op": "move", "cells": 2}, {"op": "turn", "degrees": 90},
            {"op": "move", "cells": 2}, {"op": "turn", "degrees": -90},
            {"op": "move", "cells": 2}, {"op": "turn", "degrees": -90},
            {"op": "move", "cells": 2}, {"op": "turn", "degrees": 90},
            {"op": "move", "cells": 2}, {"op": "stop"},
        ]
        results, _, summary = experiment(case)
        self.assertEqual(summary, {"baseline_passes": 3, "baseline_score_mean": 9.0,
                                  "variation_status": "passed", "variation_score": 9})
        self.assertEqual([r["elapsed_ms"] for r in results], [5100] * 4)

    def test_deadline_and_blocked_boundaries(self):
        arena, rules, plan = (self.case[name] for name in ("arena", "rules", "controller"))
        for limit, expected_status in ((2500, "passed"), (2499, "timeout")):
            with self.subTest(limit=limit):
                result, events = simulate(arena, {**rules, "timeout_ms": limit}, plan)
                self.assertEqual(result["status"], expected_status)
                self.assertEqual(result["elapsed_ms"], limit)
                self.assertEqual(result["score"], 9 if expected_status == "passed" else 4)
                if expected_status == "timeout":
                    self.assertEqual(events[-2]["event"], "timeout")
        result, events = simulate(arena, rules, [{"op": "turn", "degrees": 180}, {"op": "move", "cells": 1}])
        self.assertEqual(result["status"], "blocked")
        self.assertEqual(result["final_cell"], [0, 2])
        self.assertEqual(events[-2]["obstacle"], "boundary")
        self.assertEqual(result["score"], 0)

    def test_unordered_or_missing_stop_never_gets_bonus(self):
        arena, rules, plan = (self.case[name] for name in ("arena", "rules", "controller"))
        result, _ = simulate({**arena, "targets": [[4, 2], [2, 2], [6, 2]]}, rules, plan)
        self.assertEqual((result["status"], result["checkpoints"], result["score"]), ("invalid_stop", 1, 2))
        result, _ = simulate(arena, rules, plan[:-1])
        self.assertEqual((result["status"], result["score"]), ("missing_stop", 6))
        result, _ = simulate(arena, rules, [*plan, {"op": "turn", "degrees": 90}])
        self.assertEqual((result["status"], result["score"]), ("invalid_stop", 6))

    def test_rejects_multiple_variations_or_unsafe_ids(self):
        invalid = [
            {"variation": {"type": "add_obstacle", "cell": [3, 2], "extra": [3, 4]}},
            {"variation": {"type": "add_obstacle", "cell": [2, 2]}},
            {"runs": {"baseline": ["../elsewhere", "a", "b"], "variation": "c"}},
            {"runs": {"baseline": ["a", "b", "com1"], "variation": "c"}},
            {"runs": {"baseline": ["a", "b", "c"], "variation": "a"}},
            {"controller": [{"op": "move", "cells": True}]},
        ]
        for override in invalid:
            with self.subTest(override=override), self.assertRaises(ValueError):
                experiment({**self.case, **override})

    def test_verified_bundle_and_tamper_detection(self):
        version = version_info(None)
        report, files = artifacts(self.case, version)
        with TemporaryDirectory(dir=ROOT) as temp:
            path = Path(temp) / "evidence"
            export(files, path)
            self.assertEqual(verify(path, version), report)
            with self.assertRaises(FileExistsError):
                export(files, path)
            trace = path / "runs" / "variation-01.jsonl"
            original = trace.read_bytes()
            trace.write_bytes(original.replace(b'"blocked"', b'"changed"', 1))
            with self.assertRaisesRegex(ValueError, "Evidence differs from replay"):
                verify(path, version)
            trace.write_bytes(original)
            (path / "extra.txt").write_text("unknown", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "missing or extra"):
                verify(path, version)

    def test_archive_source_and_mode_binding(self):
        kit = {"id": "competition", "lessonId": "rookie-scrimmage", "version": "1.0.7", "mode": "simulation"}
        with TemporaryDirectory(dir=ROOT) as temp:
            original = Path(temp) / "test.zip"
            with ZipFile(original, "w") as bundle:
                bundle.writestr("KIT.json", json.dumps(kit))
                for name in ("lab.py", "route.py"):
                    bundle.write(ROOT / name, name)
            self.assertRegex(version_info(original)["archive_sha256"], r"^[a-f0-9]{64}$")
            with ZipFile(original, "w") as bundle:
                bundle.writestr("KIT.json", json.dumps({**kit, "mode": "hardware"}))
            with self.assertRaisesRegex(ValueError, "original 1.0.7 simulation ZIP"):
                version_info(original)
            with ZipFile(original, "w") as bundle:
                bundle.writestr("KIT.json", json.dumps(kit))
                bundle.writestr("lab.py", "changed code")
                bundle.write(ROOT / "route.py", "route.py")
            with self.assertRaisesRegex(ValueError, "differs from the running source"):
                version_info(original)


if __name__ == "__main__":
    unittest.main()
