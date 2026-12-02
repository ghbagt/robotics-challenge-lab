<!-- materials -->
## 第 1 步 · 把机器人日志变成一份能交接的报告

机器人刚完成一轮试跑，日志里同时出现了前进、转弯、停下和等待等记录。这一关要找出以大写 STOP 和一个空格开头的停车记录，保留原日志，再把结果交给下一组同学。先用网页终端逐条操作，最后把同一流程写进 Bash 脚本。

Linux 是运行在机器人主控板等设备上的操作系统。Bash 是接收命令并执行它们的一种 Shell。使用 Windows 时，PowerShell 里的命令默认在本机运行。通过 SSH 登录后，命令在提示符所指的远端执行。本关的「网页 Bash 练习台」自带课程用的虚拟文件，可以马上开始。

**输入位置**　「动手实操」中的「网页 Bash 练习台」。看到 `student@linux-lab` 和当前目录后，把代码框里的命令逐行输入，按回车或点击「运行命令」。`$` 是提示符的一部分，复制命令时从提示符后面开始。

**通关结果**　能指出网页终端的当前目录，说明它和自己在 Windows 上打开的文件夹可以是两个位置。

**本步 AI 提示词**　给我一段本机和远端的提示符，让我先判断命令实际在哪台机器上运行，再说明我的依据。

## 第 2 步 · 先定位，解决两个同名文件读错的问题

样例目录如下。两份 `result.txt` 名字相同，所在目录和文件内容不同。

```text
/home/student/
├── result.txt             内容为 parent archive
└── lab-practice/
    ├── result.txt         内容为 robot ready
    └── bench notes/
        ├── actions.log    有停车记录
        └── no-stops.log   无停车记录
```

**输入位置**　网页 Bash 练习台。若已经做过后面的步骤，先点「重置练习」，回到 `/home/student`，再逐条运行下面的命令。

```bash
pwd
ls -l
cat ./result.txt
cd lab-practice
pwd
cat ./result.txt
cat /home/student/result.txt
```

- `pwd` 显示当前所在目录。`ls` 列出目录里的名字，加 `-l` 会同时显示权限、属主等信息。开头是 `d` 的条目是目录，开头是 `-` 的是普通文件。
- `cat` 把文件内容打印到终端。`./` 从当前目录开始找。`cd lab-practice` 把当前目录切换为当前目录下的 `lab-practice`。`cd ..` 则回到上一级。
- `/home/student/result.txt` 以 `/` 开头，是从文件系统根目录起算的绝对路径。从两个目录运行都会找到家目录下的那一份。`~` 是家目录的简写，这里的值是 `/home/student`。

**通关结果**　第一次 `pwd` 和 `cat ./result.txt` 分别得到 `/home/student` 和 `parent archive`。切换目录后分别得到 `/home/student/lab-practice` 和 `robot ready`。最后用绝对路径依然读到 `parent archive`。

**本步 AI 提示词**　我换目录后用同一条 cat 命令读到了不同内容。请让我先根据 pwd 指出两次实际读到的完整路径。

<!-- practice -->
## 第 3 步 · 在带空格的目录里找出停车行

<!-- practice-console -->

**输入位置**　网页 Bash 练习台。确认当前目录为 `/home/student/lab-practice`。先复现一次路径错误，再修好。

```bash
cat bench notes/actions.log
cat -n "bench notes/actions.log"
grep -n '^STOP ' "bench notes/actions.log"
grep '^STOP ' "bench notes/actions.log" | wc -l
```

第一条没有引号。Bash 会把 `bench` 和 `notes/actions.log` 拆开，网页终端提示用法并显示退出状态 `2`。第二条把整个带空格的路径放在双引号中，Bash 会把它作为一个参数交给 `cat`。`-n` 在终端输出上加行号，原文件不变。

`grep` 用模式找行。第三条中 `^` 表示行首，`STOP` 后那个空格也参与匹配。`grep -n` 将匹配行的原始行号显示出来。最后一条省去 `-n`，用管道 `|` 把匹配的文本交给 `wc -l`，按换行计数。

```text
2:STOP bumper hit
4:STOP end of run
2
```

前两行是第三条命令的结果。最后的 `2` 是第四条命令的结果。

**通关结果**　临时运行 `grep -n '^STOP' "bench notes/actions.log"`，去掉模式里的空格后会多出 `5:STOPPED motor armed`。恢复空格再运行，行号回到 2、4。第 6 行 `NOTE STOP requested` 中的 STOP 不在行首。能解释为什么报告要用带行首和空格的完整条件。

**本步 AI 提示词**　用 STOP、STOPPED 和 NOTE STOP 三种短日志问我哪些行会被选中，再让我解释单引号内的空格。

## 第 4 步 · 保留原件，在报告目录写三份文件

**输入位置**　仍在 `/home/student/lab-practice` 里的网页 Bash 练习台。第一次做时建立 `report` 目录。按顺序运行下面的命令。

```bash
mkdir report
cp "bench notes/actions.log" report/actions.log
chmod 600 report/actions.log
ls -l report/actions.log
grep '^STOP ' "bench notes/actions.log" > report/stops.txt
wc -l < report/stops.txt
printf 'stop_count=%s\n' 2 > report/summary.txt
cat report/summary.txt
```

第一条的 `mkdir` 建结果目录。`cp` 的第一个参数是原文件，第二个参数是副本路径。接下来的 `chmod 600` 只改副本的权限。`6 = 4 + 2` 表示文件属主可读、可写，后两个 `0` 分别表示属组和其他人无权限，因此 `ls -l` 会显示 `-rw-------`。

