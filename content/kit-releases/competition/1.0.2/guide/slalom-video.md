# 绕桩验收 · 从控制日志到现场录像

用 2026-05-31 归档练习对齐状态事件和录像观察。相同的核对方法适用于你随后与助教保存的原始证据。

## 1. 复算历史时序

```powershell
py -3 -B lab.py slalom-video
py -3 -B -m unittest -v
```

Linux 或 macOS 可将 `py -3` 换为 `python3`。脚本在 [事件 JSONL](../fixtures/archive/events.jsonl) 中报出 18 个投影事件、红蓝绕行顺序、一次蓝桩丢失和再次找到、最终站立记录。`competition_start` 到 `competition_done` 相差 **28141.402 ms**，这个软件区间从开环段之后起算。现场计时应对准赛事要求的开始和结束基准。

| 归档片段 | 你应从日志找出的证据 | 现场录像观察 |
| --- | --- | --- |
| 开局 | `sprint_open_loop_first_start` / `done`，随后才进入 `competition_start` | 起点姿态、标线和初始桩位都在画面中 |
| 红桩 | 找到目标、首次确认被拒、再次确认、开始转向、绕行完成 | 首次确认后是否保持安全，实际绕行是否越界 |
| 蓝桩 | 找到、丢失、重获、通过确认、绕行完成 | 目标丢失时发生了什么，重新找到后从哪里恢复 |
| 终局 | `final_start`、最后站立原语完成、`final_done`、`competition_done` | 停止时机器人仍在画面内，能核对停车和设备状态 |

## 2. 制造一个可复现的失败

复制事件文件为 `events-missing-stand.jsonl`，只去掉 `final_stand_done` 对应的一行。保留原始文件和其他事件行。

```powershell
py -3 -B lab.py slalom-video --events events-missing-stand.jsonl
```

预期 `stand_recorded` 和 `controller_trace_complete` 均为 `false`。`issues` 会指出终局发现了 `final_done`，但当前仍缺 `final_stand_done`。切回原始文件复现 `controller_trace_complete=true`。课程页面的真实验收需要现场设备、软件版号和原始记录相互对应。

## 3. 实训交付

1. 在实训预约进入对应设备的上机流程。和助教先约定实际场地、当前判据、停止和复位入口。
2. 将一次完整运行的站位、标线、视觉事件、绕行及停止保留在原始录像内。保留同批原始日志与现场测量表。
3. 在本站的「提交与验收」选本人已签退的对应 Mini Pi+ 预约，并提交该次原始操作视频。后台会绑定设备、现场复测状态和对应包。
4. 如需将本套工程在新工位开放，由教师获取对应关卡的真机版 ZIP，并按随包工位手册登记本次原件、设备和包摘要。

本课程归档没有独立的裁判计时和接触测量，能够重放的是软件记录的序列。缺少录像、测量或设备身份时，先记录缺项，再补测。
