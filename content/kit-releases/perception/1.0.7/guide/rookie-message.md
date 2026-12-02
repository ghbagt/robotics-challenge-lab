# 两个进程之间，什么算收到全零？

本关用两个 Python 进程的真实回环连接解释发布、接收和六分量。报文里的话题和消息类型是课程设计的字段；ROS 的实际节点发现、传输和 QoS 在进阶环境中学习。输出中的 `simulator_zeroed` 只表示课堂模拟器内部清零。

![仅转向、收到全零、没有收到全零的对照](../figures/twist-evidence.png)

## 输入、类型与单位

- 发布端把一条输入展开为 `linear.{x,y,z}` 与 `angular.{x,y,z}`。线速度以 m/s、角速度以 rad/s 表示。
- 机身轴按 ROS REP‑103：x 向前、y 向左、z 向上。正的 `angular.z` 表示从 z 轴上方看逆时针旋转。负值表示反向。
- 本例第一帧 `linear.x=0`、`angular.z=0.18`，表示转向而无线速度。第二帧六个分量都是零，发送的是完整归零。
- `seq`、`t_ms`、`topic`、`type` 是课内回放所用的外层字段。 `t_ms` 是样例时刻，相邻帧按课堂规则核对，不能当作实际网络延时。

## 跑出四份独立证据

在有 `lab.py` 的目录逐行运行。首次使用时，每个导出路径应不存在；重跑时换新名。

```powershell
py -3 -B lab.py rookie-message --export normal-receipt --require-pass
py -3 -B lab.py rookie-message --input fixtures/spin-without-zero.json --export missing-zero-receipt
py -3 -B lab.py rookie-message --input fixtures/wrong-topic.json --export wrong-topic-receipt
py -3 -B lab.py rookie-message --without-publisher --export no-sender-receipt
py -3 -B lab.py rookie-message --verify normal-receipt --require-pass
```

| 输入或操作 | 到达报文 | 订阅逻辑接受 | `received_zero` | 本机模拟停止 | 最终原因 |
| --- | ---: | ---: | --- | --- | --- |
| 转向后发送全零 | 2 | 2 | true | true | zero_received |
| 只发转向后退出 | 1 | 1 | false | true | missing_stop |
| 保持速度数据，只改话题 | 2 | 0 | false | true | no_matching_topic |
| 只有接收端，没有发布端 | 0 | 0 | false | true | accept_timeout |

打开每个目录下的 `capture.json` 看接收端保存的原件，检查 `terminal` 与各帧 `twist`，然后打开 `receipt.json` 看 `packets_observed` 和 `events`。在正常试验中，`accepted` 的转向帧之后是 `zero_received`，最后是 `simulator_halt`。在故障试验中仍出现 `simulator_halt`，但它没有收到有效全零帧。 `--verify` 依赖这次原件和源码，修改或混用证据会报错。

## 手工启动两个终端

两个终端都进入同一个解包目录。先在 A 开始等待：

```powershell
py -3 -B transport.py listen --session manual-session.json --capture manual-capture.json --timeout 30
```

看到 A 显示 `Subscriber ready` 后，在 B 运行：

```powershell
py -3 -B transport.py publish --session manual-session.json --input fixtures/spin-then-zero.json
```

回到 A 核对接收数量。然后运行 `py -3 -B lab.py rookie-message --inspect manual-capture.json`，检查内容与默认实验一致。等超过 30 秒或按 Ctrl+C 可退出等待中的 A。临时会合文件和捕获不覆盖旧名；再次实验应换一组新文件名。手动进程受本机回环限制，接收连接有等待截止，自动入口也会回收自己的进程和临时目录。

## 阅读源码，独立改一处

1. 从 [transport.py](../transport.py) 的 `listen` 与 `publish` 看进程各自负责什么。监听器只绑定 127.0.0.1，端口由本机分配。
2. 在 [twist.py](../twist.py) 的 `sample_twist` 读参数如何展开成六分量，再在 `inspect` 对照按话题过滤、接受消息、检测全零和课堂清零。
3. 在 [lab.py](../lab.py) 看 `run`、`export` 与 `verify` 如何取证。先阅读简单的 `summary` 再回看完整事件。
4. 完成[反向转向练习](../starter/README.md)。最后回到网站「提交与验收」，完成原有的字段与练习话题两道情境题。

在实机调试前，应使用机型和老师确定的话题、控制模式、终止条件。通信记录不能判断真实机器人已经停稳。Noetic 资料和 Humble 资料都有同名的线速度、角速度向量，环境和通信方式需按版本分别选用。

## 原始资料

- [ROS 1 Noetic 的 Twist 定义](https://github.com/ros/common_msgs/blob/noetic-devel/geometry_msgs/msg/Twist.msg)
- [ROS 2 Humble 的 Twist 定义](https://github.com/ros2/common_interfaces/blob/humble/geometry_msgs/msg/Twist.msg)
- [ROS REP‑103 的单位与坐标](https://github.com/ros-infrastructure/rep/blob/master/rep-0103.rst)
- [ROS 2 Humble 话题入门官方源码](https://github.com/ros2/ros2_documentation/blob/humble/source/Tutorials/Beginner-CLI-Tools/Understanding-ROS2-Topics/Understanding-ROS2-Topics.rst)
- [小派课堂 ROS 1 练习](https://github.com/ghbagt/minipi-guide/blob/main/docs/03-ros1.md)，用于核对版本和设备后续安排。

## ROS 2 Humble 话题实验

完整教学源码见 [rookie_ros2_topic.py](../rookie_ros2_topic.py)。用两份已载入 ROS 2 Humble 的 Bash 终端运行，先在 A 运行 `listen`，再在 B 运行 `talk`。两个终端各自设置 `ROS_LOCALHOST_ONLY=1`、`ROS_DOMAIN_ID=77`。收到正向角速度和全零两帧后，用 Ctrl+C 退出监听。它只使用训练话题 `/whu_training/rookie_twist`。学校实体工位按页面的 ROS 版本核对和现场流程执行。
