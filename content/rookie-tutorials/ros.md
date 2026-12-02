<!-- materials -->
本关用一条短小的速度请求练习 ROS 1 Noetic 通信。假设你在电脑上发出“向前 0.05 m/s”的请求，负责控制的程序有没有收到？你会先让另一个窗口显示收到的字段，再改成右转、测频率、找一次故障。网页模拟和课程隔离容器都只用教学话题。

## 第 1 步 · 哪个窗口能证明消息收到了？

| 窗口 | 承担的工作 | 第一次运行要看什么 |
| --- | --- | --- |
| A · Master | 用 `roscore` 启动 ROS 1 的核心服务。Master 帮节点登记并找到对方。 | 出现 `started core service [/rosout]`。 |
| B · 订阅与测速 | 订阅和显示收到的消息，也可以根据相邻消息的到达时间测频。 | 先显示正在等待，再出现具体的字段和值。 |
| C · 发布与查询 | 把消息发布到一个话题，或查询当前的节点、话题和类型。 | 能看到发出的内容。对照 B 的结果才能确认送达。 |

**原理**　一个运行中的 ROS 程序叫**节点**。**话题**是节点约定交换消息的名称，例如 `/minipi_lab/cmd_vel`。**消息类型**规定结构，这里是 `geometry_msgs/Twist`。可以把 A 当作登记处。B 和 C 使用同一个 Master，找到对方后直接交换消息。

**本步 AI 提示词**　给我一条 C 已发布但 B 没有收到的记录。请让我先判断手中的信息能证明什么，再说我应找哪个窗口补证据。

## 第 2 步 · 从六个字段读出一条速度请求

第一次直行的目标消息像这样。到「动手实操」发完第一条后，对照 B 的内容。

```text
linear:
  x: 0.05
  y: 0.0
  z: 0.0
angular:
  x: 0.0
  y: 0.0
  z: 0.0
```

`Twist` 装两组三维速度。`linear` 是**线速度**，单位 m/s。`angular` 是**角速度**，单位 rad/s。按本课机体坐标，+x 指向前方，+z 向上。从机器人上方往下看，绕 +z 的正转为逆时针，所以 `angular.z` 为正请求左转，为负请求右转。上面的唯一非零项 `linear.x` 表示沿前方请求以 0.05 m/s 移动。

如果把三项 `linear` 都置零，并把 `angular.z` 改成 `-0.12`，则是原地右转请求。到 `第 3 步` 用接收端核对方向。仿真终端、Python 练习和正式验收使用不同的教学话题，各自以页面给定的名称为准。

**本步 AI 提示词**　给我三个只有一个非零字段的 Twist，让我先推断方向和单位，再指出哪个字段表示转向。

<!-- practice -->
<!-- practice-console -->

## 第 3 步 · 发一条直行，再发一条右转

**输入位置**　用上面的「A、B、C 三终端演练」。按顺序执行每个代码块。左边的 A、B、C 是窗口标签，复制时只复制命令。

**① A 启动。**

```bash
roscore -p 11371
```

`-p 11371` 指定 Master 端口。A 应出现 `started core service [/rosout]`。保持 A 运行。

**② B 监听。**

```bash
rostopic echo /minipi_lab/cmd_vel
```

`rostopic echo` 将指定话题收到的消息显示在终端。此时显示正在等待。保持 B 监听。

**③ C 发布直行。**

```bash
rostopic pub -1 /minipi_lab/cmd_vel geometry_msgs/Twist '{linear: {x: 0.05, y: 0.0, z: 0.0}, angular: {x: 0.0, y: 0.0, z: 0.0}}'
```

`rostopic pub` 负责发布。`-1` 表示发一条，后面依次是话题、消息类型和数据。单引号将整份 YAML 数据作为一个参数。花括号内有两组字段，每组都有 x、y、z。B 此时应显示第 2 步的六字段消息。

**④ 保留 A、B。** 在 C 再发下面一条，对照 B。还可以点 C 的「单发直行」或「单发右转」复核。

