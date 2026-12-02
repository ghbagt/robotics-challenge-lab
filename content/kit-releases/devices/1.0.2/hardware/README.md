# Mini Pi+ Orin · 现场预检与原始材料

本页供已预约的实验室工位复测。参考分支为 Mini Pi+ Orin 单机、厂商 `motion-orin-2.1.2-20260203` 控制包与 ROS 1 Noetic。开始前记录本机实际资产号、主控板、固件、系统镜像、ROS 与工位。镜像、控制包路径或 `/cmd_vel` 接线不同的设备，由现场教师先确认对应的厂商资料和独立停机方式。

## 1. 认设备并做只读预检

1. 在后台下载 `minipi-motion` 的 `1.0.2` 实机 ZIP，保留下载原件。Windows 用 `Get-FileHash`，Linux 用 `sha256sum`，核对页面上的 SHA‑256。用同一份包记录材料。
2. 由教师确认平地、可操作区域、供电线束、停机与接管方式。现场预检使用机器人上的终端，教师确认资产号和安装目录。三个课程终端 A/B/C 留在独立练习机上，现场终端无需启动课程发布者。
3. 下例对应参考安装路径。把 `ROOT` 替换成该工位确认的路径。从已经解压的课程目录创建 `evidence`，把结果保存到该目录。这个工具只读取版本记录并检查厂家文件位置。

```bash
mkdir -p evidence
ROOT=/home/nvidia/sim2real_master-feature-master_and_slave
python3 -B hardware/site_preflight.py --controller-root "$ROOT" --output evidence/preflight-files.json
```

`reference_layout_matches=true` 表示工具看到了参考构建标识和五份预检文件。控制器还需要由现场人员确认。结果为 `false` 时记录实际布局，请教师核对厂家资料。`version.json` 缺失或不是 JSON 时先确认目录。

## 2. 从现场 Noetic 图读取接口

在现场确认的原厂 Noetic 会话里，`echo "$ROS_MASTER_URI"` 应对应已在本机运行的 Master。示例单机用 `http://127.0.0.1:11311`。没有明确地址时先由现场教师核对已有服务和端口。执行下列命令只查询话题图，无需重启现有进程。

```bash
python3 -B hardware/site_preflight.py --controller-root "$ROOT" --inspect-ros --output evidence/preflight-ros.json
```

对照下面三项：

| 观察字段 | 现场判断 |
| --- | --- |
| `twist_visible` | 参考接口是 `/cmd_vel` 和 `geometry_msgs/Twist` |
| `controller_subscribed` | 参考订阅者包含 `/sim2real_master_node`，现场核对真实控制器名称 |
| `publisher_count`、`handset_publisher_visible` | 记录实测时有几个发布者及是否检测到 `/joy_teleop`，交接按教师批准流程进行 |

发现发布者冲突、消息类型不符或缺少真实控制器时，记录预检结果并暂停运动。`site_preflight.py` 的 JSON 可直接用于证据留档。只有日志时，可复核台架预检。短动作、独立停机和停稳通过现场视频和观察登记。

## 3. 按工位规程复测及交还

1. 教师按该批机型和固件的手册确认可使用的厂商低速入口，并检查起始站姿、范围和独立停机。先查当前运动状态，再按当批批准的基线做一次短动作。
2. 连续录下资产编号、动作前检查、动作、停止请求及可见停稳，记录每次预期动作、实测、停止方式和异常。速度消息归零与实体停稳分别记录。
3. 结束后按站点规程使用独立停止方式，确认没有残余动作。恢复控制权，按规定退出、断电或归位，向管理员交还工位。异常中止记录也可保存。

## 4. 生成和提交证据摘要

在解压目录复制 `hardware/station.example.json` 为 `evidence/station.json`（Windows 使用 `Copy-Item`），按现场结果填写。`recorded_at` 使用实际日期和时区，例如 `2026-12-01T14:35:00+08:00`。`outcome` 填 `passed`、`failed` 或 `aborted`。原件使用不同文件名，记录时保留对应 ZIP。避免把网络地址和凭据写入证据。

Linux 实机示例：

```bash
cp hardware/station.example.json evidence/station.json
# 填写 station.json 后，将 ZIP 路径和材料路径替换为本次真实文件。
python3 -B hardware/capture.py evidence/station.json "../minipi-motion-1.0.2-hardware.zip" \
  evidence/preflight-ros.json "evidence/小派复测视频.mp4" --output evidence/evidence-descriptor.json
```

Windows 整理同一份记录时可用 PowerShell：

```powershell
py -3 -B hardware/capture.py .\evidence\station.json "..\minipi-motion-1.0.2-hardware.zip" .\evidence\preflight-ros.json ".\evidence\小派复测视频.mp4" --output .\evidence\evidence-descriptor.json
```

`capture.py` 验证输入 ZIP 对应本关的 `1.0.2` 实机版本，随后为 ZIP 和每份独立原件计算 SHA‑256。打开后台「实机验证与放行」，选同版本、同资产，上传原始材料和独立的 `evidence-descriptor.json`。选用日志、视频或截图以当次判据为准，所有列入摘要的文件均用原名上传。JSONL 课程日志保留 `course_loopback` 标记，说明它来自无机器环境。

现场动作及通过判据以实际工位复测为准。参考 [小派教程指定提交](https://github.com/ghbagt/minipi-guide/blob/2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8/docs/06-minipi-motion.md) 和 [高擎动力竞赛部署资料](https://hightorque-robotics.github.io/mini-pi-soccer-docs/tutorials/)。
