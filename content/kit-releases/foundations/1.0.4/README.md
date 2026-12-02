# Linux 目录、文件和权限取证

这个工程把同名文件、带空格路径、真实错误退出和权限显示放在同一次练习里。所有操作都在解包目录下新建的一次性课堂目录中进行。没有下载依赖或设备连接。

## 开始

- Linux 在解包目录打开 Bash；Windows 在同一目录打开 Git Bash（文件管理器右键菜单也可进入），不用 PowerShell 执行这一条。
- 先用 `ls` 确认解包层有 `scripts` 与 `guide`，再运行 `bash scripts/path_lab.sh`。
- 输出第一行 `session=...` 指出练习记录目录。同目录每次运行会产生新的 `lab-session.*`。保留一次结果后，可在文件管理器删除自己生成的该目录。
- 打开[逐步讲义](guide/linux.md)，将观察与 [预期关键行](fixtures/terminal-expected.txt) 对照。
- 既有路径模型保持可运行。Windows 可执行 `py -3 -B lab.py linux`。Linux 将 `py -3` 换成 `python3`。模型输出是对路径的预测，终端演练提供真实读取与文件模式证据。

原教学代码与回归测试使用 Python 3.12 标准库。实跑演练使用 Bash 及其环境中的 `pwd`、`ls`、`cat`、`mkdir`、`mktemp`、`chmod`。在 Windows Git Bash 和 Ubuntu 24.04 WSL 的本项目 Windows 盘挂载点实跑了读取、切换目录、退出码和权限字段观察。原生 Linux 文件系统的权限解释见 GNU 手册。
