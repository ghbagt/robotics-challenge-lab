# TonyPi Pro 树莓派 5 工位复测

实测对象为 TonyPi Pro 2025 教学资料所覆盖的树莓派 5 版本。机身标签、现场板卡和当前镜像须同时与台账匹配。当前候选工程已完成桌面夹具验证，现场运动等待指导人员复测。

## 1 · 确定实际环境并记录

预约后由指导人员核对上机资格、设备和电池状态、线缆、周围空间、工位固定方式及停止入口。上电动作也占用空间，开机前清空范围。实验负责人负责单次播放和停止，记录者在工作区外保存观测证据。

将 `hardware/station-profile.template.json` 复制为 `station-profile.json`，按当前设备和教师批准清单填入固件、控制板、镜像修订号以及 OS 版本。树莓派 5 分支用厂商 Python 上位机。ROS 一项按实记录，若工位未用 ROS，写「不适用（厂商 Python 上位机）」。本地 6.3 的版本配置工具包含切换功能；本课以确认当前启用版本和台账为限。

在教师已连接的本地上位机终端，从解包目录执行：

```bash
python3 -B preflight.py --station station-profile.json > preflight.json
```

报告核对 `/proc/device-tree/model`、`/etc/os-release`，并记录 `/home/pi/TonyPi/HiwonderSDK/hiwonder/ActionGroupControl.py` 和 `/home/pi/TonyPi/lab_config.yaml` 的文件指纹。现场镜像明确记录其他授权路径时可加 `--vendor-root`。与台账差异、文件缺失或无法确认真实板卡时，保留报告并结束本次播放计划。机身型号和控制板丝印通过目视与台账确认。

## 2 · 先检查动作组副本

由指导人员从本工位镜像选择实际批准的短时低幅动作，核对文件、首末姿态与预定停止方式。复制动作组到实验文件夹，保留原始 D6A 文件。将 `hardware/servo-limits.template.json` 复制并填入这台设备批准的 18 路刻度区间和时长。上位机界面编码范围为 0–1000，实验区间由教师另行收窄。

```bash
python3 -B action_preview.py --action approved-action.d6a --limits servo-limits.json > action-review.json
```

查看 `ready`、`issues`、`first_frame`、`last_frame` 和 `action_sha256`。报告失败时请按帧号和舵机 ID 对照上位机画面。出现阻塞或超范围时保存证据，按中止流程登记。

## 3 · 上位机单次实操、停止与复位

1. 从教师已连接的厂商远程桌面打开 TonyPi 上位机。按上位机说明打开已核对的动作组，检查列表和时长，确认控制端处于工位指定模式。
2. 教师核对支撑、人员站位、起始姿势和现场的停止方案。取消循环，在确认无误后仅让操作员单次执行已选动作。
3. 记录起始、中间和结束姿态、实际耗时、明显抖动或脚底打滑。异常时使用已核实的「停止」按钮及该设备工位的应急停机程序。若软件无响应，由现场负责人按工位规程处理。
4. 目视确认实际停稳。监督人员按该资产规定恢复到安全初始状态并退出控制界面，最后按工位规则签退、还卡、收线和下电。停止响应和复位现场哪怕异常也要保留。

先阅读本地《7.1.1 上位机功能说明》或厂商 [TonyPi Pro 上位机动作控制](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/4_pc_software_action_control_courses.html)。厂商命令行示例会立即执行站立和前进动作。本课以核对后的一次上位机监督播放完成现场动作验证。

## 4 · 记录两组相机数据

停止运动后固定相机、球、距离、背景、曝光或增益策略，保留原始照片和照度读数。用工位 LAB 界面读取并记录当前 L/a/b 上下界。为防止改变实验基线，阈值读取后将两组图像的处理值保持相同。用模板建立 `paired-photos.json`，确保文件名指向该 JSON 同目录的两张原图。

```bash
python3 -B vision_preview.py --images paired-photos.json > vision-review.json
```

实地文件走当前镜像的 OpenCV。对照 `largest_component_px`、`detected`、人工标注和照度差。若取景被遮挡、曝光在两次采样间改变或阈值缺失，应记录条件不一致并重采。不满足判据时在工位记录写明现象和补测事项。

## 5 · 打包原件清单并提交

按 `hardware/observations.csv` 记录动作、停止、复位与两组图像的观测。将 `hardware/station-record.template.json` 复制为 `station-record.json`，在 `outcome` 填 `passed`、`failed` 或 `aborted`。填写实际测试开始日期、操作人和批准判据。日期以本地 `YYYY-MM-DD` 开头，版本和工位字段与平台登记逐项相符。

```bash
python3 -B hardware/capture.py --station station-record.json \
  --archive "../tonypi-actions-1.0.4-hardware.zip" --preflight preflight.json \
  --action action-review.json --vision vision-review.json --output evidence.json \
  bright.jpg dim.jpg observations.csv run.mp4
```

将 `--archive` 改为教师后台下载的原始硬件 ZIP 路径。命令需在包含现场文件的解包目录运行。PowerShell 用单行参数执行。通过记录应包括独立的预检、动作检查、相机报告、两张原照及观测表；可另附连续视频，清单支持共七份原件。中止时附已有原始记录和说明。

在平台真机复测台按同一设备和 ZIP 摘要新建记录，上传 `evidence.json` 和各原件。原件文件名保持一致。由教师对照运动、停止、照明条件和审批判据，登记结果与日期。教学夹具和旧演示只用于对照。

现场来源为 [TonyPi Pro 准备工作](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/1_getting_ready.html)、[连接工具](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/3_remote_desktop_tool_installation_and_connection.html)、[动作组课程](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/4_pc_software_action_control_courses.html)，本地 TonyPi Pro 2025 《6.3 机器人版本配置工具说明》《7.1.1 上位机功能说明》《2.3.1 颜色阈值调节》及原配 `LAB_Tool/main.py` 和 `ActionGroupControl.py` 的只读核对。
