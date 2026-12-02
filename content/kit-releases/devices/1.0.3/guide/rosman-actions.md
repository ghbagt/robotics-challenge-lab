# ROSMan 关键帧与动作预览

动作组按时间连续执行多帧姿态。先核对起始帧、动作经过和结束帧，再决定是否进入经批准的工位试验。

| 数据 | 例子 | 判断 |
| --- | --- | --- |
| 桌面角度 `frames` | `{"hip": 7, "knee": 22}` | 每个关节独立核对样例区间。 |
| 桌面角度 `limits` | `"knee": [0,20]` | 端点包含在内，缺少限值的关节会出现在 `unsafe`。 |
| 动作组行 | `[2,400,510,500]` | 首列为行编号，第二列是时长（毫秒），随后按舵机号记录刻度。 |
| 台账限值 | `"1": [490,520]` | 每个舵机的可用刻度须由现场负责人确认。 |

```text
教学 JSON 角度 → 帧与关节限值 → 记录越界角度
现场 D6A 副本 → 时长与舵机刻度 → 记录越界舵机和摘要 → 人工核对
```

`lab.py` 的 `poses` 先检查输入结构和区间，再逐帧遍历关节。每项输出包含从 1 开始的帧号和关节名。`action_preview.py` 按厂商源码中的列顺序读取 SQLite `ActionGroup`。它检查字段类型、时长、舵机协议刻度、各号舵机的工位限值。时间按毫秒累加。D6A 刻度与桌面角度分别来自不同输入。要理解角度与刻度的关系，先在同一设备的标定资料中查看舵机型号、零位、方向与单位。

## 做一遍基线，再做两组变体

1. 运行 `py -3 -B lab.py rosman-actions`，在样例中找到第 2 帧的 `knee`。复制 `fixtures/rosman-actions.json` 为 `attempt.json`，将其中 `22` 改为 `20`，再运行 `py -3 -B lab.py rosman-actions --input attempt.json`。预期 `ready: true`。
2. 单独删除 `attempt.json` 的某个限值，检查缺失的关节在何处出现。找到无法通过前置检查的原因后恢复样例。
3. 复制动作行样例并将第 2 行时长改为 `19`。把副本传给 `action_preview.py --fixture`，预期 `issues` 包含 `invalid_duration_ms`，程序退出码为 2。把时长恢复后将第 2 个舵机值改成 `511`，应报告 `servo_limits_exceeded`。
4. 在网站情境验收解释预览越界、动作组与当前主控不匹配、停止失败时的处理顺序。保留输入对照、运行结果和解释。

台架验收记录见真机包。桌面结果用于定位和复现问题，现场发布仍由教师按实测标准审核。

资料库可搜索「6.1动作组调用」和「3.1动作编辑教学」。已核对的 ROSMan 厂商 PDF 条目编号分别为 `3fdaac8f6e921a3c9a7a0527` 和 `2c9065547da07a6553b0ac32`。 [厂商 ROSMan 基础控制](https://wiki.hiwonder.com/projects/ROSMan/en/latest/docs/3.ROS_Robot_Motion_Basic_Control_Course.html)
