import json
import sqlite3
import sys
from contextlib import closing
from pathlib import Path


def schedule_window(beats_ms, start_beat, duration_beats, action_ms, lead_ms):
    invalid = {"status": "invalid", "trigger_ms": None, "finish_ms": None, "slack_ms": None}
    if (type(start_beat) is not int or type(duration_beats) is not int
            or start_beat <= 0 or duration_beats <= 0 or action_ms <= 0 or lead_ms < 0):
        return invalid
    if any(type(beat) is not int or beat < 0 for beat in beats_ms):
        return invalid
    if any(earlier >= later for earlier, later in zip(beats_ms, beats_ms[1:])):
        return invalid
    start = start_beat - 1
    end = start + duration_beats
    if end >= len(beats_ms):
        return invalid
    trigger = max(0, beats_ms[start] - lead_ms)
    finish = trigger + lead_ms + action_ms
    slack = beats_ms[end] - finish
    return {"status": "overrun" if slack < 0 else "fit",
            "trigger_ms": trigger, "finish_ms": finish, "slack_ms": slack}


def trigger_action(mode, observation, last_event_id, occupied, allowed, threshold, max_age_ms):
    if mode not in ("voice", "vision"):
        return {"status": "invalid_mode", "action": None}
    if occupied:
        return {"status": "busy", "action": None}
    if observation is None:
        return {"status": "missing", "action": None}
    if observation["source"] != mode:
        return {"status": "wrong_source", "action": None}
    if not 0 <= observation["age_ms"] <= max_age_ms:
        return {"status": "stale", "action": None}
    if observation["confidence"] < threshold:
        return {"status": "low_confidence", "action": None}
    if observation["event_id"] == last_event_id:
        return {"status": "duplicate", "action": None}
    label = observation["label"]
    if label not in allowed:
        return {"status": "unknown", "action": None}
    return {"status": "accepted", "action": allowed[label]}


def read_action_timing(path):
    uri = Path(path).resolve(strict=True).as_uri() + "?mode=ro"
    with closing(sqlite3.connect(uri, uri=True)) as database:
        count, total, minimum, maximum, invalid = database.execute(
            "SELECT count(*), sum(Time), min(Time), max(Time), "
            "sum(CASE WHEN typeof(Time) != 'integer' OR Time <= 0 THEN 1 ELSE 0 END) FROM ActionGroup"
        ).fetchone()
    if not count or invalid:
        raise ValueError("动作组为空或存在无效帧时长")
    return {"frames": count, "total_ms": total, "min_ms": minimum, "max_ms": maximum}


def main(args):
    if len(args) == 2 and args[0] == "--inspect-action":
        return read_action_timing(args[1])
    if args == ["tonypi-dance-beats"]:
        return schedule_window([0, 500, 1040, 1500], 2, 2, 1000, 80)
    if args == ["tonypi-dance-cues"]:
        event = {"source": "vision", "event_id": "v1", "label": "hands_up", "confidence": 0.7, "age_ms": 100}
        return trigger_action("vision", event, None, False, {"hands_up": "pose_up"}, 0.7, 100)
    raise ValueError("请给出 tonypi-dance-beats、tonypi-dance-cues 或 --inspect-action 文件路径")


if __name__ == "__main__":
    try:
        print(json.dumps(main(sys.argv[1:])))
    except (OSError, sqlite3.Error, ValueError) as error:
        sys.exit(str(error))
