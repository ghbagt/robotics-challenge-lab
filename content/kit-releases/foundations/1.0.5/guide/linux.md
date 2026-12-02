# Linux 基础 · 从三行记录到停车报告

在 Windows 上用 PowerShell 连接课堂 Linux，或直接打开 WSL 的 Bash。文件与权限练习在自己的目录进行。若在 WSL 中复查 Linux 权限，把课程文件放在 WSL 家目录。Windows 挂载盘显示的权限可能受挂载选项影响。网页的练习终端使用虚拟文件。

## 第 1 步 · 看懂终端和远端提示符

PowerShell 是 Windows 本机的 shell。SSH 登录成功后，后续命令由远端 shell 执行。服务器的主机密钥证明连到哪台机器，登录密码或用户密钥验证你以谁的身份登录。在学校提供的网络上，用教师发给你的主机、账号和指纹。以下地址是占位示例。SSH 使用端口 22 时可省略 `-p 22`。

```powershell
ssh -V
ssh -p 22 student@lab-device.example
```

首次遇到 `SHA256:…`，用课堂提供的指纹核对再确认。指纹发生变化时重新核实主机。密码输入可能不显示字符。超时先查网络与主机，认证失败再查账号或登录方式。站内「SSH 登录课程练习环境」有课堂连接核验。

**检查点**　在发送命令前说出它应在本机还是远端执行。可用 PowerShell 的 `Get-Location` 对照远端的 `pwd`。

## 第 2 步 · 找准路径、账号和权限

连接后分别确认账号、主机和目录。两次 `cd` 会改变当前窗口的工作目录。换窗口后，另一个会话有自己的目录与变量。

```bash
whoami
hostname
pwd
printf '%s\n' "$HOME"
cd /home && pwd
cd ~ && pwd
```

| 符号 | 例子 | 查找起点 |
| --- | --- | --- |
| `/` | `/home/student/result.txt` | 文件系统根目录 |
| `.` | `./result.txt` | 当前工作目录 |
| `..` | `../result.txt` | 当前目录的上一级 |
| `~` | `~/course` | 当前账号的家目录 |
| 双引号 | `"bench notes/actions.log"` | 空格仍属于同一个参数 |

`ls -ld` 显示目录自身，`ls -la` 列出其内容并含隐藏条目。长格式第一位是类型（`d` 为目录），之后三组三位依次是属主、属组、其他人的 `rwx`。目录的 `x` 代表可进入或穿过。普通文件 chmod 600 后为 `-rw-------`，其中 `6=4+2` 表示属主可读、可写。

**检查点**　若两处都叫 `result.txt`，只看文件名无法判断读到哪份。比较 `pwd`、路径和正文三项证据。

## 第 3 步 · 建立个人练习目录

在课堂 Bash 先以 `ls -ld` 检查教师分配的目录。下面的 `read` 会等你键入目录绝对路径，再回到 Bash 提示符。可写位置可能是家目录下的个人子目录，也可能是 `/home` 下的专用目录。两个路径并存时，比较属主和实际内容。

```bash
read -r -p '输入分配给自己的可写目录绝对路径：' WORK
cd -- "$WORK" && pwd -P
```

核对被解析后的实际路径，再建课程目录。等号两边不加空格，`export` 让子进程也能读取 `LAB`，`--` 结束选项解析。

```bash
export LAB="$WORK/mini_pi_course"
mkdir -p -- "$LAB"
cd -- "$LAB" && pwd -P
ls -A
```

**检查点**　`pwd -P` 的末尾是 `mini_pi_course`。如果课程包已解压，也可以从源码根目录执行 `bash scripts/setup_practice.sh`，再进入它打印的 `session=` 路径，复做网页中的同名文件和带空格路径。

## 第 4 步 · 创建、回读并数行

`mktemp -d` 创建本轮独立目录。变量没有设好时，`:?` 形式会提示错误。进入新目录再写入可以避开已有同名文件。`>` 覆盖目标，`>>` 在文件尾追加。

```bash
RUN=$(mktemp -d -- "${LAB:?请先设置 LAB}/files.XXXXXX") && cd -- "$RUN"
pwd -P
printf '%s\n' forward left stop > actions.txt
cat -n actions.txt
wc -l < actions.txt
```

