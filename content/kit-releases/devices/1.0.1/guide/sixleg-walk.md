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
