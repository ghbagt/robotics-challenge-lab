# 位移函数本机验收工坊

适用于「第一段 Python 控制计算」和「Python 编程验收」。在这里看教师示例、写自己的函数、对照公开用例，再上传同一份自测过的源文件。全程使用 Python 3.12 标准库。

## 从解压到交作业

1. 解压 ZIP。用文件管理器进入含 `check_travel.py` 的目录，在此打开终端。Windows 运行 `py -3 --version`，应看到 `Python 3.12.x`。
2. 运行教师示例，观察它怎样把若干调用串起来。入门关运行 `py -3 -B lab.py rookie-python-travel`，进阶关运行 `py -3 -B lab.py python-function`。输出与 `fixtures/expected.json` 对照。
3. 用文本编辑器打开 `exercises/travel.py`，在自己的副本里补全函数。保留两个参数，函数内的代码缩进四格。保存为 UTF-8 的 `.py` 文件，Windows 文件名请核对扩展名。
4. 用下列命令检查你刚保存的文件。未修改的起步文件会报告 0/5，完成后应有 5/5。

```powershell
py -3 -B check_travel.py exercises/travel.py
```

Linux 将命令开头的 `py -3` 换成 `python3`。如果另存了文件，替换最后一个路径，并用引号包住含空格的路径。这个命令会在电脑上运行所选文件，仅对自己编写或已阅读确认的课程文件使用。网站隔离评测另行执行。

5. 在课页的「提交与验收」上传同一份 `travel.py`，也可将代码全文粘贴到框里。点提交后看每个网站用例的结果。公开自测只覆盖这里列出的输入，网站验收需由网站评测记录确认。

## 文件与查错

| 文件 | 用途 |
| --- | --- |
| `lab.py` | 完整教师示例，解释多段位移、净位移和总路程 |
| `exercises/travel.py` | 本次由你完成并提交的起步文件 |
| `check_travel.py` | 读取你的代码，调用其中的 `travel` 并给出逐项反馈 |
| `fixtures/travel-public.json` | 供手算、对照和复查的五组公开输入 |
| `test_check_travel.py` 与 `test_lab.py` | 验证检查工具和教师示例的回归测试。可运行 `py -3 -B -m unittest -v` |

先看报告最上面的 `source`。报告的 `checks` 每行给出输入、预期米数、实际返回或状态。遇到 `printed_only` 先补返回语句，遇到 `wrong_value` 先手算对应行，然后检查符号、时长和舍入。详见[入门讲义](guide/rookie-python-travel.md)或[进阶讲义](guide/python-function.md)。
