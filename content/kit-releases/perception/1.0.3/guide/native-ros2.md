# 可选扩展 · 两个原生 ROS 2 Humble 节点

这个扩展展示真实 ROS 2 DDS 的本机发布与订阅。使用预先装有 ROS 2 Humble 的 Ubuntu 22.04 教学环境和系统 Python 3.10，需要 `rclpy`、`geometry_msgs`、`ros2cli`。当前课包的默认回环实测环境没有安装 ROS 2，原生步骤应在该教学环境单独核验。可先完成无需 ROS 的主实验。

在没有接入机器人且只运行本课节点的课堂环境操作。节点固定使用自定义练习话题 `/course_lab/twist_preview` 和域 77，启用 Humble 的仅本机通信，不允许额外 DDS 发现服务器或配置覆盖。换设备前按相应机型课和现场许可从头核对。 [Humble 安装](https://github.com/ros2/ros2_documentation/blob/humble/source/Installation/Ubuntu-Install-Debs.rst) · [Humble 环境变量](https://raw.githubusercontent.com/ros2/ros2_documentation/humble/source/Tutorials/Beginner-CLI-Tools/Configuring-ROS2-Environment.rst)

## 1. 在两个终端各准备环境

进入同一解包目录。在两个 Bash 终端各运行以下命令。

```bash
source /opt/ros/humble/setup.bash
export ROS_LOCALHOST_ONLY=1
export ROS_DOMAIN_ID=77
printenv ROS_DISTRO ROS_LOCALHOST_ONLY ROS_DOMAIN_ID
python3 -c 'import rclpy; from geometry_msgs.msg import Twist; print(Twist.__name__)'
ros2 interface show geometry_msgs/msg/Twist
```

确认前三行分别显示 `humble`、`1`、`77`，导入输出为 `Twist`。接口查询应列出线速度和角速度两个 Vector3。若使用 ROS 1 Noetic 的硬件参考文档，请回到该机型课程，按它的环境继续。

## 2. 做一次原生收发

在终端 A 启动订阅并检查打印的固定话题。输出路径用尚未使用的文件。

```bash
python3 -B ros2_nodes.py listen --output ros2-receipt.json
```

在 60 秒内到终端 B 依次检查图、话题类型与端点，再启动发布节点。

```bash
ros2 topic list -t
ros2 topic info /course_lab/twist_preview --verbose
python3 -B ros2_nodes.py publish --input fixtures/baseline.json
python3 -m json.tool ros2-receipt.json
```

终端 B 可能早于终端 A 写完报告。若文件尚未生成，先回终端 A 确认结束，再查看。发布者先等待兼容订阅者，可靠 QoS 的 DDS 确认与应用观察分开。希望最终由 A 写出 3 条观察，第三条六项都为零，`received_zero` 为 `true`。收包时间由本机运行记录，和默认回环报告的输入逻辑时刻可能不同。ROS 原生 Twist 消息只含两组向量。

## 3. 根据症状诊断

| 症状 | 观察 | 处理 |
| --- | --- | --- |
| cmd: ros2 找不到，或 Python 无法导入 | `printenv ROS_DISTRO` 和导入结果 | 用系统解释器并在该终端 source 正确的 Humble 安装。 |
| 发布端没有找到订阅者 | 两个终端的域、localhost 设置，`ros2 topic info --verbose` 中的端点与 QoS | 让两个节点在同一个干净课堂环境重新启动。 |
| 有图但详情旧 | 本机 ROS CLI 守护进程是否仍缓存旧域的图 | 在独享课堂环境下执行 `ros2 daemon stop`，再查询，确认节点仍在运行。 |
| 发送端有 DDS 确认但报告缺零 | 查看订阅报告观察数、类型、最后一帧、超时 | 检查订阅端自己的记录，保留失败文件再重跑。 |
| 停止后仍需实验 | 终端是否有残留的课堂节点 | Ctrl+C 结束仍在等待的课堂节点，保留报告和环境版本。 |

源码见 [ros2_nodes.py](../ros2_nodes.py)。用 `wait_for_all_acked` 检查 DDS 侧确认，以订阅回调记录应用收到的消息。 [rclpy Humble 发布接口](https://github.com/ros2/rclpy/blob/humble/rclpy/rclpy/publisher.py)
