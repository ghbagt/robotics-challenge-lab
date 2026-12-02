# ROS 1 Noetic · Twist 通信实验

- [六步站内讲义](guide/ros1.md)
- [Bash 环境脚本](examples/ros/lab_env.bash)
- [Python Twist 监听器](examples/ros/listen_velocity.py)
- [30 Hz 发布实作起步文件](starter/publish_twist.py)
- [离线字段输出示例](lab.py) · [预期输出](fixtures/expected.json)

在装有 Noetic 的 Linux 或课堂小派上按讲义运行 A、B、C。解压工程后进入工程根目录，指定 `LAB` 为个人可写课程目录。三个 Bash 使用同一个回环 Master 端口。使用电脑离线复查时，`python3 -B lab.py ros` 会生成三条格式化输出，`python3 -B -m unittest -v` 会核对预期字符串。

通关程序运行于平台的独立 ROS 1 环境。请在「提交与验收」按题面指定的话题、六项数值和 30 Hz 编写 Python 发布节点。
