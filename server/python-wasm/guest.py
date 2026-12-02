"""Pure-function exercise wrapper compiled into the Python Wasm component."""

import json
import math  # Common in the course's numeric exercises. Pack it at build time.
from contextlib import redirect_stderr, redirect_stdout

import wit_world


CAP = 8192


class OutputLimit(Exception):
    pass


class LimitedOutput:
    def __init__(self):
        self.size = 0
        self.exceeded = False

    def write(self, text):
        self.size += len(text.encode("utf-8", "replace"))
        if self.size > CAP:
            self.exceeded = True
            raise OutputLimit()
        return len(text)

    def flush(self):
        pass


encode = json.JSONEncoder(ensure_ascii=True, allow_nan=False, separators=(",", ":")).iterencode
decode = json.loads


def encode_result(values):
    chunks = []
    size = 0
    for chunk in encode({"status": "ok", "values": values}):
        size += len(chunk)
        if size > CAP:
            raise OutputLimit()
        chunks.append(chunk)
    return "".join(chunks)


class WitWorld(wit_world.WitWorld):
    def evaluate(self, request):
        data = decode(request)
        out = LimitedOutput()
        try:
            with redirect_stdout(out), redirect_stderr(out):
                namespace = {"__name__": "submission"}
                exec(compile(data["source"], "submission.py", "exec"), namespace)
                function = namespace[data["name"]]
                values = [function(*case) for case in data["cases"]]
                if out.exceeded:
                    raise OutputLimit()
                return encode_result(values)
        except OutputLimit:
            return '{"status":"overflow"}'
        except BaseException:
            return '{"status":"invalid"}'
