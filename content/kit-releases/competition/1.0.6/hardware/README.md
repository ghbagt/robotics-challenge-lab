# ROSMan · 场景任务监督工位

仅用于已预约、助教到场确认的 ROSMan 工位。先完成人员定位签到、课程安全前置任务、工作区检查与停机手段演示。现场报名名称与实际赛题以任课教师和赛务的记录为准。

1. 比对机身资产号、板卡、相机、MCU 固件和现行动作组。厂商示例注明树莓派 5 与 32 位 MCU。以 `cat /etc/os-release`、`printenv ROS_DISTRO` 和工位版本表核实当前设备，读取后把版本填入工位 JSON。11.16 归档使用 `rospy` 与 `catkin`。
2. ROS 1 工位可以读取 `rosnode list`、`rostopic list` 和 `rosservice list`。若学院设备运行 ROS 2，则用工位现行只读查询入口。核对相机和任务状态主题，旧档案的 `/camera/image_raw`、`/competition/status`、`/competition/progress` 仅供比对。
3. 确认设备静止并受控，在授权查看器中分别保存四种色块、空场和边缘高亮原图。记录分辨率、取景方向、曝光、灯位和当前 LAB 标定。离线运行 `vision.py` 观察面积和中心，现场控制仍使用工位实际标定。
4. 由指导人员用本机型现行批准方案完成低风险任务。学生在边界外保存全景录像、观测、阶段开始、实际结果和各机位的时间同步。受控失视觉通过静止状态的遮挡或离线导入案例记录，由助教验证停止流程。禁止在高台工作中故意制造失效。
5. 出现动作不符、跌倒、越界或网络中断时按工位规程停机。助教确认消除运动后复位，检查设备与场地，记录异常并签退。

## 生成证据描述

根据当次实测填写 `hardware/station.example.json`，包括运行设备、场地、通过判据、记录人和带时区的实际日期。结果填 `passed`、`failed` 或 `aborted`。实测记录使用 `hardware/trace.template.csv`，保留原始录像和必要现场数据。用原始实机 ZIP 和原件生成描述。

```powershell
py -3 -B hardware/capture.py station.json ../raicom-video-1.0.6-hardware.zip run.mp4 trace.csv --lesson raicom-video --output evidence.json
```

场景任务关使用 `raicom-scene` 和该关 ZIP。按同一次现场试验上传原件，后台依设备版本、规则、通过结果与准确 ZIP SHA‑256 复核。失败和中止用于安排补测。
