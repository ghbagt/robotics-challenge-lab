# ROS 消息、路线模拟与视觉小工程

用最小消息对象、桌面地图、固定像素网格与检测框实现可离线验证的控制接口和感知实验。ROS 主节点示例仅在明确选择的本机循环环境启动。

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

## 关卡入口

- [ROS Twist 消息结构](guide/ros.md) · `py -3 -B lab.py ros`
- [读取控制消息并检查全零](guide/rookie-message.md) · `py -3 -B lab.py rookie-message`
- [HSV 阈值与二值图质心](guide/vision-hsv.md) · `py -3 -B lab.py vision-hsv`
- [用方向角表示白线拟合](guide/vision-line.md) · `py -3 -B lab.py vision-line`
- [从检测框到保留结果](guide/vision-yolo.md) · `py -3 -B lab.py vision-yolo`
- [桌面指令编排与碰撞回放](guide/rookie-route.md) · `py -3 -B lab.py rookie-route`
- [记录三场景的球心与白线](guide/rookie-vision-record.md) · `py -3 -B lab.py rookie-vision-record`
- [复现视觉基线并改变一项阈值](guide/rookie-reproduce.md) · `py -3 -B lab.py rookie-reproduce`

## 参考资料

- [ROS Twist 消息定义](https://docs.ros.org/en/noetic/api/geometry_msgs/html/msg/Twist.html)
- [Python colorsys](https://docs.python.org/3.12/library/colorsys.html)
