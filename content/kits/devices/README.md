# 多机型设备、姿态预检与现场台架记录

先用桌面数据检查电池、驱动、动作组、步态与停车，随后在获准工位按同型号手册复测。带模板和 SHA-256 记录工具。

## 运行环境

- Python 3.12，核心演示仅用标准库。
- 在解包后的目录运行。Windows 使用 `py -3 -B lab.py <关卡ID>`，Linux 使用 `python3 -B lab.py <关卡ID>`。
- 更换输入 `py -3 -B lab.py <关卡ID> --input fixtures/<关卡ID>.json`。
- 核对所有示例和边界 `py -3 -B -m unittest -v`。

## 文件结构

- `lab.py` 为所有入口，内部按关卡执行独立演示函数。
- `fixtures/` 为每关样例输入及一份预期结果集合。
- `guide/` 为任务、输入输出、参数、步骤、预期、排查和交付要求。
- `test_lab.py` 汇总验证样例，并对关键边界做独立断言。

现场包提供 `hardware/capture.py`，收集实机登记记录的摘要与必填项。机器人动作由现场负责人按对应厂商手册执行。

## 关卡入口

- [电池、工作区与停机预检](guide/safety.md) · `py -3 -B lab.py safety`
- [识别驱动与控制方式](guide/device-motion.md) · `py -3 -B lab.py device-motion`
- [核对镜像文件与目标介质](guide/image-setup.md) · `py -3 -B lab.py image-setup`
- [ROSMan 动作关键帧检查](guide/rosman-actions.md) · `py -3 -B lab.py rosman-actions`
- [TonyPi Pro 阈值单变量对照](guide/tonypi-actions.md) · `py -3 -B lab.py tonypi-actions`
- [六足相位和越界保护](guide/sixleg-walk.md) · `py -3 -B lab.py sixleg-walk`
- [小派 Twist 停车与消息超时](guide/minipi-motion.md) · `py -3 -B lab.py minipi-motion`
- [实训录像的事件顺序](guide/hardware-video.md) · `py -3 -B lab.py hardware-video`
- [两次低速试验、停止与复位](guide/rookie-physical.md) · `py -3 -B lab.py rookie-physical`

## 参考资料

- [ROS 一般消息定义](https://docs.ros.org/en/noetic/api/geometry_msgs/html/msg/Twist.html)
