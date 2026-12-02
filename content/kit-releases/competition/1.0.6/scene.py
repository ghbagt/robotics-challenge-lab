"""Audit stage gating using saved camera observations and annotated external evidence."""
from dataclasses import dataclass, field
import math
import re

STAGES = {
    "go_around": "red",
    "hurdles": "blue",
    "stairs": "green",
    "prop_delivery": "purple",
    "transition": None,
    "card_match": None,
}
LOST_LIMIT_MS = 3000
FRESH_PAIR_MS = 300
MAX_DEVIATION_PX = 50
ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,62}\Z")


def route_state(data):
    visible, age, limit = (data.get(key) for key in ("visible", "since_valid_s", "timeout_s"))
    if (type(visible) is not bool or type(age) not in (int, float) or type(limit) not in (int, float)
            or not 0 <= age < math.inf or not 0 < limit < math.inf):
        raise ValueError("Use a boolean observation and valid seconds")
    if visible:
        return {"action": "approach", "reason": "target_available"}
    if age >= limit:
        return {"action": "stop", "reason": "observation_timed_out"}
    return {"action": "observe", "reason": "wait_for_observation"}


@dataclass
class Confirmation:
    first_ms: int
    prior: tuple | None = None
    valid_at: int | None = None
    terminal: bool = False

    def step(self, time, center):
        if self.terminal:
            return "stopped"
        if time - (self.first_ms if self.valid_at is None else self.valid_at) >= LOST_LIMIT_MS:
            self.terminal = True
            self.prior = None
            return "timeout"
        if center is None:
            self.prior = None
            return "hold" if self.valid_at is not None else "scan"
        stable = False
        if self.prior is not None:
            last_time, last_center = self.prior
            distance = sum(abs(cur - old) for cur, old in zip(center, last_center, strict=True))
            stable = time - last_time <= FRESH_PAIR_MS and distance < MAX_DEVIATION_PX
        self.prior = (time, center)
        if stable:
            self.valid_at = time
        return "confirmed" if stable else "candidate"


def observation(sample, color, observations):
    if not isinstance(sample, str) or sample not in observations:
        raise ValueError("Use a known sample from the observations manifest")
    return observations[sample][color]["center_px"]


def track(case, observations):
    stage = case.get("stage")
    frames = case.get("frames")
    if not isinstance(stage, str) or not STAGES.get(stage) or not isinstance(frames, list) or not frames:
        raise ValueError("Use a color-driven stage and at least one saved frame")
    states, next_frame, last_ms, seen = [], None, -1, set()
    for row in frames:
        if not isinstance(row, dict) or set(row) != {"at_ms", "sample"}:
            raise ValueError("Frame needs at_ms and sample")
        time, sample = row["at_ms"], row["sample"]
        if type(time) is not int or time <= last_ms:
            raise ValueError("Frame times must increase strictly")
        center = observation(sample, STAGES[stage], observations)
        if sample in seen:
            raise ValueError("Repeated exposure in the same replay")
        seen.add(sample)
        if next_frame is None:
            next_frame = Confirmation(time)
        states.append({"at_ms": time, "sample": sample, "center_px": center, "state": next_frame.step(time, center)})
        last_ms = time
    return states


FIELDS = {
    "preflight": {"safe"},
    "frame": {"sample"},
    "start": {"stage"},
    "check": {"stage", "visible_result"},
    "stop": {"confirmed"},
    "fault": set(),
}


@dataclass
class SequenceAudit:
    expected: tuple = tuple(STAGES)
    stage_index: int = 0
    active: bool = False
    phase: str = "preflight"
    gate: Confirmation | None = None
    confirmed_at: int | None = None
    completed: list = field(default_factory=list)
    issues: list = field(default_factory=list)
    used_frames: set = field(default_factory=set)

    def note(self, time, reason):
        self.issues.append({"at_ms": time, "reason": reason})

    def apply(self, row, observations):
        time, event = row["at_ms"], row["event"]
        if self.phase in ("stopped", "stop_unconfirmed"):
            self.note(time, "event_after_stop")
            return
        if event == "stop":
            if not row["confirmed"]:
                self.note(time, "stop_unconfirmed")
            self.phase = "stopped" if row["confirmed"] else "stop_unconfirmed"
            return
        if event == "fault":
            self.note(time, "manual_fault")
            self.phase = "fault"
            return
        if self.phase == "preflight" and event == "preflight":
            if row["safe"]:
                self.phase = "active"
                self.gate = Confirmation(time)
            else:
                self.note(time, "unsafe_preflight")
                self.phase = "fault"
            return
        if self.phase != "active":
            self.note(time, "event_outside_active_phase")
            return
        if self.stage_index == len(self.expected):
            self.note(time, "event_after_final_stage")
            return

        stage = self.expected[self.stage_index]
        color = STAGES[stage]
        if event == "frame":
            if self.active or color is None:
                return
            if row["sample"] in self.used_frames:
                self.confirmed_at = None
                self.gate.prior = None
                self.note(time, "repeated_exposure")
                return
            self.used_frames.add(row["sample"])
            center = observation(row["sample"], color, observations)
            state = self.gate.step(time, center)
            self.confirmed_at = time if state == "confirmed" else None
            if state == "timeout":
                self.note(time, "target_timeout")
                self.phase = "fault"
            return
        if event == "start" and row["stage"] == stage and not self.active:
            if color is not None and (self.confirmed_at is None or time - self.confirmed_at > FRESH_PAIR_MS):
                self.note(time, "start_without_fresh_target")
            else:
                self.active = True
            return
        if event == "check" and row["stage"] == stage and self.active:
            if not row["visible_result"]:
                self.note(time, "stage_result_not_visible")
                self.phase = "fault"
                return
            self.completed.append(stage)
            self.stage_index += 1
            self.active = False
            self.confirmed_at = None
            self.gate = Confirmation(time)
            return
        self.note(time, "wrong_stage_or_event")

    def result(self):
        return {
            "completed": self.completed,
            "issues": self.issues,
            "stop_confirmed": self.phase == "stopped",
            "sequence_complete": self.stage_index == len(self.expected) and self.phase == "stopped" and not self.issues,
            "physical_verdict": "requires_original_recording_and_teacher",
        }


def audit(case, observations):
    run_id, events = case.get("run_id"), case.get("events")
    if not isinstance(run_id, str) or not ID.fullmatch(run_id) or not isinstance(events, list) or not 1 <= len(events) <= 500:
        raise ValueError("Use a valid run ID and 1–500 ordered events")
    sequence = SequenceAudit()
    last = -1
    for row in events:
        if not isinstance(row, dict):
            raise ValueError("Event must be an object")
        event, time = row.get("event"), row.get("at_ms")
        if (not isinstance(event, str) or event not in FIELDS
                or set(row) != {"event", "at_ms", "run_id"} | FIELDS[event]):
            raise ValueError("Unexpected event or fields")
        if row["run_id"] != run_id or type(time) is not int or time <= last:
            raise ValueError("Events must use one run ID and strictly increasing timestamps")
        for name in ("safe", "visible_result", "confirmed"):
            if name in row and type(row[name]) is not bool:
                raise ValueError("Evidence flags must be boolean")
        if "stage" in row and (not isinstance(row["stage"], str) or row["stage"] not in STAGES):
            raise ValueError("Unlisted stage")
        if event == "frame":
            observation(row["sample"], "red", observations)
        sequence.apply(row, observations)
        last = time
    return sequence.result()