`cat -n` 只在显示时加行号。`wc -l` 数换行，输入重定向 `<` 让输出只有数字。三个词都以换行结束，因此会看到三行和计数 `3`。

## 第 5 步 · 复制、查找、改名与权限

在刚才的练习小目录操作。 `-i` 让覆盖或删除前出现确认。下面的管道把 `cat` 的输出交给 `wc`，而 `-type f` 让 `find` 只列普通文件。用引号把 `*.txt` 交给 `find` 自己匹配。

```bash
cp -i -- actions.txt draft.txt
printf '%s\n' right >> draft.txt
tail -n 2 draft.txt
grep -n 'right' draft.txt
cd ..
find "$RUN" -type f -name '*.txt'
cat "$RUN/draft.txt" | wc -l
cd -- "$RUN"
mv -i -- draft.txt edited.txt
chmod 600 -- edited.txt
ls -l -- edited.txt
```

观察 `4:right`、计数 `4` 和副本的权限。在副本第二行把 `left` 改成 `turn_left`。有 nano 时可运行 `nano -I edited.txt`，按 Ctrl+O、Enter 保存再按 Ctrl+X。使用 vi 时按 `i` 编辑，按 Esc 后输入 `:wq`。也可用 `printf '%s\n' forward turn_left stop right > edited.txt` 在练习目录重写副本。

```bash
grep -n 'turn_left' edited.txt
cat -n actions.txt
pwd -P
touch discard.tmp
rm -i -- discard.tmp
ls -1
```

删除只在本次小目录清理刚创建的空标记。运行后应该还能在原件看到 `left`，而副本显示 `2:turn_left`。若 `grep` 无匹配，它的退出状态通常是 1。可用 `echo $?` 立即检查，或用 `awk '/^WARN / {print}'` 提取精确前缀且让空结果正常结束。

## 第 6 步 · 把课程目录放到课堂 Linux

本地先确认哪一级目录直接含有 `README.md`、`docs` 和 `examples`。在其父目录打开 Windows PowerShell。下面每次读入一项，等待提示后再继续，目标目录使用上一步确认的远端绝对路径。

```powershell
Get-ChildItem .\minipi-guide -Name
$robot = Read-Host '输入分配的账号@主机'
$dest = Read-Host '输入远端 mini_pi_course 绝对路径'
scp -r .\minipi-guide "${robot}:$dest/"
```

`-r` 递归复制，因此适合传干净的课程副本。同名目标文件可能被更新，个人练习保存在该仓库之外的目录。回到远端 Bash，核对是否多套一层目录。

```bash
cd -- "$LAB/minipi-guide" && pwd -P
ls README.md examples/basics/motion_values.py
```

显示两个文件后可继续 Python。若结束连接，运行 `exit` 回到 PowerShell。重开会话时重新设置 `LAB`。

## 通关前自测

先从源码页下载 ZIP。打开所提交的 `starter/collect_stops.sh`，让它按路径参数整理日志。练习任务用 `mkdir -p` 准备结果目录、`cp` 留原件副本、`chmod 600` 设置权限，再从停车匹配结果生成计数。公开自测会覆盖带空格路径和无匹配的输入。

```bash
bash scripts/check_log.sh starter/collect_stops.sh
```

自查 `STOPPED`、普通文本中的 `STOP`、`STOP` 后无空格以及多条重复记录。在 Bash 里把整个路径写成一个带双引号的参数。

## 参考资料

- [Mini Pi+ 第 01 章 SSH 与 Linux](https://github.com/ghbagt/minipi-guide/blob/main/docs/01-ssh-linux.md) · [第 02 章 Python](https://github.com/ghbagt/minipi-guide/blob/main/docs/02-python.md)
- [GNU Bash](https://www.gnu.org/software/bash/manual/bash.html) · [Coreutils 文件权限](https://www.gnu.org/software/coreutils/manual/html_node/Mode-Structure.html) · [WSL 文件权限](https://learn.microsoft.com/en-us/windows/wsl/file-permissions)
- [OpenSSH ssh](https://man.openbsd.org/ssh) · [OpenSSH scp](https://man.openbsd.org/scp)
