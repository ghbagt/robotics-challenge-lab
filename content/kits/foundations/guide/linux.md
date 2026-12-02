# 当前目录、相对路径与读文件

先定位工作目录，再定位样例文件。程序同时给出绝对路径和只读命令。

## 输入与输出

- 输入 cwd
- 输入 file
- 输出 directory
- 输出 absolute_file
- 输出 inspect

## 关键参数与实现代码

- `cwd` 执行命令的当前目录。
- `file` 相对 cwd 的路径。

阅读 [lab.py](../lab.py) 中的 `inspect_commands`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- PurePosixPath 按 Linux 路径规则组合目录和相对路径。
- 例程拒绝绝对文件名和 ..，避免把练习定位到其它目录。
- demo/notes/run.txt 可以直接给 pwd 和 cat 练习使用。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 把文件改成该工作区另一个相对位置，先预测绝对路径，然后在自己的练习目录用 pwd 和 cat 核对。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py linux
py -3 -B -m unittest -v
```

预期结果：`{"directory":"/course/exercise","absolute_file":"/course/exercise/notes/run.txt","inspect":["pwd","cat notes/run.txt"]}`。

## 排查

- 每次执行 cat 前核对 pwd。Linux 目录名前导斜杠表示根目录。
- 相对路径错误时先定位所在目录。
