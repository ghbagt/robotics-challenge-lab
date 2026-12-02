# Mini Pi+ 绕桩历史日志实验

从 `2026-05-31` 的绕桩归档复算视觉距离和转向确认，再检查控制程序从开局到停止的事件顺序。课程在普通电脑离线运行，使用 Python 3.11 以上版本和标准库。

| 关卡 | 入口 | 内容 |
| --- | --- | --- |
| 绕桩 · 标线、障碍与转向 | [准备讲义](guide/slalom-prepare.md) | 48 个相机距离样本、三次确认窗与单变量对照 |
| 绕桩实训视频验收 | [视频核对讲义](guide/slalom-video.md) | 18 个事件和停止记录、失败示例、实机证据要求 |

Windows 解压 ZIP 后，在包含 `lab.py` 的目录打开 PowerShell。

```powershell
py -3 -B lab.py slalom-prepare
py -3 -B lab.py slalom-video
py -3 -B -m unittest -v
```

macOS 或 Linux 对应使用 `python3 -B`。两关的参考输出见 [expected.json](fixtures/expected.json)，原件与投影摘要见 [provenance.json](fixtures/archive/provenance.json)。数据来源的详细说明和重新提取方法见 [来源与边界](guide/sources.md)。真机复测 ZIP 中另附工位手册、现场记录模板和原件摘要工具。
