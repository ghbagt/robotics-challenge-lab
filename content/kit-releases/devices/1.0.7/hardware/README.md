# 六足机器人现场工位手册

适用于 `sixleg-walk` 关卡的 `devices/1.0.7` 真机候选 ZIP。用本手册登记现场观察和复测判据。只读预检完成后，由工位指导人员批准具体动作与停止流程。

## 选择工位对应的资料分支

| 实物和主控 | `--profile` | 核对点 |
| --- | --- | --- |
| SpiderPi 标准机型，树莓派 5 | `spiderpi-pi5` | 在对应镜像的远程桌面打开 SpiderPi 上位机，核对动作组和停止界面。 |
| ROSpider，树莓派 5 | `rospider-pi5` | 树莓派版用户手册、Ubuntu 22.04 基线、ROS 2 Humble 和厂商工作区。 |
| ROSpider，Jetson Nano | `rospider-jetson-nano` | Jetson Nano 版用户手册。按实机记录主控模块和系统版本。 |
| ROSpider，Jetson Orin | `rospider-jetson-orin` | Jetson Orin 版用户手册。现场核对具体是 Orin Nano 或 Orin NX。 |

资产铭牌确定是 SpiderPi 还是 ROSpider，两者都可能使用树莓派 5。固件、控制板版本、镜像号、厂商控制软件、实测工位、线束和电池状态以本次现场登记为准。手册分支与实际版本出现偏差时，由设备负责人核对后再安排动作。

## 开机前与只读预检

1. 指导人员核查供电、舵机、足端、线束和电池。根据当前资产的开机姿态清空台面和周边。上电前指出停止入口、人员站位和获准动作范围。
2. 从后台下载此版本的真机 ZIP，保留原始 ZIP。可用 `sha256sum sixleg-walk-1.0.7-hardware.zip` 或 Windows 的 `Get-FileHash -Algorithm SHA256 .\sixleg-walk-1.0.7-hardware.zip` 比对后台 SHA-256。
3. 用指导人员分配的远程桌面终端或本机屏幕进入机器人系统。在解包目录按本机主控执行下面**一行**。ROSpider 使用已按设备手册选好的 ROS 2 工作区终端。不要用个人电脑的结果替代工位预检。

```bash
python3 -B preflight.py --profile spiderpi-pi5 > preflight.json
python3 -B preflight.py --profile rospider-pi5 > preflight.json
python3 -B preflight.py --profile rospider-jetson-nano > preflight.json
python3 -B preflight.py --profile rospider-jetson-orin > preflight.json
```

4. 用文本编辑器打开 `preflight.json`。检查 `source: device_observation` 和 `prerequisites_detected: true`，逐项完成 `manual_review`。代码只读取本机信息、环境变量和本地文件名。预检通过后页面仍显示 `hardware_verification: pending`，需结合现场证据完成正式复核。

| 现象 | 检查 |
| --- | --- |
| `controller_board` 为 `check_required` | 核对系统终端和主控分支，确认设备树是否提供板卡型号。无记录时保留原始结果，由设备负责人审核。 |
| `ros_shell` 或 `ros2_cli` 未检出 | 从厂商镜像的批准终端重新检查 ROS 2 Humble 环境。不要猜测另一个型号的工作区路径。 |
| `example_launch` 为 0 或超过 1 | 检查当前 `example` 包覆盖顺序、安装目录和工作区版本。检查完成前保留静态读数。 |
| 上电后动作、热量或声音异常 | 由现场人员按已确认的停止流程处理，保存中止记录和报修情况。 |

## SpiderPi 上位机分支

1. 按厂商「PC Software & Programming」打开远程桌面中的 SpiderPi 上位机。先核对界面的动作数据列表、动作组选择、单次执行和停止入口。
2. 从该工位批准的控制文件中选择一组通过人工复核的步态。记录动作组实际文件名、版本、时长和是否支持三角步态。检查未选择循环播放。无可确认的动作组时先收集静态记录。
3. 指导人员在平坦清空的区域组织一次单步或短程试验。从侧前方录像，能同时看到脚落地、方向标尺、停车和撤离。观察到两组交替支撑时分别标注时间和腿号。
4. 通过上位机的停止入口停止动作，确认机身和所有足端静止。由指导人员按机型手册复位与下电。

