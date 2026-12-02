"""Format a learner's observations as the platform's operation-evidence text."""

import argparse
import json
from pathlib import Path
from re import fullmatch
import sys

from lab import read_text, run, verify_alias


SSH_METHODS = {
    "instructor_key": "从教师独立渠道取得主机公钥，计算指纹并核对专用 known_hosts",
    "instructor_fingerprint": "从教师独立渠道取得指纹，逐字符核对客户端显示",
}
PAGE_LABELS = {
    "no_response": "没有收到响应", "course_page": "见到指定核验内容", "login_page": "显示登录页",
    "redirect": "重定向", "denied": "拒绝访问", "other_response": "收到其他内容",
}


def allowed_marker(value):
    if not isinstance(value, str) or not fullmatch(r"[A-Za-z0-9_\-\u4e00-\u9fff]{1,64}", value):
        raise ValueError("只填写教师允许提交的简短公开标记")
    return value


def format_report(lesson, data, sample=False):
    challenge = data.get("challenge")
    if not isinstance(challenge, str) or not fullmatch(r"[A-Fa-f0-9]{8}", challenge):
        raise ValueError("请填写本关页面发放的八位验收码")
    environment = "offline_fixture" if sample else "course_assigned"
    if data.get("source") != environment:
        raise ValueError("请按记录来源选择真实课程记录或使用 --sample 预览")
    if data.get("authorized") is not True:
        raise ValueError("先确认范围为教师分配的课程环境")
    lines = ["离线示例，仅供核对格式" if sample else "课程授权环境操作记录",
             f"验收码 {challenge.upper()}"]
    if lesson == "ssh":
        method = SSH_METHODS.get(data["verification_method"])
        path = data["relative_path"]
        if not method:
            raise ValueError("请选择实际使用的主机核对方式")
        if not isinstance(path, str) or not fullmatch(r"(?:[a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-]+\.txt", path) or len(path) > 90:
            raise ValueError("填写本人练习目录下的相对文件名，例如 lab-practice/check.txt")
        if data.get("host_identity_confirmed") is not True:
            raise ValueError("先完成主机身份核对，再登记读文件结果")
        lines.extend([f"主机身份已核对。方式为{method}。", f"相对路径 {path}",
                      f"读取结果 {allowed_marker(data['read_marker'])}", "已使用 exit 退出会话。"])
        if data.get("signed_out") is not True:
            raise ValueError("请先退出课程会话并确认")
    else:
        answer = run("vpn", data)
        before, after = data["before"], data["after"]
        if not answer["same_resource"]:
            raise ValueError("重新记录同一个课程核验页面")
        if data.get("disconnected") is not True:
            raise ValueError("请按课程要求结束本次 VPN 会话并确认")
        lines.append(f"目标为教师指定资源 {verify_alias(before['resource_alias'])}。")
        for label, observation in [("接入前", before), ("接入后", after)]:
            status = observation["status"]
            page = PAGE_LABELS[observation["result"]]
            lines.append(f"{label} {page}" + (f"，HTTP {status}。" if status is not None else "。"))
        if answer["observed_authorized_access"]:
            lines.append(f"页面公开标记 {allowed_marker(data['page_marker'])}")
            lines.append("观察到指定课程内容。" if not answer["access_changed"] else "接入后首次观察到指定课程内容。")
        else:
            lines.append("本次未观察到指定课程内容，保留现象供助教排查。")
        lines.append("已结束本次课程 VPN 会话。")
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description="整理可在平台验收输入框粘贴的摘要")
    parser.add_argument("lesson", choices=("ssh", "vpn"))
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--sample", action="store_true", help="预览离线样例格式")
    args = parser.parse_args()
    try:
        document = json.loads(read_text(args.input))
        if not isinstance(document, dict):
            raise ValueError("报告输入须为 JSON 对象")
        result = format_report(args.lesson, document, args.sample)
    except (KeyError, OSError, TypeError, ValueError) as error:
        parser.exit(2, f"检查记录：{error}\n")
    sys.stdout.reconfigure(encoding="utf-8")
    print(result)


if __name__ == "__main__":
    main()