```bash
rostopic pub -1 /minipi_lab/cmd_vel geometry_msgs/Twist '{linear: {x: 0.0, y: 0.0, z: 0.0}, angular: {x: 0.0, y: 0.0, z: -0.12}}'
```

**检查结果**　B 的 `linear.x` 由 `0.05` 变为 `0.0`，`angular.z` 由 `0.0` 变为 `-0.12`。想在 C 核对连接，可运行 `rostopic info /minipi_lab/cmd_vel`，显示类型及已登记的端点。单发结束后看到 `Publishers: None` 属于正常情况。

**本步 AI 提示词**　根据我发的两条消息帮我做一次口头测验，先请我找出直行和右转之间变化的两个字段，再请我指出核验位置。

## 第 4 步 · 测量频率，复现并修复一次收不到消息

**先测频。** 在 B 按「Ctrl+C」结束 `echo`，再运行下列命令。`hz` 会按订阅到达时间计算每秒消息数。只有一条消息时没有足够的数据算频率。

```bash
rostopic hz /minipi_lab/cmd_vel
```

1. 在 C 把「连续发送周期」选为 **100 ms**，点击「连续发布零速」，再点击底部的「观察 1 个模拟秒」。B 显示 `average rate: 10.000`。
2. 在 C 按「Ctrl+C」停发，改为 **200 ms**，再连续发布并观察 1 个模拟秒。B 显示 `average rate: 5.000`。用 `1000 ms ÷ 200 ms = 5` 验算。零速消息仍算一个到达样本。
3. 在 C 和 B 分别按「Ctrl+C」，然后让 B 重新运行 `rostopic echo /minipi_lab/cmd_vel`。A 继续运行。`Ctrl+C` 只结束所在窗口当前的命令。

**再排查。** 下面每次只改一项，恢复之后再试下一项。每次都重新点 C 的「单发直行」。

| 在哪里改 | 先看到的证据 | 怎样恢复 |
| --- | --- | --- |
| C 的「端口」改成 11372，A 留在 11371 | C 出现 `ERROR: Unable to communicate with master!`。 | 将 C 的端口改回 11371。 |
| 展开「故障对照 · 改错话题或消息类型」，将 C 的发布话题改为 `/minipi_lab/other` | C 发布了，但 B 显示「仍在等待匹配的 Twist」。 | 将 C 的话题改回 `/minipi_lab/cmd_vel`。 |
| 恢复话题后，将 C 的消息类型改为 `std_msgs/String` | B 仍在等待，下方提示先核对类型。 | 改回 `geometry_msgs/Twist`，再从 B 确认收到直行字段。 |

命令行也能设置 C 的 Master 地址。在 C 未运行连续发布时输入 `export ROS_MASTER_URI=http://127.0.0.1:11371`。`export` 把该变量交给同一终端之后启动的程序，`127.0.0.1` 指本机，`11371` 是 A 正在用的端口。

**检查结果**　能看出 A 的端口问题与 B 的等待信息分别指向哪一项，并在恢复后证明 B 收到的仍是正确的六字段消息。

**本步 AI 提示词**　请用“C 的 Master 报错”和“C 显示发布、B 仍在等待”分别出一道排错题。先让我选要核对的字段，再反馈。

## 第 5 步 · 让真正的 Noetic 订阅端收到右转请求

上方模拟器教你定位通信环节。下面的环境会运行你的 `rospy` 程序，由隔离容器里的独立订阅者按实际到达值评分。这里练 `/minipi_lab/practice_twist`，目标为前向 **0.04 m/s**、偏航 **−0.20 rad/s**、其余四项为零，并以 **约 10 Hz** 持续发送。这条消息请求边前进边右转。

<!-- practice-publisher -->

**输入位置**　「在 Noetic 实跑发布节点」的 `publish_twist.py` 编辑框已经填好示例。先点「运行发布节点」，读结果，然后一次只改一处。

