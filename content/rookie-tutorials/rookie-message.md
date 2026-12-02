<!-- materials -->
# SSH 和局域网各解决什么
SSH 客户端运行在你的电脑上，服务端运行在教师分配的 Linux 电脑或机器人上。TCP 先建立会话，随后 SSH 协商加密，用主机密钥确认远端身份，再用分配给你的账号和凭据登录。连接成功后，在对端执行的命令不会跑在你自己的 Windows 上。

IP 地址指明网络接口，端口指明对应的服务。例如练习电脑 `192.168.50.21/24` 与设备 `192.168.50.32/24` 同属 `192.168.50.0/24`。`/24` 表示前 24 位是网络部分，典型掩码为 `255.255.255.0`。这些是讲解用的示例地址。实际地址、端口与指纹向现场教师确认。同一个 Wi‑Fi 名称也可能启用了客户端隔离；`127.0.0.1` 只指执行命令的那台电脑。

# ROS 如何传递消息
ROS 把相机、控制与日志拆成可独立运行的节点。节点在命名话题上发布或订阅，消息类型约定字段。ROS 1 通常依靠 Master 帮节点发现彼此；ROS 2 由中间件按域进行发现，发布者和订阅者还要有兼容的通信策略。话题名称、消息类型和环境都对上，接收端才能看见数值。

`Twist` 同时含有 `linear` 和 `angular`，两部分各有三个轴。常用机身坐标为 x 朝前、y 朝左、z 朝上。`linear.x` 用 m/s，`angular.z` 用 rad/s。正的 z 角速度对应从上方看逆时针。只转向时线速度可以是零。收到全零报文表示接收端看到停止目标；实体是否停稳要观察机器本身。

