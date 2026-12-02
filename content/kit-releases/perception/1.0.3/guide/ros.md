# 让订阅端实际收到停止帧

## 任务与输入输出

节点是执行一项任务的程序。话题是有名字的一类消息流。发布者将消息发到话题，订阅者观察同一话题并按消息类型解码。一个 ROS 进程也可容纳多个节点，本课特意用两个进程，方便你分别检查发送端和接收端。

- 输入在 `fixtures/baseline.json`。它定义固定话题 `/course_lab/twist_preview` 与 3 组速度。前两组有线速度和角速度，第三组是零。
- `geometry_msgs/msg/Twist` 的标准字段只有两组向量 `linear`、`angular`，每组分别有 `x`、`y`、`z`。课堂 JSON 报文外层另外带 `seq`、`t_ms`、`topic`、`type`，便于确定性复盘。
- 在 ROS 推荐的机身轴约定中，`x` 向前、`y` 向左、`z` 向上。线速度单位是 m/s，角速度单位是 rad/s。正 `angular.z` 按右手定则绕 `z` 轴转向。
- 订阅者先记录自己实际收到的报文。回放器逐条检查题设、重建模拟器状态，再输出每帧证据和最终原因。

![两进程教学线路，话题从发布端流向订阅端，最后一帧 [0,0] 与本地停止状态分别核验。](../figures/twist-flow.svg)

图 1 为本课自绘。字段和坐标约定分别来自 ROS 官方消息和 REP‑103。

## 第一次操作

在解包目录运行下列命令。已存在同名输出目录时给新目录命名。Windows 用 `py -3`，macOS 或 Linux 用 `python3`。

```powershell
py -3 -B lab.py ros --export baseline-receipt --require-pass
py -3 -B lab.py ros --verify baseline-receipt --require-pass
py -3 -B -m unittest -v
```

`lab.py` 启动订阅进程，等本机监听就绪，再启动发布进程。订阅进程把实际收到的报文写为 `capture.json`。`receipt.json` 是另一步解析得到的事件和结论。三帧按样例逻辑时刻 0、100、200 ms 记录，帮你识别节拍，网络程序本身没有等待这三个时刻再发送。

## 拆成两个终端

1. 在同一个解包目录打开两个终端。第一个负责订阅，第二个负责发布。
2. 先在终端 A 执行第一行，见到 `Subscriber ready` 后，在 60 秒内执行终端 B 的命令。订阅进程会打印收到的报文数。

```powershell
py -3 -B transport.py listen --session demo-session.json --capture demo-capture.json --timeout 60
```

```powershell
py -3 -B transport.py publish --session demo-session.json --input fixtures/baseline.json
py -3 -B lab.py ros --inspect demo-capture.json --export manual-receipt
```

3. 打开 `manual-receipt/capture.json`，核对每条消息的序号、时间、主题和字段。打开 `receipt.json`，找最后一个 `zero_received` 和 `simulator_halt`。
4. 对照终端。发布端的 3 指写入本机连接的次数，订阅端的 3 指观察到的报文数。最终还要检查其中 3 帧是否都被正确话题接受、末帧是否六项都为零。
5. `demo-session.json` 仅用于本次会合。重开实验时改用新会合文件和新输出名，现有原件保留。按 Ctrl+C 可结束等待中的进程。

## 逐条观察错误

隔离开三次实验，每次只替换输入文件，保持解释器、程序与判据一致。再用相同的命令执行 `--verify` 重放同目录。

```powershell
py -3 -B lab.py ros --input fixtures/missing-stop.json --export missing-receipt
py -3 -B lab.py ros --input fixtures/wrong-topic.json --export wrong-topic-receipt
py -3 -B lab.py ros --input fixtures/late-stop.json --export late-receipt
```

| 输入 | 观察到的报文 | 接受帧数 | 是否接受全零 | 最终原因 |
| --- | --- | --- | --- | --- |
| baseline.json | 3 | 3 | 是 | zero_received |
| missing-stop.json | 2 | 2 | 否 | missing_stop |
| wrong-topic.json | 3 | 0 | 否 | no_matching_topic |
| late-stop.json | 3 | 2 | 否 | watchdog_gap |

课堂规则允许线速度绝对值不超过 0.20 m/s、角速度绝对值不超过 0.80 rad/s，其他四项必须为零。逻辑看门狗允许相邻接受帧间隔 250 ms。最后一个用例把最后一帧改成 351 ms，与上一帧 100 ms 相差 251 ms，模拟器先清零并拒收该帧。还存在真实回环连接上的读取等待上限，连接打开后最多给 2 秒收齐课堂报文，故障原因是 `idle_timeout`。这两个时钟用于不同实验判断。

`received_zero` 来自合法全零消息。任何故障也会让教学模拟器清零，但其 `simulator_zeroed` 只表示本地模拟停止。向真实设备发指令、反馈其实际停稳和设备急停的验证，按各机型工位要求执行。

## 看懂完整源程序

1. 在 [twist.py](../twist.py) 的 `sample_twist` 看 `linear.x` 和 `angular.z` 怎样进入六个分量。再跟到 `normalized` 看有限数字、零值与课堂边界。
2. 在 [transport.py](../transport.py) 找 `listen`、`publish`。订阅者只监听 `127.0.0.1`，由系统分配端口。发布者用同一会合文件选择端口。每个 JSON 后的换行是本课帧边界。
3. 在 `twist.py:inspect` 逐条跟踪顺序、类型、时刻和接受状态。最末会记录 `simulator_halt`。观察错误时把首个拒收位置和终态分开查。
4. 在 [lab.py](../lab.py) 看如何启动进程、保存原件并重放。导出时包含源码摘要和 `files.sha256`；校验程序对照冻结的接收数据和完整文件。自己修改验证源码后请使用单独目录和版本。
5. 完成 [独立练习](../starter/README.md)，带着首次失败、修正后的两份结果及自己的解释，再做网站的情境题。

## 排查

- “找不到 Python 或 lab.py”。使用 `py -3 --version` 和 `Get-ChildItem` 核对解释器和当前目录，Linux 用 `python3 --version` 和 `ls`。
- “没有连接”或 `accept_timeout`。确认终端 A 等待期间再启动终端 B，路径指向同一个新会合文件。
- “找不到 ROS”。主实验只需要 Python。可在另一个已配置 Humble 的教学环境做 [原生扩展](native-ros2.md)。
- “证据不同”。先核对来源是否是同一次捕获、文件有没有被重存、运行源码是否是原版本，再查看首个异常事件。

## 来源

- [ROS 2 Humble 话题官方教程源文件](https://github.com/ros2/ros2_documentation/blob/humble/source/Tutorials/Beginner-CLI-Tools/Understanding-ROS2-Topics/Understanding-ROS2-Topics.rst)
- [geometry_msgs Twist 定义](https://github.com/ros2/common_interfaces/blob/humble/geometry_msgs/msg/Twist.msg)
- [REP‑103 标准单位和坐标约定](https://github.com/ros-infrastructure/rep/blob/master/rep-0103.rst)
- [小派入门教程 ROS 1](https://github.com/ghbagt/minipi-guide/blob/main/docs/03-ros1.md)，用于后续区分 ROS 1 与 ROS 2 的机型资料。

主实验实际运行环境为 Windows x86_64 Python 3.12.10 和 Ubuntu 24.04 WSL Python 3.12.3。原生 Humble 的运行前置与核验方式见扩展讲义。
