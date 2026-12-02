#!/usr/bin/env bash
set -eu

if [ "$#" -ne 2 ]; then
    printf '%s\n' '用法：bash collect_stops.sh 输入目录 输出目录' >&2
    exit 2
fi

source_dir=$1
report_dir=$2

# TODO: 创建 report_dir 并复制 actions.log，给日志副本设置所需权限。
# TODO: 保持原有顺序，提取以 STOP 后接空格开头的行。
# TODO: 为本轮结果写入一行 stop_count=N。
