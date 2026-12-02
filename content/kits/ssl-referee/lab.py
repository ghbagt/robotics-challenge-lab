import json
import sys


def play_gate(packets, now_ms, max_age_ms):
    latest = None
    conflict = False
    for counter, sent_ms, command in packets:
        if latest is None or counter > latest[0]:
            latest = (counter, sent_ms, command)
            conflict = False
        elif counter == latest[0]:
            if command != latest[2]:
                conflict = True
            elif sent_ms > latest[1]:
                latest = (counter, sent_ms, command)
    if latest is None:
        return "hold_missing"
    if conflict:
        return "hold_conflict"
    age = now_ms - latest[1]
    if age < 0:
        return "hold_clock"
    if age > max_age_ms:
        return "hold_stale"
    return {
        "HALT": "hold_halt",
        "STOP": "hold_stop",
        "PREPARE_KICKOFF_BLUE": "hold_prepare",
        "PREPARE_KICKOFF_YELLOW": "hold_prepare",
        "NORMAL_START": "hold_restart",
        "FORCE_START": "open_play",
    }.get(latest[2], "hold_other")


if __name__ == "__main__":
    if sys.argv[1:] != ["ssl-referee-gate"]:
        sys.exit("Usage: python lab.py ssl-referee-gate")
    packets = [(7, 90, "STOP"), (8, 100, "FORCE_START"), (7, 103, "STOP")]
    print(json.dumps({"status": play_gate(packets, 110, 10)}))
