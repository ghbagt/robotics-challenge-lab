# 位移函数的零值与方向

你会写出一个上层程序能够调用的函数。输入 `speed` 是带符号的速度（m/s），`duration` 是非负的持续时间（s），输出是带符号的位移（m）。m/s × s 的秒可约去，剩下 m。

![同一份函数文件从本机自测到站内验收](../figures/travel-check.png)

## 先读懂一次调用

在工程根目录运行 `py -3 -B lab.py rookie-python-travel`。三段示例的预期结果为：

```json
{"segments_m":[0.02,-0.01,0],"net_m":0.01,"total_path_m":0.03}
```

打开 [lab.py](../lab.py)，先读 `travel` 再读 `compare_travel`。每段数值由同一个函数计算，调用程序拿到的是 `return` 交回的数值。净位移是带符号的和，总路程要先逐段取绝对值。这个教材示例包含输入有效性检查。网站任务的给定输入为有限速度和非负时长。

## 先让起步文件报错，再修到通过

1. 打开 [exercises/travel.py](../exercises/travel.py)。先保留原样运行自测，检查报告 `source` 对应的文件是 `travel.py`，结果是 `unfinished`，通过 0/5。
2. 编辑自己的函数体，保留 `def travel(speed, duration):`，把计算结果通过 `return` 返回。第一行函数体缩进四个空格。保存后再运行下面的命令。

```powershell
py -3 -B check_travel.py exercises/travel.py
```

| 公开用例 | 速度（m/s） | 时长（s） | 手算位移（m） |
| --- | ---: | ---: | ---: |
| forward | 0.18 | 0.75 | 0.135 |
| reverse | −0.12 | 1.25 | −0.15 |
| zero-speed | 0 | 2.4 | 0 |
| zero-time | −0.4 | 0 | 0 |
| small-fraction | 0.0123 | 0.4567 | 0.00561741 |

3. 暂时把本来交回的数字改成打印，保存后对照 `printed_only`。看见终端有字符，只说明调用过程曾尝试显示一个值。再恢复返回数字，确认 `passed_count` 为 5。通过后继续上传同一份自测文件。
4. 打开网站「提交与验收」，上传刚测试的 `exercises/travel.py`，确认编辑框显示 `def travel` 和你写的内容，再点提交。按网站用例反馈修改并补交。

## 错误定位

- `load_error` 是文件导入不了。先检查括号、冒号、缩进。报告有行号时先看该行及上一行。
- `missing_function` 检查函数名是否保存为小写 `travel`。调用时若出现 `TypeError`，再看参数个数。
- `not_a_number` 检查有没有返回带引号的数字、带单位的文本或者 `True`、`False`。单位只写在说明中。
- `wrong_value` 检查方向、小数和两个输入。保留原值给调用程序。显示格式由结果展示层处理。

只对自己保存并核对过的课程文件运行自测。公开用例帮助定位错误，正式结果在站内记录。这里算的是恒速模型，用于机器人运行前的估计。真实位移需要观察加减速、地面和滑动。

[Python 3.12 官方教程 · 函数定义](https://docs.python.org/3.12/tutorial/controlflow.html#defining-functions) · [Python 3.12 浮点数教程](https://docs.python.org/3.12/tutorial/floatingpoint.html)
