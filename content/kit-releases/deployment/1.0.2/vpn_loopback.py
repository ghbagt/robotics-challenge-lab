"""Start an ephemeral 127.0.0.1 HTTP sample, collect two observations and exit."""

import argparse
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from pathlib import Path
from threading import Thread

from lab import run


HOST = "127.0.0.1"
ROUTE = "/lesson/check"
ALIAS = "training-check"
RESULTS = {
    "before": (403, b"course_access_denied"),
    "ready": (200, b"course_check_ok"),
    "login": (200, b"sign_in_required"),
    "redirect": (302, b"continue_to_sign_in"),
}


class FixturePage(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != ROUTE:
            self.send_error(404)
            return
        status, body = RESULTS[self.server.phase]
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if status == 302:
            self.send_header("Location", "/lesson/sign-in")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args):
        pass


def observe(port):
    connection = HTTPConnection(HOST, port, timeout=3)
    try:
        connection.request("GET", ROUTE)
        response = connection.getresponse()
        status, body = response.status, response.read(512)
    finally:
        connection.close()
    result = {
        (403, b"course_access_denied"): "denied",
        (200, b"course_check_ok"): "course_page",
        (200, b"sign_in_required"): "login_page",
        (302, b"continue_to_sign_in"): "redirect",
    }.get((status, body), "other_response")
    return {"resource_alias": ALIAS, "status": status, "result": result}


def exercise(after):
    with HTTPServer((HOST, 0), FixturePage) as server:
        server.phase = "before"
        worker = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
        worker.start()
        try:
            before = observe(server.server_port)
            server.phase = after
            following = observe(server.server_port)
        finally:
            server.shutdown()
            worker.join()
    return {"authorized": True, "before": before, "after": following, "source": "loopback_fixture"}


def main():
    parser = argparse.ArgumentParser(description="在本机观察 VPN 课程中的三种 HTTP 对照")
    parser.add_argument("--after", choices=("ready", "login", "redirect"), default="ready")
    parser.add_argument("--output", type=Path, help="将本机样例保存到尚不存在的 JSON 文件")
    args = parser.parse_args()
    try:
        observation = exercise(args.after)
        if args.output:
            with args.output.open("x", encoding="utf-8") as stream:
                json.dump(observation, stream, ensure_ascii=True, indent=2)
                stream.write("\n")
        print(json.dumps({**observation, "comparison": run("vpn", observation)}, ensure_ascii=True, indent=2))
    except OSError as error:
        parser.exit(2, f"本机样例运行失败：{error}\n")


if __name__ == "__main__":
    main()
