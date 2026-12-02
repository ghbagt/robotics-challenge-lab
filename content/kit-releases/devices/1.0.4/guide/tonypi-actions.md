# TonyPi Pro 动作组与阈值调试

本课先验证文件中写了什么，再观察照明变化为何影响检测。动作检查和相机对照各自保留输出。课堂通过现有网页情境题验收，现场结论由指导人员复核。

## 输入、输出与判断

| 任务 | 输入 | 输出与查看位置 |
| --- | --- | --- |
| 单变量对照 | 两组设置与检测计数 | 改动字段、计数差、是否为单变量对照 |
| 动作组检查 | `Index`、`Time` 和 18 路舵机刻度 | 总时长、首末帧、逐帧越界和舵机号 |
| LAB 分割 | 每像素三通道、上下界及最小连通亮斑 | 命中像素数量、最大四连通区域、是否检测到目标 |

## 1 · 先验证比较条件

```text
python3 -B lab.py tonypi-actions
```

`lab.py` 对两个设置对象逐键比较。预期 `changed` 只有 `light`，`controlled` 为真，`detected_delta` 为 −2。复制样例到新文件，再同时改变阈值和照度，使用 `--input` 重跑。观察 `controlled` 如何由真变为假。实际拍照时固定相机位置、视角、曝光或增益策略、相同球和背景。记录照度计放置位置及数值。

## 2 · 展开动作表

```text
python3 -B action_preview.py --fixture fixtures/action-rows.example.json --limits fixtures/action-limits.example.json
```

在[示例动作行](../fixtures/action-rows.example.json)中，每行前两列是序号和毫秒数，后面 18 列按实际舵机 ID 排列。三帧合计 1000 ms。第二帧 Servo1 为 510，等于演练区间上端，因此检查通过。复制样例并把该值改为 511，预期结果指出第 2 帧的 Servo1。刻度是上位机单位。每台设备的初姿、机械干涉与安全范围由该工位核对。

`action_preview.py` 把真实动作组副本作为 SQLite 文件只读打开，先核对表和列，再检查每帧、总时长并计算原件摘要。`ready` 表示选定范围内的文件检查通过。实际回放前在上位机对照动作姿态与工位判据。

## 3 · 逐像素看阈值

```text
python3 -B vision_preview.py --fixture fixtures/lab-pixels.example.json
```

每个样例是三行三列。OpenCV 的 8 位 Lab 编码包含 L 亮度分量及 a、b 色度分量，三码均为 0–255。程序对每个像素逐通道做含边界的区间判断，再在掩膜中按上、下、左、右寻找相连的像素，统计最大区域。先手算一次，再读 `vision_preview.py` 的 `measure`。

- 高照度例有四个命中像素，最大连通区为 3，触发检测。
- 低照度例有两个命中像素，分别孤立，最大连通区为 1，低于阈值 2。
- 保持像素与像素阈值固定，将 `min_component_px` 从 2 改为 1。解释目标检测与背景误检为何都可能增加。

用真实照片时，取厂商上位机取景之一的预处理顺序：缩放至 400×300、3×3 GaussianBlur、BGR 转 8 位 Lab。课堂简化检测用四连通像素计数。部署中的游戏程序可能另有形态学或轮廓筛选参数，应记录对应版本和工位使用的处理链。

## 4 · 记录和排查

- 阈值左右端颠倒时先核对 L、a、b 顺序。照度稳定前等待曝光或增益达到工位指定状态。
- 若 D6A 报列不匹配，在当前上位机按实际版本确认 18 路列布局。保留问题原件和台账版本，交指导人员排查。
- 文件检查能定位违反刻度和时长的帧。实际结束姿态、停止响应和有无卡滞由现场观察和连续记录判定。

来源包括本地 TonyPi Pro 2025 开发套件《7.1.1 上位机功能说明》《2.3.1 颜色阈值调节》与厂商 [动作组课程](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/4_pc_software_action_control_courses.html)、[AI 视觉课程](https://wiki.hiwonder.com/projects/TonyPi_Pro/en/latest/docs/5_ai_vision_course.html)。
