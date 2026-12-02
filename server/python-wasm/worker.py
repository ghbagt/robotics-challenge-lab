"""Evaluate one typed request in a fresh Wasmtime store with an empty linker."""

import json
import sys
from pathlib import Path


INPUT_LIMIT = 96_000
OUTPUT_LIMIT = 8192
GUEST_MEMORY = 64 * 1024 * 1024
FUEL = 20_000_000
PRACTICE_FUEL = 120_000_000


def run(runtime, request, fuel=FUEL):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from windows_job import restrict_worker

    restrict_worker()
    sys.path.insert(0, str(runtime / "packages"))
    from wasmtime import Config, Engine, Store, Trap, TrapCode, WasmtimeError
    from wasmtime.component import Component, Linker

    options = Config()
    options.consume_fuel = True
    options.parallel_compilation = False
    engine = Engine(options)
    component = Component.deserialize_file(engine, str(runtime / "grader.cwasm"))
    if component.type.imports(engine):
        return {"status": "unavailable"}
    store = Store(engine)
    store.set_limits(memory_size=GUEST_MEMORY, table_elements=100_000, instances=48, tables=24, memories=12)
    store.set_fuel(fuel)
    instance = Linker(engine).instantiate(store, component)
    invoke = instance.get_func(store, "evaluate")
    if invoke is None:
        return {"status": "unavailable"}
    sys.stdout.buffer.write(b"grader-ready\n")
    sys.stdout.buffer.flush()
    try:
        answer = invoke(store, request)
        invoke.post_return(store)
    except Trap as trap:
        if trap.trap_code == TrapCode.OUT_OF_FUEL:
            return {"status": "timeout"}
        return {"status": "invalid"}
    except WasmtimeError:
        # The component API returns execution traps as WasmtimeError in v51.
        return {"status": "timeout" if store.get_fuel() == 0 else "invalid"}
    if not isinstance(answer, str):
        return {"status": "unavailable"}
    if len(answer.encode("utf-8")) > OUTPUT_LIMIT:
        return {"status": "overflow"}
    return json.loads(answer)


def main():
    try:
        runtime = Path(sys.argv[1]).resolve(strict=True)
        size_limited = sys.stdin.buffer.read(INPUT_LIMIT + 1)
        if not size_limited or len(size_limited) > INPUT_LIMIT:
            raise ValueError("invalid request size")
        fuel = PRACTICE_FUEL if "--practice" in sys.argv[2:] else FUEL
        reply = run(runtime, size_limited.decode("utf-8"), fuel)
        response = json.dumps(reply, ensure_ascii=True, allow_nan=False, separators=(",", ":"))
        if len(response) > OUTPUT_LIMIT:
            response = '{"status":"overflow"}'
    except Exception as error:
        if "--diagnose" in sys.argv[2:]:
            print(f"{type(error).__name__}: {error}", file=sys.stderr)
        response = '{"status":"unavailable"}'
    print(response)


if __name__ == "__main__":
    main()
