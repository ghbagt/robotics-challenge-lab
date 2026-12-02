"""Verify sprint timing and inspect the classroom vision timeline offline."""
import argparse
from dataclasses import dataclass
import hashlib
import json
from math import isfinite
from pathlib import Path

FIXTURES = Path(__file__).resolve().parent / "fixtures"
WINDOW = 3
MAX_GAP_MS = 160


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def observations():
    data = read_json(FIXTURES / "vision" / "observations.json")
    for sample, result in data.items():
        image = FIXTURES / "vision" / "frames" / (sample + ".png")
        if hashlib.sha256(image.read_bytes()).hexdigest() != result["sha256"]:
            raise ValueError(f"PNG digest differs for {sample}; restore the original sample")
    return data


def timing(case):
    if not isinstance(case, dict):
        raise ValueError("Timing input must be a JSON object")
    start, finish, fps = (case.get(key) for key in ("start_frame", "finish_frame", "fps"))
    if type(start) is not int or type(finish) is not int or start < 0 or finish < start:
        raise ValueError("Use integer frames with 0 <= start_frame <= finish_frame")
    if type(fps) not in (int, float) or not fps > 0 or fps == float("inf"):
        raise ValueError("Use a finite positive fps")
    count = finish - start
    try:
        elapsed = count / fps
    except OverflowError as error:
        raise ValueError("Duration exceeds the supported numeric range") from error
    if not isfinite(elapsed):
        raise ValueError("Duration exceeds the supported numeric range")
    return {"elapsed_s": round(elapsed, 6), "frames": count}


@dataclass
class FinishWindow:
    consecutive: int = 0
    last_ms: int | None = None

    def step(self, elapsed_ms, observation):
        if self.last_ms is not None and elapsed_ms - self.last_ms > MAX_GAP_MS:
            self.consecutive = 0
        self.last_ms = elapsed_ms
        if observation["lane"] == "paired" and observation["finish_hint"]:
            self.consecutive += 1
        else:
            self.consecutive = 0
        return self.consecutive == WINDOW


def timeline(case, sampled):
    if not isinstance(case, dict) or not isinstance(case.get("frames"), list) or not case["frames"]:
        raise ValueError("Supply an ordered nonempty frames list")
    marks = case.get("marks")
    if not isinstance(marks, dict):
        raise ValueError("Supply manual video annotations in marks")
    mark_names = ("ready_frame", "start_frame", "finish_frame", "stop_frame")
    mark_indices = [marks.get(key) for key in mark_names]
    if any(type(index) is not int for index in mark_indices) or mark_indices != sorted(set(mark_indices)):
        raise ValueError("Ready, start, finish and stop need distinct, ordered frame indices")
    if any(type(marks.get(key)) is not bool for key in ("boundary_crossed", "fall")):
        raise ValueError("boundary_crossed and fall need boolean observations")

    sample_ids, captures = set(), {}
    previous_index, previous_ms = -1, -1
    detected = []
    window = FinishWindow()
    for item in case["frames"]:
        if not isinstance(item, dict):
            raise ValueError("Each frame must be an object")
        index, elapsed_ms, sample = (item.get(key) for key in ("index", "ms", "sample"))
        if type(index) is not int or type(elapsed_ms) is not int or index <= previous_index or elapsed_ms <= previous_ms:
            raise ValueError("Frame indices and timestamps must increase strictly")
        if not isinstance(sample, str) or sample not in sampled:
            raise ValueError("Use a sample listed in the sample observations")
        if sample in sample_ids:
            raise ValueError("The classroom trace requires a distinct source PNG for every frame")
        sample_ids.add(sample)
        captures[index] = elapsed_ms
        previous_index, previous_ms = index, elapsed_ms
        if mark_indices[1] <= index <= mark_indices[3] and window.step(elapsed_ms, sampled[sample]):
            detected.append(index)
    if not all(index in captures for index in mark_indices):
        raise ValueError("All four manual annotations must refer to frames in the trace")
    return {
        "finish_window_frames": detected,
        "manual_finish_frame": mark_indices[2],
        "elapsed_s": (captures[mark_indices[2]] - captures[mark_indices[1]]) / 1000,
        "classroom_evidence_complete": mark_indices[2] in detected and not marks["boundary_crossed"] and not marks["fall"],
        "physical_verdict": "requires_supervisor_and_original_video",
    }


def run(lesson, case=None):
    if lesson == "sprint-prepare":
        if case is not None:
            return timing(case)
        sampled = observations()
        return {
            "sample_count": len(sampled),
            "offsets_px": {name: sampled[name]["offset_px"] for name in ("left", "center", "right")},
            "one_edge": sampled["one-edge"]["lane"],
            "full_glare_rejected": sampled["bright"]["glare"] and not sampled["bright"]["finish_hint"],
            "single_reflection_is_candidate": sampled["reflection"]["finish_hint"],
            "timing_example": timing(read_json(FIXTURES / "timing.json")),
        }
    if lesson == "sprint-video":
        return timeline(case if case is not None else read_json(FIXTURES / "clean-trace.json"), observations())
    raise ValueError("Unknown sprint lesson")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=("sprint-prepare", "sprint-video"))
    parser.add_argument("--input", type=Path)
    args = parser.parse_args()
    try:
        if args.input is None:
            result = run(args.lesson)
        else:
            case = read_json(args.input)
            result = timing(case) if args.lesson == "sprint-prepare" else timeline(case, observations())
        print(json.dumps(result, ensure_ascii=False, sort_keys=True))
    except (OSError, KeyError, ValueError) as error:
        parser.exit(2, f"Cannot inspect sprint data: {error}\n")


if __name__ == "__main__":
    main()
