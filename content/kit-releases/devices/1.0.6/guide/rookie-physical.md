# 先看证据，再说明机器人是否停稳

## 任务目标

练习从同一标尺读取位置，并用三个不同节点说明发生了什么。停车请求说明操作员何时发出指令。控制回执在当前机型可观察时可记录，控制端没有回执时填空。外部画面停稳需要能连续看到同一个基准点。后两项可以出现在不同时间。

![停止请求、控制回执与外部独立观察](../figures/stop-evidence.png)

## 本机复算

在解包目录运行：

```powershell
py -3 -B lab.py rookie-physical
py -3 -B stop_evidence.py --input fixtures/occluded.json
py -3 -B stop_evidence.py --history fixtures/historical-stop.json
```

给定两组人工设计的课堂标注，移动请求之前用最后一帧可见数据作为位置基准。停止请求之后，从结束画面向前查找连续清楚、帧间隔在限值内、位置范围在观测分辨率内的最后一段；该窗口还需满足指定时长并接近最后记录。样例 A 里请求是 400 ms、控制回执是 450 ms、停稳区间从 600 ms 开始，经过 200 ms 观察后才能记录确认。因此 800 ms 是画面停稳确认时刻。两次位移 11.0 cm 和 11.5 cm，差 0.5 cm。课堂时间与位移用于讲解测量口径。

对照 B 在接近结束时有遮挡，回执仍是 450 ms，但没有足够连续画面。程序给第二轮 `final_rest_unconfirmed`，并把两轮差值置空。复制一份课堂输入文件，只改第二轮设备编号或标尺条件，得到 `conditions_differ`；恢复后再试帧号重复、帧时倒序和基线被遮挡。

`fixtures/historical-stop.json` 的三条事件来自实验中心既有 2026-05-31 绕桩教学投影，完整投影摘要随文件记录。真实记录报告了 `final_stand_done`，相对时刻为 32863.747 ms。该片段没有可同步的外部位置画面，也没提供本次练习的控制回执或停止请求标注，因此 `rest_confirmed_ms` 为空。可将日志中的结果陈述为「程序报告站立动作结束」，完整现场证据另行准备。

## 输入、源码与排查

每轮用无歧义的机型、设备、控制器/系统版本、工位、机位与量尺条件。时间取自原片，以毫秒标注。连续帧使用严格递增的帧号和时间，遮挡用 `null`。在 `stop_evidence.py` 中，`run_summary` 单独整理请求、回执、观察时刻及位移，`compare` 比较两轮可复核结果并检查现场条件。

上机时的测量分辨率、最小可辨变化、观察时长和帧间隔，由现场老师结合该机型、动作、相机与规程确定。位移可使用厘米；在固定机位记录转角时用度，并沿同一轴、同一参考方向记录连续角度。画面不清楚、读值在测量分辨率以下或时钟没有对齐时，保留原始记录，复查机位、参考标记与时间序列。到场前先准备记录表，真机通关用平台当前视频量表。

## 资料来源

- [幻尔 ROSMan 初次启动及检查手册](https://wiki.hiwonder.com/projects/ROSMan/en/latest/docs/1.ROS_Robot_Introductory_Course.html)
- [高擎动力 Mini Pi plus 产品使用手册](https://www.hightorque.cn/chapter/mini-pi%E4%BA%A7%E5%93%81%E4%BD%BF%E7%94%A8%E6%89%8B%E5%86%8C)
- [ROS Twist 消息源文件](https://github.com/ros2/common_interfaces/blob/humble/geometry_msgs/msg/Twist.msg)
