# 入门课 · 看清运动消息和归零证据

在一台电脑上完成四次观察。Python 主程序启动两个只使用 127.0.0.1 的课堂进程。订阅端保存收到的 JSON 报文，程序重放这些报文，区分收到全零、连接后缺少全零、错话题和完全没有发布端。实验不启动 ROS 组件或设备。

## 第一次运行

1. 解压 ZIP，在能看见 `lab.py` 的目录打开终端。
2. Windows 检查 `py -3 --version`；Linux 或 macOS 检查 `python3 --version`。使用 Python 3.10 或更新版本，无需安装第三方库。
3. 运行下面的三行。输出目录应是新名字，已有目录不会被覆盖。

```powershell
py -3 -B lab.py rookie-message --export normal-receipt --require-pass
py -3 -B lab.py rookie-message --input fixtures/spin-without-zero.json --export missing-zero-receipt
py -3 -B lab.py rookie-message --without-publisher --export no-sender-receipt
```

在 Linux 或 macOS 将行首 `py -3` 换成 `python3`。看 [逐步讲义](guide/rookie-message.md) 读每一项字段。运行 `py -3 -B -m unittest -v` 可复核完整回归。

## 学习文件

- `fixtures/spin-then-zero.json` 与 `fixtures/spin-without-zero.json` 只有是否包含最后全零的区别。
- `fixtures/wrong-topic.json` 保留同样两条速度，只改话题。
- `lab.py` 负责实际启动进程、导出捕获和重放。 `transport.py` 负责本机收发。 `twist.py` 负责检查话题、类型与六分量。
- `starter/` 提供自己改值、预测和解释的作业起步数据。打开[独立实验](starter/README.md)。
- 进阶课「ROS 节点、话题与 Twist」提供更多时序证据和原生 Humble 扩展。实际 ROS 1 或 ROS 2 环境按对应机型资料选择。
