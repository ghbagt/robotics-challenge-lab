# 具身任务状态与故障优先级

先评估安全，再判断观测与完成状态，确保无效数据进入受控暂停。

## 输入与输出

- 输入 safety_ok
- 输入 target_valid
- 输入 finished
- 输出 next
- 输出 reason

## 关键参数与实现代码

- `safety_ok` 安全先于其它状态。
- `target_valid` 目标被可信地识别。
- `finished` 以当前任务独立判据判断完成。

阅读 [lab.py](../lab.py) 中的 `embodied`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- embodied 优先检查安全条件，再看观测可信度，最后根据完成标记决定是否执行下一步。
- 安全为假时，即便有可见目标也应发出停止意图。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 构造有目标但台架安全为假的输入，然后只改安全字段观察分支变化。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py embodied-task
py -3 -B -m unittest -v
```

预期结果：`{"next":"pause","reason":"observation_missing"}`。

## 排查

- 若运行失败，核对工作目录、Python 版本与 JSON 字段名。
- 修改一个输入后重新对照预期输出。

## 真机复测

本版适用机型为 SpiderPi、ROSpider。
按设备内实际记录核对机型/硬件修订、固件、OS、ROS 和控制软件版本。控制界面或端口以该设备的获准手册为准。
仅在实验室已预约工位，由现场教师确认可用台架、可操作边界和停止方式。

### 对应机型准备

- SpiderPi 标准版使用 [上位机与动作组说明](https://wiki.hiwonder.com/projects/SpiderPi/en/latest/docs/8.upper_computer.html)，记录相机预览及动作组版本。
- ROSpider 先看实物主控，再选 [树莓派版运动控制](https://wiki.hiwonder.com/projects/ROSpider/en/raspberry-pi-version/docs/2_Motion_Control_Course.html) 或 [Jetson Orin Nano 用户手册](https://wiki.hiwonder.com/projects/ROSpider/en/jetson-orin-nano-version/docs/1_ROSpider_User_Manual.html)。其余 Jetson 工位先请值守老师核对对应分支。
- 保持动作输出待机时准备可见目标与目标缺失的两份感知输入。用同一任务配置记录模块状态、决策输出和回退，现场复测时补充机器动作与实际停止证据。

### 接线后预检

- 核对课程包 SHA-256、资产号和当前设备版本；记录实际工位。
- 检查线束、电池、工作空间；查找急停或立即停止入口。确保只有当前获准的控制通道。
- 核对相机坐标、机器人基础动作权限及任务物体摆放，设好低速试验边界和可接近范围。

### 动作

- 先用现场授权的演示识别目标与状态，导出感知结果到无动作回放；加入缺失观测、失败状态再跑。
- 教师确认台架和停止方式后，完成正常链路与一种受控故障。

### 记录

- 对照输入、状态转换、动作执行反馈和完成判据。丢失观测时核对实际停止。

### 停机

- 先使用现场批准的停止入口并确认控制端及机器人均停止。
- 归零，从控制软件退出，按手册下电、恢复场地并登记；若异常，在复测记录中保留停机原因。

### 验收证据

- 保留包摘要、机器与环境版本、具体条件、通过判据、记录者和日期。
- 录下动作前检查、完整动作、停车以及对应实时或导出记录。连续记录失败或终止结果。

