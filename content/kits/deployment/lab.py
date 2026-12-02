"""Read-only comparisons for host verification, connectivity and reproduction."""
from math import isfinite
from re import fullmatch


def verify_host(data):
    expected = data["instructor_fingerprint"].strip()
    observed = data["client_fingerprint"].strip()
    valid = expected.startswith("SHA256:") and len(expected) > 9
    return {"identity_match": valid and expected == observed,
            "may_proceed": valid and expected == observed and data["authorized"] is True}


def verify_network(data):
    allowed = data["authorized"] is True
    same = data["before"]["resource_alias"] == data["after"]["resource_alias"]
    code = data["after"]["status"]
    appeared = data["before"]["status"] != 200 and code == 200
    return {"same_resource": same, "access_changed": same and appeared,
            "observed_authorized_access": allowed and same and code == 200}


def compare_reproduction(data):
    commit = data["commit"].lower()
    if not fullmatch(r"[0-9a-f]{7,40}", commit):
        raise ValueError("provide the literal git revision")
    baseline, updated = data["baseline"], data["updated"]
    keys = set(baseline) | set(updated)
    changed = sorted(key for key in keys if baseline.get(key) != updated.get(key))
    return {"commit": commit, "changed_parameters": changed, "controlled": len(changed) == 1}


def rl_report(data):
    """Aggregate an exported simulator trace independently of policy or viewer."""
    dt, trace = data["dt_s"], data["trace"]
    if not isinstance(dt, (int, float)) or not isfinite(dt) or dt <= 0 or not trace:
        raise ValueError("dt_s and a nonempty trace are required")
    safe = sum(frame["stable"] is True for frame in trace)
    reward = sum(float(frame["reward"]) for frame in trace)
    if not isfinite(reward):
        raise ValueError("reward must be finite")
    return {"duration_s": round(len(trace) * dt, 6), "stable_frames": safe,
            "success_rate": round(safe / len(trace), 4), "total_reward": round(reward, 4)}


ENTRIES = {
    'ssh': verify_host,
    'vpn': verify_network,
    'project-repro': compare_reproduction,
    'minipi-rl': rl_report,
}

def run(lesson_id, document):
    if not isinstance(document, dict):
        raise ValueError("the fixture must be a JSON object")
    return ENTRIES[lesson_id](document)


def main():
    import argparse
    import json
    from pathlib import Path

    cli = argparse.ArgumentParser(description="Run one robotics teaching laboratory case")
    cli.add_argument("lesson", choices=ENTRIES)
    cli.add_argument("--input", type=Path, help="Use an alternative JSON input instead of the matching fixture")
    options = cli.parse_args()
    fixture = options.input or Path(__file__).with_name("fixtures") / (options.lesson + ".json")
    result = run(options.lesson, json.loads(fixture.read_text(encoding="utf-8")))
    print(json.dumps(result, ensure_ascii=True, sort_keys=True, indent=2))


if __name__ == "__main__":
    main()
