# 点球 · 紫球识别与白线稳定复盘

根据 TonyPi 点球资料中的 HSV、轮廓和对正条件制作一套可重复的图像练习。课程提供 12 张程序生成的 320 × 240 教学图、图片级识别程序和时序核对程序。实机运动、比赛计分和工位放行由现场另行确认。

| 关卡 | 实验 |
| --- | --- |
| [点球准备](guide/penalty-prepare.md) | 从原图提取紫球和竖直白线，对照侧向误差、误检和裁剪 |
| [点球录像验收](guide/penalty-video.md) | 比较连贯帧、断线、过期和末端停车记录 |

Windows 在含 `lab.py` 的解压目录打开终端，使用 Python 3.11 以上版本。

```powershell
py -3 -B lab.py penalty-prepare
py -3 -B lab.py penalty-video
py -3 -B -m unittest -v
```

macOS 或 Linux 使用 `python3 -B`。这一步读取随包检测结果，Python 标准库即可运行。

从原图复算时创建独立环境。以下为课程已复现的 Windows Python 3.12 配置。

```powershell
py -3.12 -m venv .vision-venv
.\.vision-venv\Scripts\python.exe -m pip install -r requirements-vision.lock
.\.vision-venv\Scripts\python.exe -B vision.py ball fixtures/vision/frames/left-ball.png --preview left-review.png
.\.vision-venv\Scripts\python.exe -B -m unittest -v
```

Linux 或 macOS 用 `python3.12 -m venv .vision-venv` 创建环境，后续使用 `./.vision-venv/bin/python`。图像生成参数、原始资料摘要及复现方式见 [来源和证据边界](guide/sources.md)。
