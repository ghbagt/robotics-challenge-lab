# Python 基础 · 把一段动作写成数据和程序

本关用 Python 记录和计算运动量，在普通电脑上即可运行。已连接课程 Linux 时可用 Bash 的 `python3`，在 Windows PowerShell 通常用 `py -3`。从包含 `README.md` 的课程根目录开始。

## 第 1 步 · 分清 Shell 和 Python

在 Bash 中输入以下两条命令。第一条查版本，第二条打开解释器。进入 `>>>` 提示符后，单独输入下一个框的 Python 代码。命令和提示符各有位置。

```bash
python3 --version
python3
```

```python
print("Mini Pi")
print(2 + 3)
```

依次显示 `Mini Pi` 和 `5`。解释器可以边输边看。写进 `.py` 文件后，在 Shell 里用解释器加文件名可重复运行。若在 `>>>` 里输入了 `cd` 并报语法错误，输入 `exit()` 返回 Shell。

## 第 2 步 · 认识变量、单位和比较

沿机体 x 轴前进为正，绕 +z 逆时针偏航为正。 `vx` 用 m/s，`wz` 用 rad/s，`seconds` 用秒。每段假设速度恒定。纵向增量为 `vx × seconds`，偏航增量为 `wz × seconds`。只用这些量可做课内估算。

```python
label = "left"
vx = 0.0
wz = 0.15
seconds = 0.8
print(type(label), type(seconds))
print(round(vx * seconds, 3), round(wz * seconds, 3))
print(wz > 0, seconds == 1.0)
```

字符串是 `str`，秒数示例为 `float`，比较表达式返回 `bool`。单个 `=` 给变量赋值，`==` 检查值是否相等。结果有 `0.0 0.12` 与 `True False`。把 `wz` 改成 `-0.15`，再运行后两行应得到负角度和新的布尔值。

**检查点**　估算 `-0.2 rad/s × 0.5 s` 的符号、大小和单位。计算过程保留原始精度，在显示时再格式化小数位。

## 第 3 步 · 用元组、字典和列表描述动作

元组 `(vx, wz)` 可把两个分量放在一起。字典用名字查值，列表记录顺序，下标从 0 开始。`len` 返回元素个数，两个变量可对元组解包。

```python
speeds = {"forward": (0.05, 0.0), "left": (0.0, 0.15), "stop": (0.0, 0.0)}
plan = ["forward", "left", "stop"]
print(plan[0], len(plan))
selected = plan[1]
vx, wz = speeds[selected]
print(selected, vx, wz)
```

第一行输出 `forward 3`，第二行输出 `left 0.0 0.15`。把 `plan[1]` 改成 `plan[2]`，应取到停车向量。使用不存在的键时，`KeyError` 会指出它。本站动作表练习还展示另一种组织方式，每段直接用一个带速度、时长的字典。

## 第 4 步 · 用函数、分支和循环写文件

在终端输入 `exit()` 离开解释器。如在课堂 Linux，可用 `mktemp -d` 在自己的课程目录建独立子目录，再用文本编辑器建立 `my_preview.py`。有 nano 时用 `nano -I my_preview.py`，Ctrl+O、Enter 保存，Ctrl+X 退出。若使用 `cat > my_preview.py` 写入，在最后一个空行用 Ctrl+D 结束。

```python
def describe_turn(rate):
    if rate > 0:
        return "left"
    if rate < 0:
        return "right"
    return "straight"

for rate in [0.15, -0.15, 0.0]:
    print(rate, describe_turn(rate))
```

在 Shell 运行 `python3 my_preview.py`。函数用 `return` 把值交回调用处，循环按列表顺序逐个传入。同一层用四格缩进，小于零的输入会走右转分支。把 `-0.2` 添加到列表末尾，重跑应多出一行 `-0.2 right`。

## 第 5 步 · 用命令行参数改变一次运行

回到课程根目录。在 Linux 上如果按上一关准备了原仓库，可用 `cd -- "$LAB/minipi-guide"`；使用本站下载课包时进入解压后含 `examples` 的目录。默认每段 0.8 秒。 `--turn` 选择左转或右转，`--seconds` 指定三个动作各自持续多久。

```bash
python3 examples/basics/motion_values.py --help
python3 examples/basics/motion_values.py
python3 examples/basics/motion_values.py --turn right --seconds 1.0
```

| 输入 | 直行前向量 | 转向偏航量 | 停车 |
| --- | --- | --- | --- |
| 默认 | `0.040 m` | `+0.120 rad` | 两个量为零 |
| 右转，每段 1.0 s | `0.050 m` | `-0.150 rad` | 两个量为零 |

程序中 `yaw` 指该段偏航变化角。出现找不到文件时先核对 `pwd`，出现 `invalid choice` 时核对选项拼写。

## 第 6 步 · 从示例到自己的动作汇总函数

打开源码页的 `examples/basics/motion_values.py`。可从三个地方读起。

| 代码位置 | 观察什么 |
| --- | --- |
| 模块说明与常量 | 文档字符串给 `--help` 提供说明。速度字典以动作名为键，保存一对速度。 |
| `nominal_change` 与 `preview_rows` | 前者解包速度并返回两个乘积。后者按前进、指定转向、停车的顺序调用它。 |
| `main` 和入口判断 | `argparse` 限定方向、解析秒数，`math.isfinite` 拒绝无穷大和 NaN。示例脚本拒绝非正时长。f 字符串控制显示为三位小数。直接运行脚本才进入主函数。 |

```bash
python3 examples/basics/motion_values.py --turn left --seconds 0.5
python3 examples/basics/motion_values.py --seconds 0
```

第一条出现 `travel=0.025 m` 与 `yaw=0.075 rad`，第二条走参数错误分支。提交题的函数接收已整理好的输入，允许某段时长为零。

对完整计划，净位移会因前进和后退相互抵消。总路程逐段取绝对值后相加。计划是否以停车结束，看最后一组速度的两项是否全零。空列表没有末段。试在网页加载「前进后退」，观察两种汇总量；再添加一行停车数据，看最后状态怎样改变。

本机运行公开输入检查起步文件。先补齐 `summarize_plan(steps)`，然后执行下列命令。PowerShell 可用 `py -3`。

```bash
python3 scripts/check_plan.py starter/summarize_plan.py
```

## 参考资料

- [Mini Pi+ 第 02 章 Python](https://github.com/ghbagt/minipi-guide/blob/main/docs/02-python.md) · [原版 motion_values.py](https://github.com/ghbagt/minipi-guide/blob/main/examples/basics/motion_values.py)
- [Python 数值与列表](https://docs.python.org/3/tutorial/introduction.html) · [控制流与函数](https://docs.python.org/3/tutorial/controlflow.html) · [argparse](https://docs.python.org/3/library/argparse.html)
- [继续学习 ROS 1](https://github.com/ghbagt/minipi-guide/blob/main/docs/03-ros1.md)
