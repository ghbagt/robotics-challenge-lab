# 点球录像验收 · 核对连续观察、触球与停车

用两段程序生成的时间轴练习检查视觉证据。`contact_mark` 和 `stop_mark` 是这次训练用的标注事件。现场会按对应原始录像核对。

## 1. 运行两次，比较唯一区别

```powershell
py -3 -B lab.py penalty-video
py -3 -B lab.py penalty-video --trace fixtures/dropout-trace.json
```

| 核对项 | 连贯时间轴 | 白线丢失时间轴 |
| --- | --- | --- |
| 球进入接近窗口 | 连续三帧 | 连续三帧 |
| 触球标注前白线横坐标窗口 | 138、142、145、143 | 143 |
| `record_review_ok` | `true` | `false` |
| 失败提示 | 空 | `goal_line_unstable_at_contact` |

两份记录只在 `time_ms=380` 的一帧不同。失败文件里，横条没有通过竖直几何筛选。窗口随即清空，所以最后一帧无法恢复为四帧连续稳定。[连贯时间轴](../fixtures/lineup-trace.json) · [白线丢失时间轴](../fixtures/dropout-trace.json)

## 2. 核对约束如何产生结果

1. `ball_ready` 需要球心和面积进入历史接近范围，练习使用三帧连续检测。
2. `audit_trace` 保留触球标注前四个不同且连续的有效白线帧。横坐标必须位于 `130～158`，极差不超过 8 px。标注时最近一帧需在教学有效期 `250 ms` 内。
3. 触球之后保留明确的停车标注，整段顺序才能完整。检查一个失败终局时，复制样例，分别试做只推迟触球和只删除停车，两次各留一个原因。 [复盘源码](../lab.py)

250 ms 是课堂实验参数。画面的左中右、触球、球门和计分仍需要在实际场地分别观察。

## 3. 本次现场资料

先取得对应设备的上机许可和适用版本。整段录像同时记录场地方向、找球与对正、触球前后画面、停车或中止、恢复状态。保留各项截帧时间与原始视角。实机提交时，在课页选择本人签退的预约，然后上传本次原始录像。教师可用随真机 ZIP 的 `hardware/README.md` 组织对这台设备和本版包的复核。

## 4. 从独立画面核对结果

触球前的白线稳定只回答当时是否对正。下面把原有预接触记录固定住，更换触球后的独立场景，检查两种证据如何变化。球门区向右，白色竖线标出课堂参考边界，绿色门区的上下边界可见。

![第九帧，球心已过参考线，但球体尾缘仍在线前](../figures/tail-on-line.png)
![第十帧，球体轮廓已在参考线右侧并位于门区](../figures/clear.png)
![仅替换为遮挡画面，无法确认球与参考线位置](../figures/occluded.png)
![球体虽在参考线后，但不在门区的上下边界内](../figures/outside.png)

```powershell
py -3 -B goal_review.py
py -3 -B goal_review.py --case fixtures/goal-partial.json
py -3 -B goal_review.py --case fixtures/goal-occluded.json
py -3 -B goal_review.py --case fixtures/goal-outside.json
```

四份报告的 `alignment_sequence_ok` 都是 `true`。只在清晰样例中，第 10 与第 11 帧分别在 600 与 635 ms 显示球轮廓在参考线后且落在门区内。第 9 帧的球心已经过线，但其靠近原位置的一侧仍接触参考线附近。方向是课堂正投影像素坐标；教师以原片和适用规则判断实机结果。

挑一条新变体。保留图样的其他数据，把第 11 帧改为无法看到门线，或者只把时间间隔增至 45 ms 以上。程序每条观测先判断视角、可见性、球尾缘及门区位置，再检查是否有两条连续支持。无连续证据时返回 `result_not_established`，不据此填写现场无效或进球。2 px 与 45 ms 都是课堂设定。

```powershell
py -3 -B build_goal_frames.py my-goal-frames
```

构图参数在每个 `fixtures/goal-*.json`，源码使用标准库逐像素生成 PNG。所有投影视图为原创合成图。真实相机存在畸变与透视，不应直接套用课堂像素阈值。机位由教师批准，先确认固定参照、门区两端和画面是否有遮挡。 [OpenCV 相机模型](https://docs.opencv.org/4.x/d9/d0c/group__calib3d.html)

## 5. 按原量表提交与复核

一段连续实训录像中先交代机型、球和场地方向，再逐项记录找球、对正、实际结果和终止。保留能看见球和目标的外部机位，停机、无球或中止写明原因。视角不够时说明哪个时刻和参照无法辨认，可在后续获准实训补拍。观察表填写原片名、帧时和具体依据。另外保存控制端观测，把它与外部结果各写一列。教师按现有量表查连续原录像及当期适用规则，遮挡时记录不确定状态。 [CRAIC 规则公告](https://www.caairobot.com/post/competition-rules-craic2026/)

