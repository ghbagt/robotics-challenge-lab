#!/usr/bin/env bash
set -eu

kit=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
session=$(mktemp -d -- "./linux-files.XXXXXX")
mkdir -p -- "$session/lab-practice/bench notes"
printf '%s\n' 'parent archive' > "$session/result.txt"
printf '%s\n' 'robot ready' > "$session/lab-practice/result.txt"
cp -- "$kit/fixtures/actions.log" "$session/lab-practice/bench notes/actions.log"
printf 'session=%s\n' "$(cd -- "$session" && pwd -P)"
