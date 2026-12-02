# Mini Pi+ · 第一条 Twist 与停车

## 目标、输入输出与原理

先在普通电脑算出超时前后的速度请求，再在独立 Noetic 图中验证前向、转向和末尾全零序列。`Twist` 有两组三轴向量，本实验只改变 `linear.x`（前向，m/s）或 `angular.z`（偏航，rad/s）。用消息记录证明两个字段的变化，再把台架上的运动和停稳另记为现场观察。

```text
离线 JSON 输入 ──> watchdog ──> 帧是否过期 + 速度输出
                     │
已过截止时刻 ──────────┴──────────> 两个字段归零

本机终端 C：短时发布者 ── /minipi_lab/cmd_vel ──> 本机终端 B：监听与 JSONL
                         ↑
              本机终端 A：127.0.0.1:11371
```

- `now_s - last_update_s >= timeout_s` 时拒绝旧速度请求。`timeout_s` 是桌面练习参数，实际机器的看门狗由当批固件和工位配置决定。
- `first_twist.py` 用 `plan` 产生 8 帧运动请求和 10 帧全零请求，两帧发送目标间隔 0.1 秒。`play` 用 `try/finally` 在正常完成或常规 Ctrl+C 后进入全零序列。
- `ros_course.py` 核对 ROS 版本、专用回环 Master、消息类型及唯一监听节点。`listen_velocity.py` 记录相对时间、前向和偏航两个字段。

## 一、普通电脑独立练习

在工程目录运行 `py -3 -B lab.py minipi-motion`（macOS 或 Linux 为 `python3 -B lab.py minipi-motion`）。预期是两个速度为 0 且 `stale` 为 `true`。复制 `fixtures/minipi-motion.json` 为 `my-watchdog.json`，保持样例原件，修改 `now_s` 为 `0.74` 和 `0.76`，各跑一次。

```powershell
py -3 -B lab.py minipi-motion --input my-watchdog.json
py -3 -B first_twist.py --motion forward
py -3 -B first_twist.py --motion turn
```

在 `0.74` 秒时应保留请求 `0.05 m/s` 与 `-0.12 rad/s`。在 `0.76` 秒时应归零。比较两个 `first_twist.py` 预览，让一项运动输入变化时另一项保持零。进入平台「提交与验收」后按题目中的输入提交。

## 二、准备三个 Noetic 终端

使用课程 Ubuntu 20.04 的 ROS 1 Noetic 镜像和系统 Python 3.8。先断开练习机与机器人控制网络，确认没有桥接节点。开启三个新的 Bash 窗口，均进入同一个解包目录，从 A → B → C 启动。找不到 `/opt/ros/noetic/setup.bash` 时请切换到课程镜像，也可在本机先完成第一部分。

使用 `source ./course_env.sh` 载入课程 Master 和本机回环地址。每只终端运行 `echo "$ROS_MASTER_URI"` 都应看到 `http://127.0.0.1:11371`。该脚本把 ROS 日志留在解包目录的 `ros-course-state/log/`。

### A · 启动 ROS Master

```bash
source ./course_env.sh
roscore -p 11371
```

等待 A 打印 Master 地址和 `/rosout` 已启动，保持窗口开启。端口被占时请关闭自己之前打开的课程 Master，或由助教检查现有进程。

### B · 启动监听并保存接收日志

```bash
source ./course_env.sh
mkdir -p evidence
python3 -B listen_velocity.py | tee evidence/twist-forward.jsonl
```

看到本机监听提示后保持窗口开启。此时没有 JSON 数据也属正常，等 C 发送。练习转向时按 Ctrl+C 关闭 B，再用同一命令重启，把文件名改成 `evidence/twist-turn.jsonl`。

### C · 按相同 Master 执行

```bash
source ./course_env.sh
python3 -B first_twist.py --motion forward --run-local
```

B 看到 `linear_x=0.05`、`angular_z=0`，随后两项为零。新建转向日志并恢复监听后，在 C 运行 `python3 -B first_twist.py --motion turn --run-local`，观察 `linear_x=0`、`angular_z=0.12`，然后检查全零。观察一条有效的非零记录是否出现在全零之前，以实际接收日志为准。C 发送阶段可普通按一次 Ctrl+C，核对 B 的收尾记录。保存结果后先关 B，再关闭 A。

## 排查与交付

| 现象 | 先检查 |
| --- | --- |
| C 报课程 ROS 环境不符 | 核对 A/B/C 的 `ROS_VERSION`、`ROS_DISTRO` 和 `ROS_MASTER_URI`，每只都载入同一套课程环境 |
| C 无法连接唯一监听 | A 是否继续运行，B 是否打印监听提示，是否有上一次未退出的发布者或其他订阅节点 |
| 找不到 `rospy` | 课程镜像中的系统 `python3` 和 Noetic 环境脚本，退出此前的虚拟环境后重试 |
| B 未收到日志末尾全零 | 保留实际日志和错误，重做前检查 B 是否仍开启，记录普通中断和终止方式 |

交付两段课程 JSONL、使用的 ROS 环境和你解释的一个超时边界。现场按实验室审批的原厂流程操作，实机包内的 `hardware/README.md` 提供预检与登记步骤。参考 [小派教程固定提交](https://github.com/ghbagt/minipi-guide/blob/2dc469a5f22b55d5a193621ebd8ef74b6e64c1b8/docs/06-minipi-motion.md)。
