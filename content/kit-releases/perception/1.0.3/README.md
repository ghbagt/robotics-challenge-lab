# ROS 节点、话题与 Twist · 双进程桌面实验

你将开两个独立进程，把两个速度样本和一帧全零发给订阅者。然后从收包证据判断为什么发送方显示已写入，接收方仍有可能没有确认停止。

## 五分钟开始

1. 下载课包并全部解压。打开课包目录，再从这里打开终端。
2. Windows 用 `py -3 --version` 检查 Python。macOS 或 Linux 用 `python3 --version`。主实验需要 Python 3.10 或更新版本和标准库。
3. Windows 执行以下命令。macOS 或 Linux 将每条最前面的 `py -3` 换成 `python3`。

```powershell
py -3 -B lab.py ros
py -3 -B lab.py ros --export first-receipt
py -3 -B lab.py ros --verify first-receipt
py -3 -B -m unittest -v
```

收到 3 条消息且末帧全零时，显示 `passed: true` 和 `reason: zero_received`。主实验真实使用两个本机 TCP 进程收发 JSON，演示话题和消息结构。两个进程只能使用本机回环接口。

## 文件与进阶

| 入口 | 读什么 |
| --- | --- |
| [逐步讲义](guide/ros.md) | 了解话题、坐标轴、真实回环、异常和证据 |
| [原理图](figures/twist-flow.svg) | 收发关系与三类停止证据 |
| [lab.py](lab.py) | 启动进程、复算和导出证据 |
| [transport.py](transport.py) | 发布端、订阅端、回环端口和报文 |
| [twist.py](twist.py) | 六个轴字段、课堂范围与接收判据 |
| [独立练习](starter/README.md) | 逐项修正话题和最后一帧时刻 |
| [ROS 2 Humble 扩展](guide/native-ros2.md) | 有 ROS 的电脑用原生消息、节点和命令观察 |
| [test_lab.py](test_lab.py) | 进程、超时、异常报文、复查与运行边界 |

课堂默认入口已在当前可用的 Windows 与 Ubuntu 环境复现，软件版本见讲义。原生 ROS 2 Humble 扩展提供完整源码和步骤，需在已经安装对应版本的课堂电脑核验。网站已有的情境题继续作为本关通关入口。课包只操作本机模拟/教学话题，实训使用各机型已审核的实操课程。
