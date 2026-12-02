"""Replay time-correlated observations and acknowledgements without controlling a robot."""
from dataclasses import dataclass, field
import re

MODELS = {
    "ROSpider": (
        ("pillars", "light_blue", "quadrilateral"),
        ("s_path", "yellow", "triangle"),
        ("lines", "red", "quadrilateral"),
        ("shapes", "red", "circle"),
    ),
    "SpiderPi": (
        ("color_target", "light_blue", "quadrilateral"),
        ("edge", "yellow", "triangle"),
        ("shape_match", "red", "circle"),
    ),
}
FRAME_MAX_AGE_MS = 250
ACK_TIMEOUT_MS = 500
COMPLETION_TIMEOUT_MS = 1500
ID_PATTERN = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}\Z")
EVENT_FIELDS = {
    "preflight": {"safe"},
    "observe": {"sample", "capture_ms"},
    "request": {"stage", "command_id"},
    "ack": {"command_id"},
    "complete": {"command_id", "positive"},
    "recover": {"confirmed_stopped"},
    "safety_fault": set(),
    "tick": set(),
    "stop": set(),
}


@dataclass
class Replay:
    stages: tuple
    samples: dict
    stage_index: int = 0
    phase: str = "preflight"
    last_observation: tuple | None = None
    pending: str | None = None
    deadline_ms: int | None = None
    recovered: bool = False
    last_ms: int = -1
    completed: list = field(default_factory=list)
    faults: list = field(default_factory=list)
    accepted_requests: list = field(default_factory=list)
    accepted_samples: set = field(default_factory=set)
    ignored: list = field(default_factory=list)
    stopped: bool = False

    def set_phase(self, phase):
        self.phase = phase
        self.pending = None
        self.deadline_ms = None
        self.last_observation = None

    def fail(self, fault, time, recoverable=True):
        self.faults.append({"at_ms": time, "reason": fault})
        self.set_phase("recovery" if recoverable and not self.recovered else "failed")

    def apply(self, time, event, values):
        if self.deadline_ms is not None and time > self.deadline_ms:
            self.fail("missing_" + self.phase, self.deadline_ms, recoverable=self.phase == "ack")
        if event == "stop":
            if self.stopped:
                self.ignored.append("repeated_stop")
            else:
                self.stopped = True
                decisive = "completed" if self.phase == "done" else "failed" if self.faults else "aborted"
                self.set_phase(decisive)
            return
        if self.stopped:
            self.ignored.append("after_stop:" + event)
            return
        if event == "safety_fault":
            self.fail("safety_fault", time, recoverable=False)
            return
        if event == "tick":
            return
        if event == "preflight" and self.phase == "preflight":
            if values["safe"]:
                self.set_phase("observe")
            else:
                self.fail("preflight_failed", time, recoverable=False)
            return
        if event == "recover" and self.phase == "recovery":
            if values["confirmed_stopped"]:
                self.recovered = True
                self.set_phase("observe")
            else:
                self.fail("recovery_stop_unconfirmed", time, recoverable=False)
            return
        if event == "observe" and self.phase == "observe":
            sample = values["sample"]
            if sample in self.accepted_samples:
                self.last_observation = None
                self.ignored.append("observation_reused")
            else:
                self.accepted_samples.add(sample)
                self.last_observation = (sample, values["capture_ms"])
            return
        if event == "request" and self.phase == "observe":
            stage, color, shape = self.stages[self.stage_index]
            if values["stage"] != stage:
                self.ignored.append("stage_mismatch")
                return
            if self.last_observation is None:
                self.ignored.append("missing_observation")
                return
            sample, capture = self.last_observation
            if time - capture > FRAME_MAX_AGE_MS:
                self.ignored.append("stale_observation")
                return
            if self.samples[sample]["detections"].get(color, {}).get("shape") != shape:
                self.ignored.append("invalid_target")
                return
            if values["command_id"] in self.accepted_requests:
                self.ignored.append("command_id_reused")
                return
            self.pending = values["command_id"]
            self.accepted_requests.append(self.pending)
            self.phase = "ack"
            self.deadline_ms = time + ACK_TIMEOUT_MS
            return
        if event == "ack" and self.phase == "ack" and values["command_id"] == self.pending:
            self.phase = "completion"
            self.deadline_ms = time + COMPLETION_TIMEOUT_MS
            return
        if event == "complete" and self.phase == "completion" and values["command_id"] == self.pending:
            if not values["positive"]:
                self.fail("action_reported_failure", time, recoverable=False)
                return
            self.completed.append(self.stages[self.stage_index][0])
            self.stage_index += 1
            self.set_phase("done" if self.stage_index == len(self.stages) else "observe")
            return
        self.ignored.append("unexpected:" + event)

    def summary(self):
        return {
            "status": self.phase,
            "completed_stages": self.completed,
            "accepted_requests": self.accepted_requests,
            "faults": self.faults,
            "ignored": self.ignored,
            "stopped": self.stopped,
            "physical_verdict": "requires_original_evidence_and_teacher",
        }


def identifier(value):
    return isinstance(value, str) and ID_PATTERN.fullmatch(value) is not None


def validate_event(row, last_ms, run_id, samples):
    if not isinstance(row, dict):
        raise ValueError("Each event must be an object")
    event, time = row.get("event"), row.get("at_ms")
    if not isinstance(event, str) or event not in EVENT_FIELDS:
        raise ValueError("Unknown event")
    if row.get("run_id") != run_id or type(time) is not int or time <= last_ms:
        raise ValueError("Keep one run ID and strictly increasing nonnegative times")
    if set(row) != {"event", "at_ms", "run_id"} | EVENT_FIELDS[event]:
        raise ValueError(f"Wrong fields for {event}")
    if "command_id" in row and not identifier(row["command_id"]):
        raise ValueError("Invalid command ID")
    if "stage" in row and not identifier(row["stage"]):
        raise ValueError("Invalid stage label")
    for key in ("safe", "positive", "confirmed_stopped"):
        if key in row and type(row[key]) is not bool:
            raise ValueError(f"{key} must be a boolean")
    if event == "observe":
        sample, capture = row["sample"], row["capture_ms"]
        if not isinstance(sample, str) or sample not in samples or type(capture) is not int or not 0 <= capture <= time:
            raise ValueError("Use a known frame and a valid capture time")
    return time, event


def evaluate(case, samples):
    if not isinstance(case, dict):
        raise ValueError("JSON must contain a replay object")
    model, run_id, events = (case.get(key) for key in ("model", "run_id", "events"))
    if not isinstance(model, str) or model not in MODELS or not identifier(run_id):
        raise ValueError("Use a listed model and a single valid run ID")
    if not isinstance(events, list) or not 1 <= len(events) <= 500:
        raise ValueError("Use 1–500 trace events")
    replay = Replay(MODELS[model], samples)
    for row in events:
        time, event = validate_event(row, replay.last_ms, run_id, samples)
        replay.apply(time, event, row)
        replay.last_ms = time
    return replay.summary()
