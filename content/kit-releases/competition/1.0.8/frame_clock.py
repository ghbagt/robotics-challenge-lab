"""Calculate a time interval from a course APNG or a labelled ffprobe frame export."""
import argparse
from fractions import Fraction
from hashlib import sha256
import json
from pathlib import Path
import re
import struct
import zlib

SIGNATURE = b"\x89PNG\r\n\x1a\n"
LIMIT = 1_000_000
FIXTURES = Path(__file__).resolve().parent / "fixtures"
FRAME_HEADER = ">IIIIIHHBB"
DECIMAL_TIMESTAMP = re.compile(r"-?[0-9]{1,10}\.[0-9]{1,9}\Z")


def chunks(data):
    if not data.startswith(SIGNATURE):
        raise ValueError("Expected a PNG signature")
    offset = len(SIGNATURE)
    while offset < len(data):
        if len(data) - offset < 12:
            raise ValueError("Truncated PNG chunk")
        length, kind = struct.unpack_from(">I4s", data, offset)
        end = offset + length + 12
        if end > len(data):
            raise ValueError("Truncated PNG chunk")
        payload = data[offset + 8:end - 4]
        crc = struct.unpack_from(">I", data, end - 4)[0]
        if zlib.crc32(kind + payload) != crc:
            raise ValueError("PNG chunk CRC mismatch")
        yield kind, payload
        offset = end
        if kind == b"IEND":
            if offset != len(data):
                raise ValueError("Unexpected data after IEND")
            return
    raise ValueError("Missing IEND")


def animation_delays(data):
    declared = None
    delays = []
    sequence = 0
    data_kind = None
    frame_has_data = False
    for kind, payload in chunks(data):
        if kind == b"acTL":
            if declared is not None or data_kind:
                raise ValueError("Expected one animation control before image data")
            declared, _ = struct.unpack(">II", payload)
        elif kind == b"fcTL":
            if declared is None or (delays and not frame_has_data):
                raise ValueError("Missing animation control or frame data")
            seq, _, _, _, _, numer, denom, _, _ = struct.unpack(FRAME_HEADER, payload)
            if seq != sequence or not numer:
                raise ValueError("Expected ordered frames with a positive display time")
            sequence += 1
            delays.append(Fraction(numer, denom or 100))
            frame_has_data = False
        elif kind == b"IDAT":
            if not payload or len(delays) != 1 or (data_kind and data_kind != b"IDAT"):
                raise ValueError("Use a course APNG with the default image as frame zero")
            data_kind, frame_has_data = kind, True
        elif kind == b"fdAT":
            if len(payload) <= 4 or len(delays) < 2 or struct.unpack_from(">I", payload)[0] != sequence:
                raise ValueError("Animation image chunks are out of sequence")
            sequence += 1
            data_kind, frame_has_data = kind, True
    if not delays or not frame_has_data or declared != len(delays):
        raise ValueError("Animation frame count does not match acTL")
    return delays


def apng_times(data):
    elapsed = Fraction(0)
    times = []
    delays = animation_delays(data)
    for delay in delays:
        times.append(elapsed)
        elapsed += delay
    return times, elapsed


def probe_times(data):
    frames = json.loads(data)["frames"]
    if not frames or any(not isinstance(frame.get("pts_time"), str)
                         or not DECIMAL_TIMESTAMP.fullmatch(frame["pts_time"]) for frame in frames):
        raise ValueError("Use original video pts_time values for every display frame")
    result = [Fraction(frame["pts_time"]) for frame in frames]
    if any(current <= previous for previous, current in zip(result, result[1:])):
        raise ValueError("Presentation timestamps must be strictly increasing; review source and export")
    return result


def seconds(value):
    return round(float(value), 9)


def measure(times, start, finish):
    if not 0 <= start <= finish < len(times):
        raise ValueError("Frame indexes must be ordered and within the source")
    intervals = [b - a for a, b in zip(times, times[1:])]
    return {
        "frame_count": len(times), "start_frame": start, "finish_frame": finish, "frames": finish - start,
        "start_s": seconds(times[start]), "finish_s": seconds(times[finish]), "elapsed_s": seconds(times[finish] - times[start]),
        "variable_frame_intervals": len(set(intervals)) > 1,
    }


def read_source(path):
    with path.open("rb") as stream:
        data = stream.read(LIMIT + 1)
    if len(data) > LIMIT:
        raise ValueError("Choose a course-sized source or export")
    return data


def analyze(data, start, finish, *, is_probe=False):
    fields = {"source_sha256": sha256(data).hexdigest()}
    if is_probe:
        return {"scope": "ffprobe_timestamp_export", **fields, **measure(probe_times(data), start, finish)}
    times, end = apng_times(data)
    count = len(times)
    report = measure(times, start, finish)
    uniform = (finish - start) * end / count
    return {
        "scope": "classroom_apng_timing", **fields, **report,
        "uniform_assumption_s": seconds(uniform),
        "display_start_s": [seconds(time) for time in times],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group()
    inputs.add_argument("--apng", type=Path)
    inputs.add_argument("--probe-json", type=Path)
    parser.add_argument("--start", type=int, default=1)
    parser.add_argument("--finish", type=int, default=5)
    args = parser.parse_args()
    try:
        path = args.apng or args.probe_json or FIXTURES / "sprint-variable.png"
        report = analyze(read_source(path), args.start, args.finish, is_probe=args.probe_json is not None)
        print(json.dumps(report, indent=2))
    except (AttributeError, KeyError, OSError, OverflowError, TypeError, ValueError, ZeroDivisionError, struct.error) as error:
        parser.exit(2, f"Cannot read the timing evidence: {error}\n")


if __name__ == "__main__":
    main()
