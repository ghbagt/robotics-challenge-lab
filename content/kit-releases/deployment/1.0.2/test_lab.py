import json
from pathlib import Path
import unittest

from course_report import format_report
from lab import public_fingerprint, read_text, run, valid_fingerprint
from vpn_loopback import exercise


ROOT = Path(__file__).with_name("fixtures")


def document(name):
    return json.loads(read_text(ROOT / name))


class IdentityEvidenceTests(unittest.TestCase):
    def test_fixture_output_matches(self):
        for lesson, expected in document("expected.json").items():
            with self.subTest(lesson=lesson):
                self.assertEqual(run(lesson, document(lesson + ".json")), expected)

    def test_public_blob_matches_known_openssh_fingerprint(self):
        raw = read_text(ROOT / "offline-host.pub")
        self.assertEqual(public_fingerprint(raw), document("ssh.json")["instructor_fingerprint"])
        with self.assertRaises(ValueError):
            public_fingerprint("ssh-ed25519 AAAA fixture")
        with self.assertRaises(ValueError):
            public_fingerprint(raw + raw)

    def test_mismatch_and_authorization_never_allow_proceeding(self):
        self.assertEqual(run("ssh", document("ssh-mismatch.json")),
                         {"identity_match": False, "may_proceed": False})
        data = document("ssh.json")
        data["authorized"] = "true"
        self.assertEqual(run("ssh", data), {"identity_match": True, "may_proceed": False})

    def test_fingerprint_requires_canonical_complete_digest(self):
        digest = document("ssh.json")["instructor_fingerprint"]
        self.assertTrue(valid_fingerprint(digest))
        self.assertFalse(valid_fingerprint(digest[:-1]))
        self.assertFalse(valid_fingerprint(digest[:-1] + "9"))
        self.assertFalse(valid_fingerprint(0))

    def test_only_expected_page_body_counts(self):
        self.assertFalse(run("vpn", document("vpn-login.json"))["observed_authorized_access"])
        data = document("vpn.json")
        data["after"]["resource_alias"] = "a-different-resource"
        self.assertEqual(run("vpn", data),
                         {"same_resource": False, "access_changed": False, "observed_authorized_access": False})
        data = document("vpn.json")
        data["before"] = {"resource_alias": "training-check", "status": None, "result": "no_response"}
        self.assertTrue(run("vpn", data)["observed_authorized_access"])

    def test_observations_reject_inconsistent_or_invalid_input(self):
        data = document("vpn.json")
        data["after"]["status"] = 403
        with self.assertRaises(ValueError):
            run("vpn", data)
        data["after"]["status"] = True
        with self.assertRaises(ValueError):
            run("vpn", data)

    def test_loopback_observes_exact_page_redirect_and_login(self):
        for variant, status, result in [
            ("ready", 200, "course_page"), ("login", 200, "login_page"), ("redirect", 302, "redirect")
        ]:
            with self.subTest(variant=variant):
                record = exercise(variant)
                self.assertEqual(record["before"]["status"], 403)
                self.assertEqual(record["after"]["status"], status)
                self.assertEqual(record["after"]["result"], result)
                self.assertEqual(run("vpn", record)["observed_authorized_access"], variant == "ready")

    def test_sample_report_is_labelled_and_separate_from_submission(self):
        data = document("ssh-report.example.json")
        with self.assertRaises(ValueError):
            format_report("ssh", data)
        self.assertIn("离线示例", format_report("ssh", data, sample=True))

    def test_ssh_report_uses_only_known_relative_paths_and_fields(self):
        data = document("ssh-report.example.json")
        data.update({"source": "course_assigned", "challenge": "DEADBEEF", "unrecognized": "example@invalid"})
        report = format_report("ssh", data)
        self.assertIn("DEADBEEF", report)
        self.assertIn("lab-practice/connection-check.txt", report)
        self.assertNotIn("example@invalid", report)
        for path in ("../check.txt", "/home/example/check.txt", "C:\\work\\check.txt"):
            data["relative_path"] = path
            with self.assertRaises(ValueError):
                format_report("ssh", data)

    def test_vpn_report_retains_failed_result_and_omits_fake_success(self):
        data = document("vpn-report.example.json")
        data["after"]["result"] = "login_page"
        result = format_report("vpn", data, sample=True)
        self.assertIn("未观察到指定课程内容", result)
        self.assertIn("HTTP 200", result)
        self.assertNotIn("CHECK_SAMPLE", result)


if __name__ == "__main__":
    unittest.main()
