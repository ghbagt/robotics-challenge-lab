#!/usr/bin/env bash
set -eu

if [ "$#" -ne 1 ] || [ ! -f "$1" ]; then
    printf '%s\n' '用法：bash scripts/check_log.sh 你保存的脚本.sh' >&2
    exit 2
fi

submission=$(cd -- "$(dirname -- "$1")" && pwd -P)/$(basename -- "$1")
workspace=$(mktemp -d)
trap 'rm -rf -- "$workspace"' EXIT
# Keep the uploaded Windows file intact while Bash receives LF line endings.
sed -e '1s/^\xEF\xBB\xBF//' -e 's/\r$//' "$submission" > "$workspace/submission.sh"
submission="$workspace/submission.sh"
cd -- "$workspace"

check_report() {
    local label=$1 count=$2 case_dir
    case_dir="$workspace/$label"
    mkdir -p -- "$case_dir/session input"
    cat > "$case_dir/session input/actions.log"
    cp -- "$case_dir/session input/actions.log" "$case_dir/expected-source"
    if ! (
        cd -- "$case_dir"
        bash "$submission" 'session input' 'session results'
    ); then
        printf '%s\n' "$label：脚本应以状态 0 退出。" >&2
        return 1
    fi

    awk '/^STOP / {print}' "$case_dir/expected-source" > "$case_dir/expected-stops"
    printf 'stop_count=%s\n' "$count" > "$case_dir/expected-summary"
    cmp -- "$case_dir/expected-source" "$case_dir/session input/actions.log"
    cmp -- "$case_dir/expected-source" "$case_dir/session results/actions.log"
    test "$(stat -c '%a' -- "$case_dir/session results/actions.log")" = 600
    cmp -- "$case_dir/expected-stops" "$case_dir/session results/stops.txt"
    cmp -- "$case_dir/expected-summary" "$case_dir/session results/summary.txt"
    printf '%s\n' "$label：原件、报告和 600 权限均符合预期。"
}

printf '%s\n' 'FORWARD 1' 'STOP course edge' 'STOPPED monitor' 'STOP end' | check_report '带空格路径' 2
printf '%s\n' 'FORWARD 1' 'WAIT for STOP' | check_report '没有停车行' 0
