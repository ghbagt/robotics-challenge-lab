<!-- materials -->
刚开始学编程时，先做一件小事：让电脑从文件里读出一个名字，打印一句问候，并数出名字有几个字符。浏览器已经准备好示例和两种练习窗口。读完步骤 1 后，打开「动手实操」，可以在真正的隔离 Python 中看到 `hello, robot team` 和 `10`。不需要连接机器人。

## 第 1 步 · 分清代码编辑器和终端

**原理**　编辑器里的代码由 Python 读取。终端里的命令由 Shell 读取。PowerShell 的 `PS …/robot-lab>` 是提示符，表示当前文件夹为 `robot-lab`。提示符右侧才是输入区域。

**输入位置**　「动手实操」→「在编辑器保存，在终端运行」→「PowerShell 模拟终端」。逐条输入，按 Enter 执行。

```powershell
Get-Location
Get-ChildItem hello.py
py -3 --version
```

- `Get-Location` 查看当前文件夹。它的结果末尾应是 `robot-lab`。
- `Get-ChildItem` 列出文件或目录。附上 `hello.py`，就只查当前目录中这个相对文件名。`.py` 是扩展名。
- `py` 是 Windows 的 Python 启动器，`-3` 选择 Python 3，`--version` 查询版本并退出。模拟环境显示 `Python 3.12.0`。

**通关结果**　能在模拟终端找到 `hello.py`，并把三张代码卡放到对应区域。`name = "Ada"` 是要写进 Python 文件的语句。

**本步 AI 提示词**　我有一行 Python 赋值语句和一条 PowerShell 命令。请让我先判断每条输入应该送给哪种程序，并让我用提示符和输出说明理由。

<!-- practice -->
## 第 2 步 · 在隔离终端运行第一份 Python 文件

**输入位置**　找到下方「Python 代码终端」的 `hello.py` 编辑框。其中预填了这四行。按「运行 Python」执行编辑框当时的内容。页面的 `$ python hello.py` 记录的是本次运行，按钮已代为启动解释器。

```python
name = "robot team"
message = f"hello, {name}"
print(message)
print(len(name))
```

第 1 行把双引号包住的文本存入 `name`。第 2 行的 `f` 让 Python 把 `{name}` 换成变量的内容，完成问候语后存入 `message`。第 3 行用 `print` 把问候写到终端。第 4 行先算 `len(name)` 得到字符数，再把数交给外层 `print`。每条 `print` 默认换一行。

```text
hello, robot team
10
[进程退出，退出码 0]
```

**通关结果**　能解释 `robot` 的 5 个字符、空格的 1 个字符和 `team` 的 4 个字符怎样加成 10。退出码 0 表示程序成功执行。

**本步 AI 提示词**　请先让我手数这个名字的字符，再帮我检查在第几行第一次生成了问候语，在第几行才对终端输出。

## 第 3 步 · 改名字，对照浏览器执行和文件保存

**输入位置**　在「Python 代码终端」把第一行改为 `name = "Ada"` ，其他三行保持原样。猜两行输出，再点击「运行 Python」，应得到 `hello, Ada` 和 `3`。

再去「PowerShell 模拟终端」上方的模拟编辑器，输入 `Ada` 后先直接在模拟终端键入 `py -3 hello.py`。它读的是模拟文件上一次保存的内容，仍显示 `hello, robot team` 和 `10`。点「保存到文件」后重跑，模拟结果变为 `hello, Ada` 和 `3`。`py -3 hello.py` 的最后一项是交给 Python 的脚本路径。

**通关结果**　能说明同一个名字在哪个编辑框中修改，两个窗口分别运行哪一份内容，以及为什么本地文件编辑完还要保存。

**本步 AI 提示词**　编辑器已经改成 Ada，模拟终端仍输出旧名字。请让我指出应该先检查的状态，并预测保存后的输出。

## 第 4 步 · 复现一个代码错误和一个目录错误

**输入位置**　在隔离终端删除第一行末尾的双引号，把 `name = "Ada"` 变成 `name = "Ada`。运行结果会在 `hello.py 第 1 行` 报 `SyntaxError`，退出码为 `1`。先检查文本是否闭合，再补上引号运行。两行输出与退出码 0 表示已经恢复。

再到模拟终端逐条执行。`cd` 改变当前目录，`..` 表示上一级，`robot-lab` 是 Documents 中的子目录名。

```powershell
cd ..
py -3 hello.py
Get-ChildItem
cd robot-lab
py -3 hello.py
```

第一条运行文件的命令会提示 `python: can't open file 'hello.py'`。`Get-ChildItem` 在 Documents 中列出 `robot-lab`，进入它后就能找到文件。若连 `py -3 --version` 都无法显示 Python 版本，则先核对模拟终端的「Python 3 可以启动」状态。

**通关结果**　能分别解释 `SyntaxError` 和 `can't open file` 出自哪一步，并在每种错误修复后重新得到正确输出。

**本步 AI 提示词**　给我两条线索，一条是文件找不到，一条是 Python 第一行语法错误。先让我各说一项最小的检查，再评价我的回答。

<!-- review -->
## 第 5 步 · 换一个名字，独立预测并完成情境题

**输入位置**　回「动手实操」的 `hello.py` 编辑框，自己选一个含空格的名字，先记录预计问候语与字符数，再运行对照。随后回这里完成情境题。浏览器运行用于自己验证，通关状态由下方情境题记录。

**通关结果**　新输入得到两行正确输出，且本页提交记录显示已通过。若判断题失分，回到步骤 4 复现同一种错误再答。

**本步 AI 提示词**　请给我两个包含空格但长度不同的新名字，让我先预测字符数，再告诉我如何用程序验证。

## 第 6 步 · 在另一个目录复跑并带去下一关

运行后可以从「Python 代码终端」下载「已运行代码」和「终端记录」，也可以从「完整源码」下载并解压基础课包。在含 `hello.py` 的新目录打开终端。Windows 资源管理器地址栏可输入 `powershell` 打开那个目录。以下两组任选本机适用的一组。`pwd` 显示 Bash 当前目录，`ls -l hello.py` 列出这个文件的详细信息，`python3` 启动 Python 3。

```powershell
Get-Location
Get-ChildItem hello.py
py -3 hello.py
```

```bash
pwd
ls -l hello.py
python3 hello.py
```

**通关结果**　从新位置得到与浏览器相同的两行基线输出。保留 `hello.py` 及运行结果，把本关学到的目录和解释器检查方法用于下一关的脚本。

**本步 AI 提示词**　我有网页和本机的两段输出。请让我先比较目录、文件和运行方式，再从结果判断有没有执行同一份程序。

[样板 · Python 基础](https://github.com/ghbagt/minipi-guide/blob/2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8/docs/02-python.md)