## ROSpider ROS 2 分支

1. 在已核对的镜像中，先按对应厂商「Tripod Gait」章节确认 `example` 包和 `tripod_gait.launch.py`。指导人员阅读当前镜像中的示范源码，确认三角步态、运行时长、正常停止行为和异常停止路径。教材示例中的连续时长须能容纳在该工位清空的场地内。
2. 只有指导人员确认厂商自启动程序、现场控制通道和工位相容后，才按同分支手册在机器人终端使用获准的示范入口。观察三腿交替支撑出现的时刻、方向、位移，核对停止状态。课程预检不会调用示范程序。
3. 厂商章节使用 `Ctrl+C` 退出示范进程。现场须另外确认机器人已经实际停止。未达判据时由指导人员按工位认可的停止方式处理，保留日志和视频。安全状态确认后再复位下电。

## 记录真实足端及换相

沿主控与型号分支完成台架、足端、站位、只读预检和停止方式核对。由现场指导员安排批准的短程动作。复制 `hardware/support-observation.template.csv`，保留同次原片名、真实数字腿号、帧时、可见接触及遮挡。对照所在机型手册；例如 ROSpider 第 2.2 节分别描述 2、4、6 支撑与 1、3、5 支撑之间的六脚换相。对 SpiderPi 使用这台设备的实际标签与上位机资料。

只有可复查的地面标尺和已确认的质心信息都具备时，再把标注作几何解释。原片中仅看见机身中央、单侧脚或低头镜头时，写明还缺哪些数据。拍摄和测量不能妨碍现场停机。老师最终核对实际脚落地与动态结果。课堂样例几何和误差只是解释工具。


## 复测判据和回收

1. 从录像观察并记录准备、启动、两组互补支撑转移、停车和复位。两组各三条不同的腿，合计六条。可在两组过渡间短暂出现六脚着地。
2. 用卷尺或地面标线记录行走时长、位移、偏转及实际停止时间。填写指导人员在试验前批准的位移、运行范围和停止判据。出现越界、异常支撑、失稳或停止失效时填写 `failed`，不能继续动作时填写 `aborted` 并记录原因。
3. 归还工位、配件和电池，按现场规程签退并报告异常。保持原始日志、视频和录像时间对应。

## 原始材料、包摘要和提交

把 `hardware/station.example.json` 复制为 `station.json`。填写 `profile` 和工位实际记录，将 `recorded_at` 写成带时区的日期时间，例如 `2026-11-30T10:15:00+08:00`。复制 `hardware/observations.csv` 后填写本次观测，预检 JSON 和观察记录使用 UTF-8 保存。建议同时保留连续实训视频。

```bash
python3 -B hardware/capture.py station.json sixleg-walk-1.0.7-hardware.zip preflight.json observations.csv run.mp4 > field-summary.json
```

Windows 可将每条命令开头的 `python3` 改为 `py -3`。通过 PowerShell 保存原始 JSON 时，选择 UTF-8 编码。摘要工具确认真机 ZIP 的关卡、版本和机型、检查预检来源，计算 ZIP 和每份原件的 SHA-256。在网站「真机复测」选择同一包和设备，再上传原始材料。预检日志、现场观察记录和发布决定相互对应。

- SpiderPi 分支参考 [开机检查](https://wiki.hiwonder.com/projects/SpiderPi/en/latest/docs/1.getting_ready.html) 和 [上位机与动作组](https://wiki.hiwonder.com/projects/SpiderPi/en/latest/docs/8.upper_computer.html)。
- ROSpider 分支参考 [树莓派 5 用户手册](https://wiki.hiwonder.com/projects/ROSpider/en/raspberry-pi-version/docs/1_ROSpider_User_Manual.html)、[三角步态](https://wiki.hiwonder.com/projects/ROSpider/en/raspberry-pi-version/docs/2_Motion_Control_Course.html#2-2-tripod-gait)、[Jetson Nano 运动控制](https://wiki.hiwonder.com/projects/ROSpider/en/jetson-nano-version/docs/2_Motion_Control_Course.html) 和 [Jetson Orin Nano 运动控制](https://wiki.hiwonder.com/projects/ROSpider/en/jetson-orin-nano-version/docs/2_Motion_Control_Course.html)。
