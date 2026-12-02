"""Run a publisher and subscriber in distinct processes on IPv4 loopback."""

import argparse
import json
from pathlib import Path
import secrets
import socket
from time import monotonic

from twist import LOCAL_SCOPE, MAX_LINE, MAX_MESSAGES, ROOT, encode, frames, read_json, write_new

LOOPBACK = "127.0.0.1"


def read_packet(channel):
    row = channel.readline(MAX_LINE + 1)
    if not row:
        return None, True
    if len(row) > MAX_LINE or not row.endswith(b"\n"):
        raise ValueError("Packet exceeds the course line size or is incomplete")
    return json.loads(row), False


def capture_socket(connection, nonce, idle_seconds):
    rows = []
    deadline = monotonic() + idle_seconds
    with connection.makefile("rb") as stream:
        try:
            connection.settimeout(idle_seconds)
            hello, closed = read_packet(stream)
            if closed or hello != {"scope": LOCAL_SCOPE, "session": nonce}:
                return rows, "transport_error"
            while True:
                remaining = deadline - monotonic()
                if remaining <= 0:
                    return rows, "idle_timeout"
                connection.settimeout(remaining)
                packet, closed = read_packet(stream)
                if closed:
                    return rows, "sender_closed"
                if len(rows) == MAX_MESSAGES:
                    return rows, "message_limit"
                rows.append(packet)
        except TimeoutError:
            return rows, "idle_timeout"
        except (OSError, ValueError):
            return rows, "transport_error"


def listen(session_path, capture_path, timeout=12.0):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.bind((LOOPBACK, 0))
        listener.listen(1)
        listener.settimeout(timeout)
        nonce = secrets.token_hex(16)
        write_new(session_path, encode({"scope": LOCAL_SCOPE, "port": listener.getsockname()[1], "session": nonce}))
        print(f"Subscriber ready on {LOOPBACK} (classroom only).", flush=True)
        try:
            connection, _ = listener.accept()
        except TimeoutError:
            rows, terminal = [], "accept_timeout"
        else:
            with connection:
                rows, terminal = capture_socket(connection, nonce, min(timeout, 2.0))
    write_new(capture_path, encode({"scope": LOCAL_SCOPE, "frames": rows, "terminal": terminal}))
    print(f"Subscriber stored {len(rows)} observed packets; terminal={terminal}.")


def publish(session_path, case):
    session = read_json(session_path)
    port = session.get("port")
    nonce = session.get("session")
    if session.get("scope") != LOCAL_SCOPE or type(port) is not int or not 1 <= port <= 65535:
        raise ValueError("Use the current subscriber's local classroom session file")
    if not isinstance(nonce, str) or len(nonce) != 32 or any(c not in "0123456789abcdef" for c in nonce):
        raise ValueError("Session token is invalid")
    outgoing = frames(case)
    with socket.create_connection((LOOPBACK, port), timeout=2.0) as publisher:
        publisher.sendall(encode({"scope": LOCAL_SCOPE, "session": nonce}))
        for packet in outgoing:
            publisher.sendall(encode(packet))
        publisher.shutdown(socket.SHUT_WR)
    print(f"Publisher wrote {len(outgoing)} packets to its local socket.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="role", required=True)
    receive = sub.add_parser("listen")
    receive.add_argument("--session", type=Path, required=True, help="new local rendezvous file")
    receive.add_argument("--capture", type=Path, required=True, help="new receiver JSON file")
    receive.add_argument("--timeout", type=float, default=12, help="seconds to wait for sender, from 0.1 to 120")
    send = sub.add_parser("publish")
    send.add_argument("--session", type=Path, required=True)
    send.add_argument("--input", type=Path, default=ROOT / "fixtures" / "spin-then-zero.json")
    args = parser.parse_args()
    try:
        if args.role == "listen":
            if not 0.1 <= args.timeout <= 120:
                raise ValueError("Choose a timeout in [0.1, 120] seconds")
            listen(args.session, args.capture, args.timeout)
        else:
            publish(args.session, read_json(args.input))
    except (AttributeError, OSError, OverflowError, TypeError, ValueError) as error:
        parser.exit(2, f"Classroom transport: {error}\n")


if __name__ == "__main__":
    main()
