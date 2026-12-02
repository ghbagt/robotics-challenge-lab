# TonyPi Pro 点球 · 工位复测

本工位包面向已登记的 TonyPi Pro 树莓派 5 工位。项目提供图片分析、视频事件复盘与原件摘要。现场使用该台设备确认过的界面和动作组。教师复核后记录实际适用的设备和工程包。

## 核对相机和站位

1. 下载该关的 `1.0.9` 原始真机 ZIP，用 `Get-FileHash -Algorithm SHA256` 或 `sha256sum` 与后台对照。记录台账、主控、机身标识、固件、系统、ROS 实际情况、控制工具和动作组版本。
2. 核对场地和本次比赛规则。按厂商手册确认开机、紧急停止、接管和复位入口。点球动作开始前，教师在现场确认机械状态和活动区。 [TonyPi Pro 上位机动作组](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/4_pc_software_action_control_courses.html)
3. 在待机时采集带标定信息的原始图像。按同一相机设置拍摄球位左、中、右、无球和遮挡，再按实际仰角拍摄白线。课程读取 4∶3 图像并归一到 320 × 240。实际比例不同则另存标定后的裁剪副本，保留原图和坐标关系。记录脚落点、相机左右和本次容差。 [TonyPi Pro AI 视觉](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/5_ai_vision_course.html)

## 用实际图像生成观察结果

将 [observations.example.json](observations.example.json) 复制到工作目录并命名为 `observations.json`。为每个实际帧填写独立编号，`image` 使用相对于该文件的路径，实测无球帧同样写入 `ball` 分支。将视频时间戳对应到这些编号，依次记录 `frame`、`contact_mark`、`stop_mark`。未触球或中止按实际记载。

```powershell
.\.vision-venv\Scripts\python.exe -B session.py observations.json --output "本次检测.json"
py -3 -B lab.py penalty-video --detections "本次检测.json" --trace "实际帧时序.json"
```

时序格式参考 [课程结构样例](../fixtures/lineup-trace.json)。课堂程序显示历史图样使用的接近与白线窗口，设备外参变化时按现场标定结果解释。录像中场地计分、接触和实际停止由观察人员独立确认。

## 教师复核实际结果

把 `outcome.template.csv` 复制到实训目录。记录实际执行时的原片名、机位、帧号和呈现时间。推荐标注初始布置、对正、首次接触、最清晰球与门区的画面、停止或中止，并分别写清晰、遮挡或不可判定。控制端白线窗口和外部结果分开留存。视频验收仍检查原有过程和条件，规则判定从当次参赛文件取得，样例像素与时间不得用于真机裁决。若有补充机位，核对确能对应同一次动作；记录同步依据与局限。


## 登记原件和复核结果

1. 由现场指导人员确认分段对正后，再在批准范围内执行触球。完整录像覆盖初姿、进入对正区域、触球或中止和停车。保存原始录像、对应的照片或本次测量表 [现场记录模板](observations.template.csv)。如发现误检、持续丢失或越界，按工位入口停止并记录原因。
2. 确认停止后复位、交还设备并签退。学生在学习平台提交本次真实录像，并关联到本人签退的对应预约。
3. 教师复测时，复制 [station.example.json](station.example.json) 为 `station.json`。日期带时区，结论来自本次观察。运行以下命令，将证据 JSON 和它引用的原件分开上传。

```powershell
py -3 -B hardware/capture.py station.json "../本次真机版.zip" "本次检测.json" "本次原始录像.mp4" --lesson penalty-video --output "证据清单.json"
```

核对当前关卡 `penalty-video` 和其原始 ZIP。工具核对 ZIP 的关卡和版本，并保存原件摘要。它也会检查有无把随包教学样本误填为这次实测。不同板卡、基型 TonyPi 和该工位未核对的版本需要各自登记。
