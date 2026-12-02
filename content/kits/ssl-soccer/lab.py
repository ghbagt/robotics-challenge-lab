import json
import sys


def approach(running, capture_ms, now_ms, max_age_ms):
    if not running:
        return "stop_referee"
    if capture_ms is None:
        return "stop_missing"
    age = now_ms - capture_ms
    if age < 0:
        return "invalid_clock"
    if age > max_age_ms:
        return "stop_stale"
    return "approach"


if __name__ == "__main__":
    if sys.argv[1:] != ["ssl-ball-freshness"]:
        sys.exit("用法：py -3 -B lab.py ssl-ball-freshness")
    print(json.dumps({"action": approach(True, 300, 400, 100)}))
