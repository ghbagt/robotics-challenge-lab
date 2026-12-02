"""Offline comparisons for instructor-authorized SSH and VPN lessons."""

import argparse
import base64
import hashlib
import json
from pathlib import Path
from re import fullmatch


ROOT = Path(__file__).with_name("fixtures")


def read_text(path, limit=64_000):
    """Read one local input with a fixed size bound, including UTF-8 BOM files."""
    with path.open("rb") as stream:
        contents = stream.read(limit + 1)
    if len(contents) > limit:
        raise ValueError("输入文件超过本练习的大小限制")
    return contents.decode("utf-8-sig")


def valid_fingerprint(value):
    if not isinstance(value, str) or not fullmatch(r"SHA256:[A-Za-z0-9+/]{43}", value):
        return False
    encoded = value.removeprefix("SHA256:")
    digest = base64.b64decode(encoded + "=", validate=True)
    return base64.b64encode(digest).decode().rstrip("=") == encoded


def public_fingerprint(public_line):
    """Hash the decoded ssh-ed25519 public-key blob, including its type field."""
    record = public_line.strip()
    words = record.split(maxsplit=2)
    if len(words) < 2 or words[0] != "ssh-ed25519" or len(record.splitlines()) != 1:
        raise ValueError("需要一行 ssh-ed25519 公钥，首字段是密钥类型")
    blob = base64.b64decode(words[1], validate=True)
    prefix = b"\x00\x00\x00\x0bssh-ed25519\x00\x00\x00\x20"
    if len(blob) != len(prefix) + 32 or not blob.startswith(prefix):
        raise ValueError("公钥编码与 Ed25519 SSH 格式不符")
    return "SHA256:" + base64.b64encode(hashlib.sha256(blob).digest()).decode().rstrip("=")


def verify_host(data):
    expected = data["instructor_fingerprint"]
    observed = data["client_fingerprint"]
    if not valid_fingerprint(expected) or not valid_fingerprint(observed):
        raise ValueError("请抄录完整的 OpenSSH SHA256 指纹，包括前缀")
    matched = expected == observed
    return {"identity_match": matched, "may_proceed": matched and data["authorized"] is True}


def check_status(record):
    verify_alias(record["resource_alias"])
    status, result = record["status"], record["result"]
    if result == "no_response" and status is None:
        return
    if type(status) is not int or not 100 <= status <= 599:
        raise ValueError("收到 HTTP 响应时，状态须是 100–599 的整数")
    if result not in ("course_page", "login_page", "redirect", "denied", "other_response"):
        raise ValueError("请选择讲义中的页面结果")
    if (result in ("course_page", "login_page") and status != 200
            or result == "redirect" and not 300 <= status <= 399
            or result == "denied" and status not in (401, 403)):
        raise ValueError("页面结果与 HTTP 状态不一致")


def verify_alias(value):
    if not isinstance(value, str) or not fullmatch(r"[a-zA-Z][a-zA-Z0-9_-]{2,31}", value):
        raise ValueError("资源代号使用字母开头的 3–32 位字母、数字、短横线或下划线")
    return value


def verify_network(data):
    before, after = data["before"], data["after"]
    check_status(before)
    check_status(after)
    same = before["resource_alias"] == after["resource_alias"]
    before_visible = before["result"] == "course_page"
    after_visible = after["result"] == "course_page"
    return {"same_resource": same, "access_changed": same and before_visible != after_visible,
            "observed_authorized_access": same and after_visible and data["authorized"] is True}


ENTRIES = {"ssh": verify_host, "vpn": verify_network}


def run(lesson_id, document):
    if not isinstance(document, dict):
        raise ValueError("样例输入须为 JSON 对象")
    return ENTRIES[lesson_id](document)


def main():
    parser = argparse.ArgumentParser(description="课程 SSH 与 VPN 离线检查")
    parser.add_argument("lesson", choices=ENTRIES)
    parser.add_argument("--input", type=Path, help="替换默认 JSON 输入")
    parser.add_argument("--public-key", type=Path, help="SSH 课只读取本地 Ed25519 公钥")
    args = parser.parse_args()
    if args.public_key and args.lesson != "ssh":
        parser.error("只可在 ssh 关使用 --public-key")
    try:
        if args.public_key:
            output = {"fingerprint": public_fingerprint(read_text(args.public_key, 4096))}
        else:
            data = json.loads(read_text(args.input or ROOT / (args.lesson + ".json")))
            output = run(args.lesson, data)
    except (KeyError, OSError, TypeError, ValueError) as error:
        parser.exit(2, f"检查输入：{error}\n")
    print(json.dumps(output, ensure_ascii=True, sort_keys=True, indent=2))


if __name__ == "__main__":
    main()