[OpenSSH 手册](https://man.openbsd.org/ssh)解释主机身份与远端登录。[VS Code Remote - SSH](https://code.visualstudio.com/docs/remote/ssh)展示连接、远端窗口与故障排查。[ROS 2 话题入门](https://github.com/ros2/ros2_documentation/blob/humble/source/Tutorials/Beginner-CLI-Tools/Understanding-ROS2-Topics/Understanding-ROS2-Topics.rst)讲发布订阅和话题查询。[小派 ROS 1 中文教程](https://github.com/ghbagt/minipi-guide/blob/main/docs/03-ros1.md)提供独立 Master 和练习话题的逐步命令。

<!-- practice -->
# 先用终端连接分配的主机
1. 取得设备 IP、SSH 端口、账号和主机指纹。在 Windows PowerShell 输入 `ipconfig`，找到实际联网适配器的 IPv4 和掩码。若教师允许在设备本机查看，Linux 可用 `ip -br addr` 识别网卡和地址。
2. 将下方示例替换成自己获准的地址、端口和账号。首次连接时把终端显示的指纹和教师提供的指纹对照，再决定是否确认。若指纹变更或不符，先停止并请教师核实。
3. 登录后运行 `hostname`、`whoami`、`pwd`，和教师提供的信息对照。输入 `exit` 结束远程 Shell。

```powershell
ssh -p 22 learner@192.168.50.32
```

超时优先核对所连网络、地址和工位规则；拒绝连接时请教师核对 SSH 服务与端口；`Permission denied` 要核对账号及分配的认证方式。

# 在 VS Code 连接同一台设备
1. 安装微软的 `Remote - SSH` 扩展。终端连接成功后，按 `Ctrl+Shift+P`，执行 `Remote-SSH: Add New SSH Host...`，粘贴已验证的 SSH 命令并选择自己的用户配置文件。
2. 再执行 `Remote-SSH: Connect to Host...`，选择刚添加的主机。按提示选择远端操作系统为 Linux，使用学校分配的认证方式。扩展首次会在远端准备 VS Code Server，共用或只读工位先获得安装许可。
3. 等状态栏显示 `SSH: 主机名`，选择“打开文件夹”，只打开分配给自己的课程目录。打开集成终端，运行 `hostname` 检验当前窗口确实在远端。练完执行 `File → Close Remote Connection`。

# 用两个进程做 ROS 2 话题收发
在已装 ROS 2 Humble 的教学 Linux 主机使用两个 Bash 终端。保存或从课程 ZIP 找到 `rookie_ros2_topic.py`，每个终端都先加载环境，然后在 A 执行最后一行的 `listen`、在 B 将它换成 `talk`。源码固定使用训练话题和本机域设置，课堂练习不会向机器运控话题发送命令。

```bash
source /opt/ros/humble/setup.bash
export ROS_LOCALHOST_ONLY=1
export ROS_DOMAIN_ID=77
python3 rookie_ros2_topic.py listen
```

```python
import argparse
import os
import time

TOPIC = "/whu_training/rookie_twist"

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("role", choices=["listen", "talk"])
    args = parser.parse_args()
    if os.environ.get("ROS_LOCALHOST_ONLY") != "1" or os.environ.get("ROS_DOMAIN_ID") != "77":
        parser.error("Set ROS_LOCALHOST_ONLY=1 and ROS_DOMAIN_ID=77 first")
    import rclpy
    from geometry_msgs.msg import Twist

    rclpy.init(args=[])
    node = rclpy.create_node("rookie_" + args.role)
    try:
        if args.role == "listen":
            def show(msg):
                print(f"linear.x={msg.linear.x:.2f} angular.z={msg.angular.z:.2f}", flush=True)

            node.create_subscription(Twist, TOPIC, show, 10)
            rclpy.spin(node)
        else:
            publisher = node.create_publisher(Twist, TOPIC, 10)
            deadline = time.monotonic() + 8
            while publisher.get_subscription_count() == 0:
                if time.monotonic() >= deadline:
                    raise SystemExit("Start the listener in the same domain first")
                rclpy.spin_once(node, timeout_sec=0.1)
            message = Twist()
            message.angular.z = 0.18
            publisher.publish(message)
            rclpy.spin_once(node, timeout_sec=0.5)
            publisher.publish(Twist())
            rclpy.spin_once(node, timeout_sec=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        node.destroy_node()
        rclpy.try_shutdown()

if __name__ == "__main__":
    main()
```

`create_subscription` 指定消息类型、话题名、回调和队列深度。`spin` 保持进程运行，让回调可以执行。`create_publisher` 在同一个话题创建发布端，等订阅端被发现后先发仅转向的一帧，再发默认六项为零的 `Twist()`。订阅端预期依次输出 `linear.x=0.00 angular.z=0.18` 和 `linear.x=0.00 angular.z=0.00`。若没有输出，核对两个终端的 ROS 环境、域与角色。A 用 `Ctrl+C` 停止。

# 在允许使用的实体机器人上核对
1. 由教师核对设备编号、固件、系统、ROS 版本、获准账号和停止入口。按工位规程上电和观察。远端先运行 `ls /opt/ros`，再按实际发行版加载 `setup.bash`。在 ROS 1 用 `rostopic list`，在 ROS 2 用 `ros2 topic list -t`；请教师指出允许只读观察的话题。运行 `rostopic type 话题名` 或 `ros2 topic info 话题名`，记录其类型及发送端。读取获准的遥测时，将日志时间和实体状态对照。
2. Mini Pi+ 若为 Noetic 工位，经指导人员确认，可在同一台机载电脑开三个远程终端 A、B、C。进入本人已有的 `minipi-guide` 工程目录，每个窗口执行 `source examples/ros/lab_env.bash`。打印 `echo "$ROS_MASTER_URI"`，三处都应是教师为本组分配的独立回环地址和端口。A 启动 `roscore -p "${MINIPI_LAB_PORT:-11371}"`，C 运行 `rosnode list`，确认只有自己的练习节点。若看到运控节点，先停下核对环境。
3. B 在独立环境运行 `rostopic echo /minipi_lab/cmd_vel`。C 运行下方命令。B 应收到同一训练话题上的一条正向角速度消息。再把命令中的 `0.18` 改为 `0.0` 重发，记录全零消息。练习后结束 B、A 并退出连接。涉及实体动作时进入「首次实机」关，按已放行包和指导人员安排执行。

```bash
rostopic pub -1 /minipi_lab/cmd_vel geometry_msgs/Twist '{linear: {x: 0.0, y: 0.0, z: 0.0}, angular: {x: 0.0, y: 0.0, z: 0.18}}'
```

<!-- review -->
# 提交一段独立于 ROS 的计算代码
在下方编辑器填写或导入 `.py` 文件。函数是 `angular_z(yaw_deg_s, stopped)`，输入为每秒角度和停止标志，输出为应写入 `Twist.angular.z` 的数值。停止时返回数字 0，运行时把度每秒转换成弧度每秒。用 `math.radians` 或乘以 `pi / 180` 完成转换；用 `return` 返回结果。

提交前自己验证零值、正转、反转和停止覆盖旧指令。平台用隔离 Python 环境执行边界用例；ROS 源码和网络操作在实操中完成。保存两帧日志作为现场实操证据，实体动作的视频在「首次实机」关关联预约提交。
