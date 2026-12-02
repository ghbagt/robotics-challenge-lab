# TonyPi Pro 动作组与 LAB 阈值检查

本关包含桌面练习和预约工位练习。课堂实例使用 Python 3.11 或更新版本的标准库。

1. 解压 ZIP，在能看到 `lab.py` 和 `fixtures` 的目录打开终端。
2. 阅读[逐关讲义](guide/tonypi-actions.md)，按顺序运行命令并核对样例输出。
3. 从 ZIP 按文件阅读完整源码。用于现场照片的功能需要工位镜像附带的 OpenCV。
4. 预约后按现场手册核对资产、板卡、系统、厂商程序与授权动作。复测记录需要工位人员确认。

Windows 可将命令开头的 `python3` 换成 `py -3`。

```text
python3 -B lab.py tonypi-actions
python3 -B action_preview.py --fixture fixtures/action-rows.example.json --limits fixtures/action-limits.example.json
python3 -B vision_preview.py --fixture fixtures/lab-pixels.example.json
python3 -B preflight.py --fixture fixtures/station.example.json
python3 -B -m unittest -v
```

桌面夹具带演练标识。真机候选包的实机状态取决于平台上一致的包摘要、资产编号和现场证据。
