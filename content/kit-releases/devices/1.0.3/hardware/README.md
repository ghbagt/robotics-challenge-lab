# ROSMan 真机工位手册

`devices/1.0.3` 适用于本地课程资料所对应的 ROSMan 树莓派 5 与 ROS 1 厂商容器分支。厂商赛事产品资料也列有 Jetson Orin 主控。对这种设备单独核对镜像、示例路径、固件与工位判据，再建立对应复测记录。 [厂商赛事机型说明](https://www.hiwonder.com.cn/event-products.html)

## 工位准备与两个终端

1. 在预约工位核对铭牌、资产号、主控、控制板固件、供电与实际工位。指导人员确认设备姿态、活动区、线束固定和可触及的停止入口。上电按本机手册执行。进入动作列表前等待设备启动完成。
2. 在后台下载此关卡的真机 ZIP，保留同一个原 ZIP，使用 Windows `Get-FileHash -Algorithm SHA256 .\rosman-actions-1.0.3-hardware.zip` 或 Linux `sha256sum rosman-actions-1.0.3-hardware.zip` 核对后台摘要。将解包后的课程目录传到获准的共享目录。
3. 在分配的远程桌面上，根据原厂《开发环境搭建》区分主机的 LXTerminal 和厂商工作区的 Terminator。两端各进入能看到课程 `preflight.py` 的解包目录。分别执行：

```bash
# A　树莓派 5 主机
python3 -B preflight.py --scope host > rosman-host.json

# B　厂商 ROS 1 容器内
python3 -B preflight.py --scope ros-container > rosman-ros.json
```

4. 两份日志的 `source` 应为 `device_observation`。主机记录 Linux、发行版和设备树板名。容器记录实际 `ROS_VERSION`、`ROS_DISTRO`、教程脚本 SHA‑256 与可找的动作组目录。厂商教程中的 `ROSMan_controller` 和本地源码中的 `rosman_controller` 大小写存在差异，按工位文件和批准控制软件确认实际目录。目录缺失或两种大小写同时存在时交由设备负责人核对。厂商容器内的默认工作区为 `~/ros_ws`，其他批准位置可通过 `--workspace <实际目录>` 指定。

本地资料《6.1 动作组调用》第 1 页与配套 `rosman_tutorial` 代码均给出 `~/ros_ws/src/rosman_tutorial/scripts/gait_control/run_action_demo.py`。原厂示例执行头部动作和左右脚踢球，课程只把它用于确认此分支的代码位置和摘要。低幅短动作的实际选择由下节现场流程确定。 [厂商动作组调用章节](https://wiki.hiwonder.com/projects/ROSMan/en/latest/docs/3.ROS_Robot_Motion_Basic_Control_Course.html#3-6-action-group-calling)

## 选择和检查真实动作组

1. 指导人员先在 ROSMan 上位机确认动作数据列表、单次运行、停止及复位入口。把工位已审批的 `.d6a` 导出副本放在课程目录中。现场核对该副本和软件将读取的那份文件一致。`stand.d6a` 在厂商动作编辑章节用作站立图例，其适用性仍按当前初姿和设备台账检查。
2. 将 `hardware/servo-limits.example.json` 复制到工程目录，文件名设为 `servo-limits.json`。按本台设备已审批的舵机编号和刻度边界填写所有列。在已解包的工程目录运行：

```bash
python3 -B action_preview.py --action reviewed-action.d6a --limits servo-limits.json > rosman-action-review.json
```

3. 逐项核对动作文件 SHA‑256、总时长、帧数、舵机数和各帧问题。出现 `missing_limits_for_servos` 或 `issues` 时先查文件来源、列顺序、单位和台账。发现同名 `-wal` 或 `-journal` 时，关闭编辑器后重新导出副本。用上位机预览该文件的起始、过渡和结束姿态。
4. 指导人员确认活动空间、前置姿态和本次停止判据，选择单次播放并保持手能够触及已确认的停止入口。学生记录初始、至少一个中间姿态、结束姿态、用时和实际停止情况。动作抖动、堵转、姿态失稳或终止指令失效时按现场停机流程处理。
5. 在批准的停止入口完成停机，目视和视频确认动作已结束。复位采用该工位批准的初姿方案。厂商说明中的全舵机回中位置操作会改变机体姿态，须由指导人员检查可用空间和支撑后决定。按工位规程下电和登记。

## 证据和通过条件

- 试验前填写主机、容器、固件、工位、动作文件摘要、日期、记录人、运行时间容差和允许的起止姿态。
- 连续视频应能看到工位编号、进入就绪、开始播放、中间动作、结束及停机复位。复制 `hardware/observations.csv`，写下时间和对应检查点。
- 现场确认每个关键姿态、运行时长和已批准的停止判据。保存 `rosman-host.json`、`rosman-ros.json`、`rosman-action-review.json`、观测表和原视频。异常与中止也保留原件及原因。
- 在实验室「实机验证与放行」选择同一 `1.0.3` ZIP 摘要与资产编号，上传原始材料。动作文件保存在获准的设备资料目录，记录其 SHA‑256 供复核时逐项对照。

本地资料库的《1.2 系统目录简要说明》编号为 `7f8435d326f213f0a31ab1f5`，《3.1 动作编辑教学》编号为 `2c9065547da07a6553b0ac32`，《6.1 动作组调用》编号为 `3fdaac8f6e921a3c9a7a0527`。 [厂商 ROSMan 基础控制](https://wiki.hiwonder.com/projects/ROSMan/en/latest/docs/3.ROS_Robot_Motion_Basic_Control_Course.html)
