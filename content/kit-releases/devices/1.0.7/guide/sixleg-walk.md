# 六足步态与越界保护

本关练习识别两组交替支撑，算出需要停止检查的目标步，并学会区分主控、系统镜像和现场控制软件。

## 输入、输出和关键量

| 字段 | 示例 | 含义 |
| --- | --- | --- |
| `support_phases` | `[[1,3,5],[2,4,6]]` | 两组支撑腿。每组三只不同的腿，合计覆盖六只。 |
| `workspace_mm` | `30` | 单轴对称的样例工作区，范围为 −30 至 +30 毫米。 |
| `targets_mm` | `[15,-32,0]` | 沿同一参考轴的先后目标。负值表示反方向。 |
| `alternating_support` | `true` | 两组支撑满足数量、编号和互补条件。 |
| `out_of_bounds_steps` | `[2]` | 第二次目标 `-32` 的绝对值超过 `30`。步号从 1 开始。 |
| `ready` | `false` | 此桌面输入须同时满足支撑条件与边界条件才会得到 `true`。 |

课堂腿号按样例编号，现场按本机说明图映射，并在录像备注中标注。毫米值用于单轴教学判断。实机有效步长与工作空间由指导人员按主控、舵机和场地复核。

## 原理图与程序结构

```text
相位 A            换相参考             相位 B
1、3、5 着地  →   记录离地和触地   →   2、4、6 着地
2、4、6 摆动                           1、3、5 摆动

两组腿编号 → 检查长度、编号和并集 ─┐
目标与边界 → 高亮绝对值越界的步号 ─┴→ 汇总桌面结果
```

`lab.py` 的 `tripod` 核对相位长度、腿号类型与范围，再用集合判断同一相位是否重复。`gait` 检查输入范围，调用 `tripod`，计算并集与越界步号。命令行入口读取 JSON 并打印结果，便于用同一函数做自动测试。

`preflight.py` 把本地环境读取与结果判断分开。Linux 的设备树报告主控，`/etc/os-release` 报告发行版。ROS 2 分支从 `AMENT_PREFIX_PATH` 按覆盖层顺序找到 `example` 包，检查示例启动文件是否只有一份。该程序也用同一判断逻辑回放离线样例。

## 操作步骤和验收变体

1. 运行默认样例并对照 `fixtures/expected.json`。解释第三步为什么即使包含零也不影响第二步的越界结果。
2. 复制样例为 `attempt.json`，把 `-32` 改成 `-30`，运行 `py -3 -B lab.py sixleg-walk --input attempt.json`。macOS / Linux 用 `python3` 替换 `py -3`。预期越界列表为空，`ready` 变为 `true`。
3. 保持修改后的目标，故意把第一组改成 `[1,1,5]`。预期越界列表仍为空，支撑判断与 `ready` 都为 `false`。
4. 用网站「提交与验收」的情境题判断领到不同主控版本、目标越界或停机失效时的下一步。保留自己的输入、录屏或运行输出，能讲清支撑错误与越界是两类问题。

若终端报 `workspace_mm must be positive and finite`，检查边界值是否为正数。`launch_matches` 大于 1 时，需要检查现场厂商工作区的安装状态。指导人员确认工位、软件分支与动作判据后，再进行现场记录和复核。

- 三角步态的示意与厂商腿号参见 [ROSpider 树莓派版运动控制](https://wiki.hiwonder.com/projects/ROSpider/en/raspberry-pi-version/docs/2_Motion_Control_Course.html#2-2-tripod-gait)。
- ROS 2 工作区的包前缀与启动文件查找方法参见 [ament 包索引](https://github.com/ament/ament_index/blob/humble/ament_index_python/ament_index_python/packages.py) 和 [ROS 2 launch 查找实现](https://github.com/ros2/launch_ros/blob/humble/ros2launch/ros2launch/api/api.py)。

## 从脚落点真正画出支撑区域

原有检查只判断编号分组和单轴目标。当六脚编号分为互补的两组三脚时，这些必要条件可以都满足。三个接触脚如果都在机身同侧，地面的支撑区域可能仍盖不到质心投影。

![三个接触点、相位切换与同侧反例](../figures/support-footprint.png)

先在工程根目录运行：

```powershell
py -3 -B support_geometry.py
py -3 -B support_geometry.py --input fixtures/support-same-side.json
py -3 -B support_geometry.py --input fixtures/support-edge.json
py -3 -B support_geometry.py --input fixtures/support-occluded.json
```

| 输入 | 预期结果 | 你要说明的原因 |
| --- | --- | --- |
| 交替三脚与中间六脚 | 三脚相位约 +25.63 mm，六脚相位 +52 mm | 三个分散的已知接触点可构成含有给定投影的区域 |
| 同侧三脚 | 两个三脚相位均为 −45 mm | 腿号互补，接触点的空间分布仍让投影落在外面 |
| 距边仅 2 mm | +2、0 和 −2 mm 都落入本例的观测不确定带 | 像素/量尺误差足以改变内外推断 |
| 遮挡 | 无有符号距离，提示 `contact_hidden` | 先补确认接触状态，再解释区域 |

坐标规定 x 左负右正，y 前正后负，长度单位 mm。`support_geometry.py` 的 `convex_hull` 只连已知接触点的外边界；叉积判断给定投影位于其内、外或边上；`distance_to_segment` 计算到边界线段的最短距离。在外面取负、里面取正，落在边界取零。距离绝对值不大于给定观测误差时提示结果不确定。脚的位置不足以围出面积时，程序拒绝给出几何裕量。

做一次单变量练习。复制 `support-edge.json`，只把其中一帧的投影 x 改为 −55 mm。解释何时从「不确定」变成「明确在外」。恢复投影，独立尝试把遮挡的一脚改成清楚地处于摆动，观察已知接触点能否围出区域。完成后回网站做原有情境验收。

## 对照厂商图，再带到授权工位

厂商 ROSpider 三角步态示意 A 由 2、4、6 支撑，B 六脚接触，C 由 1、3、5 支撑，D 六脚接触。按课页附的原厂俯视图，画面左列从上到下为 4、5、6，右列从上到下为 3、2、1。桌面图的 LF、LM、LR、RF、RM、RR 是教学位置标签。把两图画面上方对齐时，桌面左前、中、后可逐项对照 4、5、6，右前、中、后可对照 3、2、1。该对照用于读图。检查实物先核对朝向、自己的数字标记和本机手册。两个三脚组的点位和质心是自拟参数，实际质心不能由照片中的机身中央直接代替。

在监督工位按 SpiderPi 上位机或 ROSpider 的实际主控分支，先完成用前检查和只读预检。安全位置固定观察机位并保留原片，标出真实腿号、可见接触、换相与停稳；有遮挡标为未知。是否需要进一步标定、真实可运行范围与停止判据由现场人员确定。低速平面模型用于课前解释，实机动态、接触、地面摩擦和停止要现场另行复核。 [资料与版本](support-sources.md)

