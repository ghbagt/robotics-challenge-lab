# 当前目录、同名文件和权限

目录是路径的起点。两个目录都可以有 `result.txt`，实际读出哪一份，取决于路径。通过这次练习区分三种情况：读到了期望内容、读到了另一个同名文件、命令找不到文件。再观察权限请求与实际显示。

![解包后在父目录和子目录分别读取同一任务文件](../figures/relative-path.png)

## 准备与第一次运行

使用自己的解包目录。Linux 在此打开 Bash，Windows 在此打开 Git Bash。先输入 `pwd -P`，再输入 `ls`。看到 `scripts` 后运行：

```bash
bash scripts/path_lab.sh
```

脚本每次用 `mktemp -d` 在解包层建立一个新目录，写入三份教学文件，然后切换工作目录、执行真实命令、保存错误与观察权限。它不会读取操作系统配置、公共文件或网络。头部的 `session=...` 是这次新目录的绝对路径。复制等号后的路径，手工输入 `cd "复制来的路径"`。路径前导斜杠从文件系统可见的根开始；相对路径从 `pwd` 显示的工作目录开始。

## 亲手逐项复做

在上述 `session` 目录先做以下观察。读之前先猜是哪一份。

```bash
pwd -P
ls -ldn ./result.txt lab-practice/result.txt
cat ./result.txt
cat lab-practice/result.txt
cat "run notes/result.txt"
cd lab-practice
pwd -P
cat ./result.txt
cat ../result.txt
cat lab-practice/result.txt
echo $?
```

| 所在位置与命令 | 观察 |
| --- | --- |
| 父目录运行 `cat ./result.txt` | 打印 `parent archive` |
| 父目录运行 `cat lab-practice/result.txt` | 打印 `robot ready` |
| 父目录运行 `cat "run notes/result.txt"` | 整个引号内路径是一个参数，打印 `bench note` |
| 子目录运行 `cat ./result.txt` 和 `cat ../result.txt` | 分别打印 `robot ready`、`parent archive` |
| 子目录再次运行 `cat lab-practice/result.txt` | 路径会多拼一层 `lab-practice`。实际命令失败，紧跟的 `echo $?` 显示非零 |

`.` 表示当前目录，`..` 表示上一级。错误发生后先读 `pwd`，接着用 `ls -ldn` 检查目标，再看内容。读到了同名文件时，返回码仍可能是 0；需要把输出内容与任务预期对照。

## 读懂权限结果

脚本只在新创建的任务文件上试一次 `chmod 600 ./result.txt`，之后用 `ls -ldn` 读当前显示。开头 `-` 表示普通文件，后九位每三位分别对应属主、属组和其他人。原生 Linux 文件系统的常用权限模式下，`-rw-------` 表示属主经普通文件权限位取得读与写，属组和其他人未从这些位获得权限。目录的进入权限和系统的其他访问限制还需另看。

如果显示 `mode_differs_from_request`，记录实际字段，不要按预期补填。工程实测中，Windows Git Bash 在 Windows 文件系统上显示 `-rw-r--r--`，Ubuntu 24.04 WSL 的 Windows 盘挂载点显示 `-rwxrwxrwx`。这两次的 `chmod` 均返回成功，但观察字段依然不同于请求。Windows 挂载权限由挂载选项及 Windows 权限影响。报告的 `other_account_checked=no` 表明只观察了当前账号。需要在课内验证真实 Linux 文件模式时，请使用已获准的原生 Linux 练习目录，保留实际输出。

## 独立练习与验收

回到本次 `session` 父目录，新建自己的 `trial`。在其中写 `robot replay` 到另一个 `result.txt`。分别从父、子目录读取新文件，各保存一次 `pwd -P`、`ls -ldn` 和 `cat`。再挑一个命令先写出预期路径和退出状态，现场验证。打开网站「提交与验收」，做原有的路径、权限、证据三道情境题。

旧版的 `py -3 -B lab.py linux` 会用 `PurePosixPath` 将示例工作目录和相对路径组合，输出如下：

```json
{"directory":"/course/exercise","absolute_file":"/course/exercise/notes/run.txt","inspect":["pwd","cat notes/run.txt"]}
```

这段完整 Python 教学代码解释路径组合，终端脚本提供运行证据。运行 `py -3 -B -m unittest -v` 可回归既有基础用例。终端没有 `bash` 时，Windows 参阅 Git for Windows，或由助教打开课程 Linux 练习环境。执行途中提示找不到脚本时，先确认已经解包并在含 `scripts` 的目录。

[GNU Bash 基本命令](https://www.gnu.org/software/bash/manual/bash.html#Bourne-Shell-Builtins) · [GNU 文件权限位](https://www.gnu.org/software/coreutils/manual/html_node/Mode-Structure.html) · [Microsoft WSL 权限语义](https://learn.microsoft.com/en-us/windows/wsl/file-permissions) · [Git for Windows](https://gitforwindows.org/)