`>` 把命令输出写入指定文件，已有内容会被覆盖。用它生成停车行，每一轮都获得本轮的结果。`<` 把 `stops.txt` 的内容交给 `wc -l`，终端返回 `2`。`printf` 用第二个参数替换格式串里的 `%s`，`\n` 表示换行。最后一条显示 `stop_count=2`。这里先手动填刚读到的数值，下一步再让脚本自己读取。

**通关结果**　回到上方练习台，打开「用管道和重定向完成停车报告」，保留「包含停车的 actions.log」，点「核对 report 目录」。应显示「练习通过：报告三份文件都符合预期。」再换一份没有停车记录的日志验证一次。

```bash
grep '^STOP ' "bench notes/no-stops.log" > report/stops.txt
echo $?
wc -l < report/stops.txt
cp "bench notes/no-stops.log" report/actions.log
chmod 600 report/actions.log
printf 'stop_count=%s\n' 0 > report/summary.txt
```

`grep` 找不到匹配行时返回 `1`，所以紧跟着运行 `echo $?` 会看到 `1`。它表示上一条命令的退出状态。重定向已经创建空文件，因此下一条 `wc -l` 得到 `0`。把核对输入换成「零匹配的 no-stops.log」并重新检查。

**本步 AI 提示词**　我看见了退出状态 1 和计数 0。请让我先判断是否应该保留本轮报告，再让我分别解释这两个数字。

## 第 5 步 · 把重复的操作写进 Bash 脚本

**输入位置**　下面的「运行完整的 Bash 脚本」。在 `collect_stops.sh` 编辑框实现你的脚本，点击「运行 Bash」，先验证两个公开输入。

<!-- practice-script -->

编辑框的起步脚本已经检查输入参数数目。`#!/usr/bin/env bash` 指定 Bash 解释器。`set -eu` 让未处理的命令错误和未定义变量尽早暴露。`$#` 是参数个数，`-ne 2` 表示不等于 2，`>&2` 把用法写到错误输出。`exit 2` 结束本次错误调用。

用 `$1` 接收输入目录，用 `$2` 接收输出目录。下列两行把位置参数保存到变量。变量赋值的等号两侧不留空格。

```bash
source_dir=$1
report_dir=$2
```

给上一步的复制、权限及写入命令换成变量路径，如 `"$source_dir/actions.log"`。双引号让包含空格的整条路径仍是一个参数。脚本里可以用 `mkdir -p "$report_dir"` 按需创建目录。`-p` 允许目录已经存在，便于重复运行。生成匹配行时可对照 `awk '/^STOP / {print}'`。斜线内的是筛选条件，`{print}` 按输入顺序打印匹配的原行。用这种写法时，空结果也会正常结束。若用 `grep`，要单独处理「无匹配」的退出状态 `1`。计数可用 `$(wc -l < "$report_dir/stops.txt")` 取出，再用 `printf` 写报告。本节的完整脚本框使用真实隔离 Bash。`$()`、脚本执行、`mkdir -p` 等在这里使用。

**通关结果**　公开用例分别给出 `stop_count=2` 和 `stop_count=0`。两组都要保留原件，输出副本权限都要为 `600`。如果失败，优先对照检查项指出的文件，确定是路径、筛选结果还是权限出了问题。

**本步 AI 提示词**　请帮我读一条脚本评测失败信息，先让我指出对应的命令和文件，再让我提出一个修改。

<!-- review -->
## 第 6 步 · 用新日志做正式验收

**输入位置**　上一步公开自测通过后，点击「将通过自测的脚本带入验收」。也可在本页上传或粘贴自己的 `.sh`。平台会在新的工作目录调用 Bash，给脚本两个可能含空格的相对目录参数。原输入目录中有 `actions.log`。

用下面四项检查自己的脚本。

1. 原始 `actions.log` 的内容保持完整。输出目录里有同名的逐字节副本，权限为 `600`。
2. `stops.txt` 只保留以大写 `STOP` 后接一个空格开头的完整行。按输入顺序保留重复记录。无匹配时创建空文件。
3. `summary.txt` 只有一行 `stop_count=N`，数字是匹配条数，行末有换行。
4. 结果目录可能有上一轮文件。用本轮结果覆盖旧报告并使脚本以状态 `0` 结束。

本机复做时，从「完整源码」下载并解压课包 1.0.5。将自己写好的脚本保存为 `starter/collect_stops.sh` 后，在解压目录里打开 Linux 或 WSL Bash，运行下面的命令。

```bash
bash scripts/check_log.sh starter/collect_stops.sh
```

`bash` 执行课包的检查器 `scripts/check_log.sh`，后面的路径是你要检查的脚本。检查器使用独立临时目录、带空格路径和零匹配输入。WSL 下做权限检查时，让课包位于 Linux 家目录，避免 Windows 挂载盘的权限表现影响结果。

**通关结果**　正式提交通过三组隔离测试。保留本次的脚本、通过记录和一组可复跑的日志。后面的 Python 与 ROS 关也会用输入和终端输出核对机器人动作。

**本步 AI 提示词**　给一份有重复停车行和旧报告的例子，让我先预测本轮三个输出文件，再解释为什么需要重跑时覆盖旧文件。

[样板 · SSH 与 Linux](https://github.com/ghbagt/minipi-guide/blob/2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8/docs/01-ssh-linux.md) · [GNU Bash 官方文档](https://www.gnu.org/software/bash/manual/bash.html#Bourne-Shell-Builtins)

