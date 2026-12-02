# 竞赛任务分解、赛道计时与可复测记录

用可重复的场地样例练习睿抗场景、点球、绕桩、赛跑与具身任务。离线脚本和现场作者工具各有独立入口，样例机器参数只用于教学。

## 运行环境

- Python 3.12，核心演示仅用标准库。
- 在解包后的目录运行。Windows 使用 `py -3 -B lab.py <关卡ID>`，Linux 使用 `python3 -B lab.py <关卡ID>`。
- 更换输入 `py -3 -B lab.py <关卡ID> --input fixtures/<关卡ID>.json`。
- 核对所有示例和边界 `py -3 -B -m unittest -v`。

## 文件结构

- `lab.py` 为所有入口，内部按关卡执行独立演示函数。
- `fixtures/` 为每关样例输入及一份预期结果集合。
- `guide/` 为任务、输入输出、参数、步骤、预期、排查和交付要求。
- `test_lab.py` 汇总验证样例，并对关键边界做独立断言。

现场包提供 `hardware/capture.py`，收集实机登记记录的摘要与必填项。机器人动作由现场负责人按对应厂商手册执行。

## 现场复测范围

- 睿抗场景使用 ROSMan。
- 点球使用 TonyPi Pro。
- 绕桩使用 Mini Pi+。
- 赛跑按 Mini Pi+ 或 ROSMan 分开记录。
- 具身任务按 SpiderPi 或 ROSpider 分开记录。

1.0.1 保留离线实验，更新了现场候选范围和机型讲义。用实际设备、固件、环境、场地和通过判据为本版 SHA-256 建立新复测记录。

## 关卡入口

- [睿抗任务分段与超时退出](guide/raicom-scene.md) · `py -3 -B lab.py raicom-scene`
- [点球横向误差与对正](guide/penalty-prepare.md) · `py -3 -B lab.py penalty-prepare`
- [绕桩触发与净空比较](guide/slalom-prepare.md) · `py -3 -B lab.py slalom-prepare`
- [比赛录像的起止计时](guide/sprint-prepare.md) · `py -3 -B lab.py sprint-prepare`
- [具身任务状态与故障优先级](guide/embodied-task.md) · `py -3 -B lab.py embodied-task`
- [睿抗场景录像事件核对](guide/raicom-video.md) · `py -3 -B lab.py raicom-video`
- [点球录像与接近结果](guide/penalty-video.md) · `py -3 -B lab.py penalty-video`
- [绕桩全链路录像核对](guide/slalom-video.md) · `py -3 -B lab.py slalom-video`
- [赛跑完整录像与计分时间](guide/sprint-video.md) · `py -3 -B lab.py sprint-video`
- [具身交付录像和故障处置](guide/embodied-video.md) · `py -3 -B lab.py embodied-video`
- [模拟赛的基线与单变化轮](guide/rookie-scrimmage.md) · `py -3 -B lab.py rookie-scrimmage`
