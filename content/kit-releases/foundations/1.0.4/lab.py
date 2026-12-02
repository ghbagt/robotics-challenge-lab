"""Portable laboratories for commands, arithmetic, versioning and decision logic."""
from math import isfinite
from pathlib import PurePosixPath


def greeting(data):
    label = str(data["name"]).strip()
    if not label:
        raise ValueError("name must contain at least one visible character")
    return {"message": f"hello, {label}", "characters": len(label)}


def inspect_commands(data):
    location = PurePosixPath(data["cwd"])
    path = PurePosixPath(data["file"])
    if path.is_absolute() or ".." in path.parts:
        raise ValueError("use a relative path inside the exercise")
    return {"directory": str(location), "absolute_file": str(location / path),
            "inspect": ["pwd", f"cat {path}"]}


def travel(speed, duration):
    """Integrate a constant, signed velocity over a finite nonnegative time."""
    if not isfinite(speed) or not isfinite(duration) or duration < 0:
        raise ValueError("velocity must be finite and duration must be finite and nonnegative")
    return speed * duration


def displacement(data):
    return {"travel_m": round(travel(data["speed"], data["duration"]), 6)}


def compare_travel(data):
    movements = [round(travel(item["speed"], item["duration"]), 6)
                 for item in data["segments"]]
    return {"segments_m": movements, "net_m": round(sum(movements), 6),
            "total_path_m": round(sum(map(abs, movements)), 6)}


def revision(data):
    staged, changed = set(data["staged"]), set(data["changed"])
    if not staged <= changed:
        raise ValueError("a staged file is missing from the set of changed files")
    return {"in_next_commit": sorted(staged), "unstaged": sorted(changed - staged),
            "clean": not changed}


def container_lifecycle(data):
    command = data["command"].split()
    if command[:2] != ["docker", "run"]:
        raise ValueError("expected the docker run command")
    return {"remove_container": "--rm" in command, "remove_image": False,
            "observed_total_minutes": round(sum(data["known_durations"]), 2)}


def evaluate_change(data):
    before, after = set(data["baseline_failures"]), set(data["candidate_failures"])
    return {"repaired": sorted(before - after), "regressions": sorted(after - before),
            "remaining": sorted(before & after), "accept": not after}


def decide(visible, offset, distance):
    """Return a supervisory action label. The example never moves hardware."""
    if not visible:
        return "search"
    if not isfinite(offset) or not isfinite(distance) or distance < 0:
        raise ValueError("invalid measurement")
    if offset < -0.1:
        return "turn_left"
    if offset > 0.1:
        return "turn_right"
    return "forward" if distance > 0.3 else "stop"


def decisions(data):
    return {"actions": [decide(frame["visible"], frame["offset"], frame["distance"])
                        for frame in data["frames"]]}


ENTRIES = {
    'rookie-first': greeting,
    'linux': inspect_commands,
    'python': displacement,
    'python-function': compare_travel,
    'rookie-python-travel': compare_travel,
    'git': revision,
    'docker': container_lifecycle,
    'ai-tools': evaluate_change,
    'rookie-decision': decisions,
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
