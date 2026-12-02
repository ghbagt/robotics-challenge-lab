"""运行使用者自己的 summarize_plan 函数并核对公开用例。"""
import argparse
import copy
import importlib.util
import json
from pathlib import Path


def load_solution(path):
    spec = importlib.util.spec_from_file_location("student_solution", path)
    if spec is None or spec.loader is None:
        raise ValueError("请指定一个 .py 文件")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.summarize_plan


def matching(actual, expected):
    if not isinstance(actual, dict) or actual.keys() != expected.keys():
        return False
    for key, value in expected.items():
        received = actual[key]
        if type(value) is bool:
            if received is not value:
                return False
        elif type(received) not in (int, float) or not abs(received - value) < 1e-6:
            return False
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("submission", type=Path)
    arguments = parser.parse_args()
    try:
        solution = load_solution(arguments.submission)
    except Exception as error:
        parser.exit(1, f"载入失败：{error}\n")

    fixture = Path(__file__).resolve().parents[1] / "fixtures" / "plan-public.json"
    cases = json.loads(fixture.read_text(encoding="utf-8"))
    passed = 0
    for case in cases:
        expected = case["expected"]
        try:
            actual = solution(copy.deepcopy(case["steps"]))
        except Exception as error:
            print(f'{case["label"]}：{type(error).__name__} {error}')
            continue
        success = matching(actual, expected)
        passed += success
        print(f'{case["label"]}：{"通过" if success else "待核对"}')
        if not success:
            print(f"  预期 {expected!r}\n  得到 {actual!r}")
    print(f"公开用例 {passed}/{len(cases)} 通过")
    return 0 if passed == len(cases) else 1


if __name__ == "__main__":
    raise SystemExit(main())
