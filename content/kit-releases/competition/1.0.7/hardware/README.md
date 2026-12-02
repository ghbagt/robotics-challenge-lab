# 模拟赛 · 监督工位验收手册

适用范围为课程列出的 ROSMan、TonyPi Pro、SpiderPi、ROSpider 和 Mini Pi+ 实验室工位。场地规程、控制程序与可执行动作由教师在每次复测前审批。随包的格点模拟在电脑上运行，真机环节使用工位已经批准的原生控制系统。当前包的实机验证状态由教师依据工位与原始记录登记。

## 一、核对当前设备和版本

预约通过并完成安全课后，在用前检查页录入资产编号。助教核对外壳标签、主控、电池和执行器，展示停止方法和场地警戒线。记录固件、操作系统、ROS 与控制程序实际版本，另存工位记录。若本机经确认没有 ROS，在记录中写明原因及实际控制系统。

| 工位 | 如何识别与做只读预检 | 上机前须确认 |
| --- | --- | --- |
| ROSMan | 对照资产档案与当前 ROS 环境。由指导人员读取当前动作组、视觉节点和相机状态。 | 若沿用睿抗历史程序，核实本机相机、MCU 与动作组版本，并确认仅运行批准的本机动作。 |
| TonyPi Pro | 对照机身标签及 [TonyPi Pro 准备说明](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/1_getting_ready.html)，核对当前主控与 [上位机动作组界面](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/4_pc_software_action_control_courses.html) 显示的版本。 | 助教确认既有动作组、当前姿态、电池与停止权限。 |
| SpiderPi | 对照 [SpiderPi 准备说明](https://wiki.hiwonder.com/projects/SpiderPi/en/latest/docs/1.getting_ready.html)，检查足端与接地。通过 [上位机课程](https://wiki.hiwonder.com/projects/SpiderPi/en/latest/docs/8.upper_computer.html) 对照当前编辑器与动作组。 | 核实核准步态、有效活动区域和脚端落点。 |
| ROSpider | 通过机身及资产记录确认主控是 [树莓派版](https://wiki.hiwonder.com/projects/ROSpider/en/raspberry-pi-version/docs/2_Motion_Control_Course.html) 或 [Jetson Orin Nano 版](https://wiki.hiwonder.com/projects/ROSpider/en/jetson-orin-nano-version/docs/1_ROSpider_User_Manual.html)，对照对应版本手册和当前步态控制器。 | 指导人员确认该主控和批准的运动界面；两种镜像和操作界面分别核对。 |
| Mini Pi+ | 按 [高擎动力产品使用说明](https://www.hightorque.cn/chapter/mini-pi%E4%BA%A7%E5%93%81%E4%BD%BF%E7%94%A8%E6%89%8B%E5%86%8C) 确认机型、序列卡片、镜像、固件及控制器。静止读取当前状态和信号。 | 指导人员核定起立和支撑条件、停止权限、地面的平整度与保护距离。 |

## 二、记录四轮、停机与恢复

1. 用前检查并定位签到。拍摄场地、规则版本、起终点、计分点和安全隔离。教师签定判据和允许动作，开启连续录像。
2. 以准许的路线和原生控制界面进行试走。可先以静止观测确认路线标志，再由指导人员执行批准的低风险动作。观察者在范围外记录判据触发与动作停止。
3. 固定控制版本与条件进行三轮。每轮独立从已批准起始状态开始，保留实际分数、用时、异常和恢复。按同一时基把录像偏移填入 `trace.template.csv` 的工作副本。
4. 在指导人员允许的范围内只改一个安全场地条件，记录具体变化与观察，例如改一处标记的位置并保持通道畅通。若计划动作遇到实际危险，立即由指导人员停机、记录未完成，改用静止比对或另约复测。
5. 对着镜头核对停止效果、异常、用后检查、是否需报修和退出。指导人员按本机规程复位，学生完成内存卡归还和签退。

## 三、准备教师可审查的记录

复制 `station.example.json`，填字段和实际结果。日期要含时分秒与时区，例如北京时间尾部写 `+08:00`。保留教师需要的连续原片、实际事件表和工位记录，使用确切的原实机 ZIP。以下演示完成登记命令，文件名换成实际值。

```powershell
py -3 -B hardware/capture.py station.json "../原始实机包.zip" run-video.mp4 events.csv --output retest.json
```

脚本核对课程、版本、实机模式、型号、配套源码及证据文件摘要，并写出待审核描述。标记为 `passed` 的提交至少需要一个实际录像原件。教师复看原片、动作、型号、资产编号、环境、日期、判据、版本和值班记录，再按后台流程填写现场结论。已停止或失败的运行可登记为 `aborted` 或 `failed`。
