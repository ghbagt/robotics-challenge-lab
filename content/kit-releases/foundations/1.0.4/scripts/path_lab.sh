#!/usr/bin/env bash
# A controlled file-and-path walkthrough. Each run keeps its own new directory.
set -eu
unset CDPATH
export LC_ALL=C

source_dir=$(cd -- "$(dirname -- "$BASH_SOURCE")" && pwd -P)
root=$(cd -- "$source_dir/.." && pwd -P)
session=$(mktemp -d "$root/lab-session.XXXXXX")
printf 'session=%s\n' "$session"

cd -- "$session"
mkdir -p lab-practice "run notes"
printf '%s\n' 'parent archive' > result.txt
printf '%s\n' 'robot ready' > lab-practice/result.txt
printf '%s\n' 'bench note' > "run notes/result.txt"

printf '\n[parent]\n'
pwd -P
ls -ldn ./result.txt lab-practice/result.txt
printf 'parent_result='
cat ./result.txt
printf 'child_from_parent='
cat lab-practice/result.txt
printf 'quoted_path='
cat "run notes/result.txt"

cd -- lab-practice
printf '\n[child]\n'
pwd -P
printf 'child_from_child='
cat ./result.txt
printf 'parent_from_child='
cat ../result.txt

printf '\n[wrong_path]\n'
if cat lab-practice/result.txt 2> wrong-path.log; then
    printf 'Expected this nested path to be absent.\n' >&2
    exit 2
else
    printf 'wrong_path_exit=%s\n' "$?"
    cat wrong-path.log
fi

printf '\n[permissions]\n'
printf 'requested_mode=600\n'
if chmod 600 ./result.txt; then
    listing=$(ls -ldn ./result.txt)
    printf '%s\n' "$listing"
    mode=${listing:0:10}
    printf 'observed_mode=%s\n' "$mode"
    if [[ "$mode" == '-rw-------' ]]; then
        printf 'permission_observation=mode_matches_requested\n'
    else
        printf 'permission_observation=mode_differs_from_request\n'
    fi
else
    printf 'permission_observation=change_unavailable\n'
fi
printf 'current_account_content='
cat ./result.txt
printf 'other_account_checked=no\n'
