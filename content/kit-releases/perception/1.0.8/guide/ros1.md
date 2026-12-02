# ROS 1 Noetic · 从另一个终端收到 Twist

在装有 ROS 1 Noetic 的 Linux 或课堂小派终端进行。A、B、C 位于同一台机器，用独立的回环 Master 和练习话题。全程观察软件消息，保持电机、相机和厂商运控关闭。完成后应能根据接收记录回答：谁发的、哪种类型、用了什么单位、数值是多少。

## 第 1 步 · 读懂两个节点怎样通信

先查安装目录与当前 shell 环境。`ls` 的结果有 `noetic` 才表示此机可做本实验。Foxy、Humble 属于 ROS 2。同装两版时另开干净 Bash 加载 Noetic。`printf` 里的 `%s` 依次代入两个变量，`\n` 换行。刚打开的 shell 有可能还没有设置这两个变量。

```bash
ls /opt/ros
printf 'ROS_VERSION=%s  ROS_DISTRO=%s\n' "$ROS_VERSION" "$ROS_DISTRO"
```

```text
                       A · Master（注册、发现）
                      ↗                         ↖
C · 发布节点 ───────── /minipi_lab/cmd_vel ─────────→ B · 订阅节点
                       geometry_msgs/Twist
```

| 名词 | 在练习中的作用 |
| --- | --- |
| 节点 node | 正在运行的程序实例。同一脚本可以启动多个独立节点。 |
| 话题 topic | 有名字的持续数据流。本实验使用 `/minipi_lab/cmd_vel`。 |
| 消息类型 message type | 确定字段的结构，例如 `geometry_msgs/Twist` 规定速度的两个三维向量。 |
| 发布与订阅 publish / subscribe | C 发，B 听。同一个话题可以连接多个订阅者。 |
| Master | 管理名称注册和查找。完成发现后，数据直接从 C 传给 B。 |
| 包 package 与工作区 workspace | 包组织代码、资源和依赖，工作区容纳多个包。`source …/setup.bash` 将搜索路径带进当前 shell。 |

**自查**　在图上分别指出负责注册、发消息、收消息的三个窗口，并在安装目录中找到 Noetic。

**AI 追问**　请按注册、发现、传输三个时刻逐次提问，等我判断哪两端直接交换 Twist。

## 第 2 步 · 配好三个窗口的 Noetic 环境

