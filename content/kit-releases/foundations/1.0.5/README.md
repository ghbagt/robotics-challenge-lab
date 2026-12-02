# Linux 基础实验课包

1. 阅读[六步讲义](guide/linux.md)。
2. 在解包根目录用 Bash 运行 `bash scripts/setup_practice.sh`，进入输出的 session 目录，复查同名文件和带空格的路径。
3. 补齐[停车日志整理脚本](starter/collect_stops.sh)，然后运行 `bash scripts/check_log.sh starter/collect_stops.sh`。自测使用临时目录中的两组记录。
4. 在关卡的「提交与验收」导入这个 .sh 文件。用 `$1` 和 `$2` 接入输入目录与输出目录。

本地权限复测可在 Linux 或 WSL 家目录完成。源码中的 [lab.py](lab.py) 是路径观察的小程序，默认运行 `python3 -B lab.py linux`。
