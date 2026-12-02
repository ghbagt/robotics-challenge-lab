# 绕桩准备 · 距离滤波和转向确认

完成这一关后，你能用实际归档说明转向为何等待新样本，以及相机估算距离为什么需要现场净空证据。

## 1. 核对输入

打开 [距离 CSV](../fixtures/archive/distances.csv) 和 [事件 JSONL](../fixtures/archive/events.jsonl)。CSV 一行是一帧的测距摘要。JSONL 一行是一个事件，方便在时序中寻找转向前后的证据。

| 字段 | 含义 | 单位 |
| --- | --- | --- |
| `time_ms` | 从开局开环段开始的相对时刻 | ms |
| `vision_seq` | 视觉帧编号 | 整数 |
| `raw_distance_cm` | 记录器在此次滤波前使用的相机前向距离 | cm |
| `filtered_distance_cm` | 记录器在本帧给出的滤波距离 | cm |
| `filter_accepted` | 记录器是否接受该帧参与估计更新 | true / false |
| `threshold_cm`, `margin_cm` | 确认窗目标阈值及容差 | cm |
| `samples_cm` | 窗口内按日志顺序保存的接受样本 | cm |

实地复测时，机器人外轮廓到桩的最小净空通过标定和同步录像另行测量。本练习会把 `body_clearance_cm` 保留为 `null`。

## 2. 运行与解释

Windows 使用 `py -3`，macOS 或 Linux 使用 `python3`。先切到包含 `lab.py` 的解包目录。

```powershell
py -3 -B lab.py slalom-prepare
```

总计读取 **48** 条测距记录。红桩 **16** 帧中接受 **14** 帧，蓝桩 **32** 帧中接受 **27** 帧。跳增与低质量增大分别拒绝 **3** 和 **4** 帧。红桩距减小至 **91.683 cm**，蓝桩距减小至 **102.419 cm**，这里取的是 CSV 中滤波距离最小值。确认窗会额外采样，所以蓝桩确认窗的最大样本 **82.77 cm** 与该 CSV 最小滤波距离可以同时成立。

```text
前向距离估计 → 检查样本质量 → 进入确认窗 → 取接受样本最大距离
                                               ↓
样本数达到要求，且最大距离 ≤ 阈值 + 容差 → 通过本次转向确认
```

在历史脚本的 `_confirm_turn_threshold` 中，进入确认窗后会读新的视觉帧，并只把受滤波器接受的测距加入样本。归档红桩的首次窗口上界为 **100 cm**。最大样本 **127.03 cm** 超界，下一次确认才通过。现在通过 [telemetry.py](../telemetry.py) 核对 `check_window` 的两条判据。课程使用日志当时记录的阈值。交付包中后续调试用的 YAML 参数属于另一个版本。

## 3. 只改一个参数

```powershell
py -3 -B lab.py slalom-prepare --what-if-margin-cm 35
```

检查 `confirmation_windows[0]`。保留相同的四个样本，把计算容差改成 35 cm 后，上界变为 130 cm，首次红桩窗口的 `confirmed` 变为 `true`，原始 `recorded_confirmed` 仍为 `false`。这项对照只回答阈值变化会怎样改变离线判定。

此外，显式指定 `--distances` 和 `--events` 可读取你复制到练习目录的材料。错误帧序、缺列或不合法的数值会产生明确的报错。

## 4. 留给队友的结果

- 保存原始和对照两个 JSON 输出，标出唯一改变量。
- 指出红桩首次窗口拒绝的依据和蓝桩数据来自哪个文件段。
- 在网站完成本关的验收。下一关使用同一来源核对动作时序和实际录像证据。