在 Windows 可开三个 PowerShell 标签页，分别 SSH 到同一台课堂 Linux 机器。按 [第 01 章 SSH 与 Linux](https://github.com/ghbagt/minipi-guide/blob/main/docs/01-ssh-linux.md) 准备自己的课程目录，例如 `/home/liwei/mini_pi_course`。在每个连接中输入第一条命令，等提示出现后键入自己目录的绝对路径，再继续逐行执行。

```bash
read -r -p '课程目录的绝对路径：' LAB
```

```bash
cd -- "$LAB/minipi-guide" && pwd -P
source examples/ros/lab_env.bash
printf '%s %s %s\n' "$ROS_VERSION" "$ROS_DISTRO" "$ROS_MASTER_URI"
command -v roscore
```

- `LAB` 在三个 shell 中分别设置。`cd --` 结束选项解析，`&&` 会在切换成功后执行 `pwd -P`。用打印的物理路径核对位置。
- `source` 在当前 Bash 生效。环境脚本检查可写课程目录，将日志与缓存放在 `$LAB/ros-home`，加载 Noetic，并将节点地址及 Master 绑定到回环。解压站内源码时，设置 `LAB` 为自己的可写课程目录，然后在解压后含有 `examples` 的工程根目录运行 `source`。
- 如果当前环境显示 ROS 2，先运行下面的干净 Bash 命令，再从 `read` 开始。若 11371 已被其他小组占用，三窗均在 `source` 前执行 `export MINIPI_LAB_PORT=11372`（使用小组约定的空闲端口）。

```bash
env -i HOME="$HOME" USER="$USER" TERM="$TERM" PATH=/usr/local/bin:/usr/bin:/bin bash --noprofile --norc
```

**预期结果**　A、B、C 都应返回相同的版本和地址，且都能找到 `roscore`。

```text
1 noetic http://127.0.0.1:11371
/opt/ros/noetic/bin/roscore
```

**AI 追问**　A 找到 `roscore`，B 却报找不到命令。我应该分别用哪三条查询检查安装目录、当前环境和搜索路径？

## 第 3 步 · 启动 Master，查询节点、参数与服务

在 A 启动核心服务，保持窗口运行。`-p` 给出端口，`${变量:-默认值}` 在变量没设或为空时取默认。看到 `/rosout` 启动通知即可换到其他窗口。

```bash
roscore -p "${MINIPI_LAB_PORT:-11371}"
```

在 C 运行三种查询。若结果出现厂商运控节点，先检查当前连接的是哪个 Master。

```bash
rosnode list
rosparam get /rosdistro
rosservice list | head -n 6
```

| 查询 | 预期观察 |
| --- | --- |
| `rosnode list` | 显示注册节点，通常先见到日志节点 `/rosout`。 |
| `rosparam get /rosdistro` | 读到 `noetic`。参数适合版本与低频配置。 |
| `rosservice list` | 服务名称对应请求和响应。管道把结果交给 `head`，截取前六行。持续速度更新走话题。 |

**AI 追问**　保存控制频率、读一次当前状态、连续接收速度分别适合参数、服务还是话题？问完再让我解释。

## 第 4 步 · 观察直行和右转两条 Twist

先在 C 查字段定义。`geometry_msgs` 是包，`Twist` 是类型。`linear` 和 `angular` 都是 `Vector3`，各有三个 `float64` 分量 `x`、`y`、`z`。机体坐标 +x 向前、+y 向左、+z 向上。从上向下看，绕 +z 的正转为逆时针。线速度用 m/s，角速度用 rad/s。

```bash
rosmsg show geometry_msgs/Twist
```

在 B 打开持续监听。第一次发布前可能出现尚无发布者的警告，让 B 继续等。

```bash
rostopic echo /minipi_lab/cmd_vel
```

在 C 发一条 `linear.x=0.05` 的 Twist。`-1` 表示单发，话题和类型在前，后面整段 YAML 用引号包成一个参数。发送后发布者会短暂等待再退出。

```bash
rostopic pub -1 /minipi_lab/cmd_vel geometry_msgs/Twist '{linear: {x: 0.05, y: 0.0, z: 0.0}, angular: {x: 0.0, y: 0.0, z: 0.0}}'
```

以下是 B 的样例。再把 `linear.x` 改为 `0.0`，`angular.z` 改为 `-0.12`，其余保持零，重新发布。第二次应只出现一项负值，表示顺时针偏航请求。

```text
linear:
  x: 0.05
  y: 0.0
  z: 0.0
angular:
  x: 0.0
  y: 0.0
  z: 0.0
---
```

**AI 追问**　给我两条 Twist，让我从非零字段预测直行、原地右转或弧线，并说出接收端能证明的现象。

## 第 5 步 · 看发布者、订阅者和实测频率

在 B 按 Ctrl+C 停掉 echo。C 用 `-r 10` 按目标每秒十条发布零值，保持 C 在线。在 B 逐条查话题名、类型和连接关系，最后用 `hz` 等待多帧并观察 `average rate`。

```bash
rostopic pub -r 10 /minipi_lab/cmd_vel geometry_msgs/Twist '{linear: {x: 0.0, y: 0.0, z: 0.0}, angular: {x: 0.0, y: 0.0, z: 0.0}}'
```

```bash
rostopic list
rostopic type /minipi_lab/cmd_vel
rostopic info /minipi_lab/cmd_vel
rostopic hz /minipi_lab/cmd_vel
```

`info` 显示发布和订阅端。临时节点带有各机生成的后缀。`hz` 从到达间隔估算频率，数值应接近 10 Hz。B 按 Ctrl+C 结束测速，C 此时继续发送供下一步使用。

**AI 追问**　类型显示正确，测速却一直没有数据。请逐步让我核对 Master、在线发布端、话题名和等待样本时间。

## 第 6 步 · 用 Python 订阅并打印速度

在 B 运行完整源码中的监听器。`rospy` 提供 ROS 1 客户端，`geometry_msgs.msg.Twist` 是消息类型。

```bash
python3 examples/ros/listen_velocity.py
```

```python
def report_twist(twist):
    forward = twist.linear.x
    yaw = twist.angular.z
    print(f'vx={forward:+.2f} m/s   wz={yaw:+.2f} rad/s', flush=True)
```

`rospy.init_node` 注册节点，`anonymous=True` 自动加唯一后缀。`rospy.Subscriber` 指定话题、类型、回调和长度 10 的缓冲队列。回调每收到一条就取出嵌套字段。`+.2f` 显示正负号和两位小数，`flush=True` 即时刷新 stdout。`rospy.spin()` 持续等待。

**预期结果**　先看到 `vx=+0.00 m/s   wz=+0.00 rad/s`。在 C 按 Ctrl+C 停止连续发布，改用第 4 步的单次直行指令，B 应看到 `vx=+0.05 m/s   wz=+0.00 rad/s`。结束时在 B、A 分别按 Ctrl+C 退出监听器和 Master。

**AI 追问**　请只告诉我回调收到 Twist，让我先写字段访问和格式化，再逐行检查。

## 原教程与配套资料

- [Mini Pi+ 原教程 · 03 ROS 1 入门](https://github.com/ghbagt/minipi-guide/blob/main/docs/03-ros1.md)
- [原环境文件 lab_env.bash](https://github.com/ghbagt/minipi-guide/blob/main/examples/ros/lab_env.bash) · [原完整订阅器 listen_velocity.py](https://github.com/ghbagt/minipi-guide/blob/main/examples/ros/listen_velocity.py)
- [ROS 1 Twist 消息定义](https://github.com/ros/common_msgs/blob/noetic-devel/geometry_msgs/msg/Twist.msg) · [REP 103 坐标和单位](https://www.ros.org/reps/rep-0103.html)
- [返回 Mini Pi+ 学习路线](https://github.com/ghbagt/minipi-guide/blob/main/README.md) · [下一章 颜色和球场线](https://github.com/ghbagt/minipi-guide/blob/main/docs/04-classical-vision.md) · [第 06 章 小派运动接口](https://github.com/ghbagt/minipi-guide/blob/main/docs/06-minipi-motion.md)
