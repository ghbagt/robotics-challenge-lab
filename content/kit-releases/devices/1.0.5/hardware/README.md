# 镜像核对与真实工位冷启动

## 确认当日设备与参考

指导员先核对预约机身标签、主控板完整型号、固件、系统及 ROS 环境。ROSpider 的海威官方说明为 Raspberry Pi 5 / Jetson Nano 配 microSD，Jetson Orin Nano / NX 配 M.2 NVMe SSD。ROSMan、TonyPi Pro、SpiderPi、Mini Pi+ 按该台设备的当前手册、镜像分支和工位台账确认。无法判断主控或匹配镜像时，保留现场并请工位老师核查。

从厂商获准渠道或指导员获得该版本镜像和独立的预期 SHA-256/字节数，记录公开的引用地址。带访问令牌的下载地址、账号和凭据只在获授权的渠道使用，请在记录中填写无凭据的官方说明地址。把参考模板和观察模板复制到当日工作目录，分别填写：
- `reference.json` 的机型、主控、镜像版本、文件摘要、字节数、经批准的目标和原件标签；以发布记录为准。
- `observation.json` 实际观察机身、主控、介质型式和标签。写入工具选择的物理介质应对应已批准的空白备件。确认不是当前计算机的系统盘或启动盘，并已保存原始启动介质。三项布尔值必须现场确认。
- 基准和观察中的 `original_id` 是保留的原介质标签；`target_id` 专指本次重新写入的备件。记录具体型号或可复核的台账编号。若映射到操作系统设备无法确认，先停止。

## 只读核对

```powershell
py -3 -B lab.py image-setup --image approved-image-file --approval reference.json --observation observation.json --output preflight.json
```

把 `approved-image-file` 更换为工位实际取得的普通文件。保留输出原件，逐项查看 `scope=station_observation`、空的 `mismatches` 和 `preflight_match=true`。这只检查输入，下一步仍由老师复核工具界面、设备目标与原件回退条件。

## 写入、冷启动与撤收

由指导员照该控制板分支的厂商手册进行备件写入并等工具验证通过。记录工具的状态或原件输出，不翻用别的主控镜像。下电按工位规定安放介质，保持制造商允许的安全状态，再进行冷启动；记录控制台或显示状态、实际运行的系统和 ROS 版本、启动现象和时间。有异常即停下并由现场人员照手册下电、回退留存的原件，保护已知可用的启动副本。

复制填写 `first-boot.template.json`：设备、主控、介质标签和文件摘要与 `preflight.json` 一致，系统及 ROS 填实测读数；没有安装 ROS 时明确填写实际情况。布尔项来自真实写入验证、冷启动和保留原件。录制或保存现场设备、介质及实际验证结果的原始照片、视频或日志，避免拍入个人密码。复位归还后更新台账。

## 当日归档

```powershell
py -3 -B hardware/capture.py station.json exact-hardware.zip station-original.log --preflight preflight.json --boot first-boot.json --output manifest.json
```

`station.json` 来自 `station.template.json`。把命令中各文件替换为实有路径。使用当天下载的原始工位 ZIP，选择实际结果 `passed`、`failed` 或 `aborted`。失败或中止可只记录已有的原件。成功必须有独立的现场原件、通过的工位只读预检和实际首次启动记录。后台上传 `manifest.json` 和其中列出的各份原件，教师逐项核实对应工位与当日结果。