```python
import rospy
from geometry_msgs.msg import Twist

rospy.init_node("practice_publisher", anonymous=True)
publisher = rospy.Publisher("/minipi_lab/practice_twist", Twist, queue_size=10)
message = Twist()
message.linear.x = 0.04
message.angular.z = 0.0
rate = rospy.Rate(5)
while not rospy.is_shutdown():
    publisher.publish(message)
    rate.sleep()
```

- `import rospy` 加载 ROS 1 的 Python 接口，`from geometry_msgs.msg import Twist` 取出消息类型。`init_node` 注册这个进程，`anonymous=True` 可让名字带唯一后缀。
- `Publisher` 建立指定话题和类型的发布者。`queue_size=10` 是等待发送的队列长度。`Twist()` 构造六项初值均为零的消息。接下来的两行给前向与偏航赋值。
- `Rate(5)` 设定每秒 5 次的目标节奏。`while not rospy.is_shutdown()` 表示 ROS 未请求关闭时继续。缩进里的 `publish` 发送一条数据，接着 `rate.sleep()` 等到下一个周期。

| 运行方式 | 在 Noetic 独立订阅端重点检查 |
| --- | --- |
| 保留原程序 | `angular.z` 收到 0.0，约 5 Hz，偏航和频率均待修正。 |
| 只把 `message.angular.z` 改为 `-0.20` | 偏航通过，频率仍约 5 Hz。 |
| 再把 `rospy.Rate(5)` 改为 `rospy.Rate(10)` | 偏航通过，接收频率进入 9–11 Hz。 |

**检查结果**　示例实测一次收到 31 帧，频率 10.00 Hz，覆盖 3.00 s，最大帧间隔 100 ms。再次运行的数值可能略有变化，以本次是否通过为准。解释为何只改偏航时频率应大致保持，并确认结果来自独立订阅端。若环境正忙，等本次结束后重试。

**本步 AI 提示词**　我改成了正确偏航，但接收频率仍为约 5 Hz。请让我在代码里先指出哪些东西决定内容、哪些决定周期，再问我修改后应如何验证。

<!-- review -->
## 第 6 步 · 独立发布 30 Hz，再用课包复查

**提交位置**　「提交与验收」的代码框。点「载入起步代码」、直接粘贴代码，或导入自己的 `.py` 文件。课包中的起步文件为 `starter/publish_twist.py`。

| 要核查的内容 | 正式要求 |
| --- | --- |
| 话题和类型 | `/minipi_lab/assessment_twist`，`geometry_msgs/Twist`。 |
| 线速度 | x、y、z 依次为 0.05、−0.02、0.03 m/s。 |
| 角速度 | x、y、z 依次为 0.10、−0.08、0.12 rad/s。 |
| 频率与连续性 | 目标 30 Hz，实际 27–33 Hz，覆盖至少 2.7 秒，相邻到达最大间隔 200 ms。 |

平台启动隔离 Master 并测你程序的接收结果。写好六个字段，启动后持续运行，等待订阅端采完约 3 秒。提交后按检查项修正。没有消息时先核对话题和程序入口，频率过低时查循环周期，单项速度不对时查对应字段和符号。

在「完整源码」选择并解包感知课包 1.0.8。在能看到 `lab.py` 的解包根目录打开 Linux 终端，输入：

```bash
python3 -B lab.py ros
```

Windows 可将 `python3` 换成 `py -3`。`-B` 禁止写入模块字节码缓存，`ros` 是课包里的项目名。离线程序打印前进、右转和零速三组样例。若要在有 Noetic 的 Linux 教室复现真实通信，按课包 `guide/ros1.md` 启动独立练习环境，并用 `examples/ros/listen_velocity.py` 核对接收。保存班内复做用的程序、B 的实收字段和一次故障恢复记录。

**本步 AI 提示词**　我的程序声称以 30 Hz 发送。请让我用订阅日志的字段、覆盖时间和最大间隔证明通过条件，先别给我整份代码。

[课程参考 · ROS 1 入门](https://github.com/ghbagt/minipi-guide/blob/2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8/docs/03-ros1.md)

