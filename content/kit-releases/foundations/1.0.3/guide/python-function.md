# 抽取可测试的位移函数

你有两段速度和时长。想知道终点相对起点的位置，也想知道累计走了多远。先用一个有明确输入输出的函数计算每段，然后分别汇总净位移与总路程。

![用公开边界数据核对同一份源文件](../figures/travel-check.png)

## 读教师代码

在工程根目录运行：

```powershell
py -3 -B lab.py python-function
```

`fixtures/python-function.json` 提供有序的 `segments`。预期输出为 `{"segments_m":[0.06,-0.02],"net_m":0.04,"total_path_m":0.08}`。

- [lab.py](../lab.py) 的 `travel` 负责一段位移。输入是 `speed`（m/s）和 `duration`（s）。声明支持有限速度和非负时长。
- `compare_travel` 循环调用 `travel`，保留每段的符号。`net_m` 用代数和，`total_path_m` 对每段取绝对值后相加。
- `run` 按关卡选择函数，命令行入口读取 JSON、打印结果。位移函数本身可独立调用。

复制教师输入并新增一段 −0.10 m/s、0.4 s。先预测两项输出，再运行 `py -3 -B lab.py python-function --input your_segments.json`。这时净位移为 0 m，总路程为 0.12 m。程序显示的 `-0.0` 来自接近零的浮点差经舍入，表示本例净位移为零。记录回到起点为什么仍有路程。

## 用独立测试调用自己的函数

网站接收你完成的 `travel(speed, duration)`。编辑 [exercises/travel.py](../exercises/travel.py) 后运行：

```powershell
py -3 -B check_travel.py exercises/travel.py
```

自测程序从 `fixtures/travel-public.json` 读取公开参数，把它们逐组交给你保存的函数。比较数字时使用 1e-8 的绝对差范围，以容纳正常的浮点表示误差。公开小数样例应接近 0.00561741 m。若在函数里先四舍五入到 6 位小数，最后这项会报 `wrong_value`。保留结果给调用程序，由展示层决定保留几位。

尝试两个典型错误，再复原自己的实现：

- 函数总返回 0，只能通过零速度和零时长。说明哪组用例辨别了真实计算和固定结果。
- 用绝对值包住每段。反向测试将报告返回值错误，其他四组可以通过。解释何时应该取绝对值。

错误对照与提交步骤见[入门讲义](rookie-python-travel.md)。实验完成后，上传实际通过公开自测的同一份 `.py` 文件。网站执行独立验收，并保存每次结果。

[Python 3.12 官方教程 · 函数定义](https://docs.python.org/3.12/tutorial/controlflow.html#defining-functions) · [Python 3.12 浮点数教程](https://docs.python.org/3.12/tutorial/floatingpoint.html)
