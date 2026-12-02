# 具身智能任务 · 感知、任务回执与失败恢复

适用关卡为 [具身任务](guide/embodied-task.md) 和 [录像验收](guide/embodied-video.md)。学生从载入一张图片和获取像素坐标开始，再按同一时基核对分阶段任务。ROSpider 与 SpiderPi 的控制入口、传感器和运行环境应按各自机型确认。

## 一台电脑即可重放

基础回放使用 Python 3.11+ 标准库。macOS 或 Linux 用 `python3` 代替 Windows 命令中的 `py -3`。

```powershell
py -3 -B lab.py embodied-task
py -3 -B lab.py embodied-video
py -3 -B lab.py embodied-video --input fixtures/rospider-recovery.json
py -3 -B -m unittest -v
```

两条基线分别完成 SpiderPi 的三个课堂检查段和 ROSpider 的四个课堂检查段。丢失确认与动作完成的样例会在停止后返回 `failed`，并列出超时和迟到回执。生成过程和标注说明见 [来源](guide/sources.md)。

## 用 OpenCV 从图样复算

需要有相应二进制轮子的 Python 3.11 或 3.12 环境。

```powershell
py -3 -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements-vision.lock
.venv/Scripts/python.exe -B vision.py fixtures/vision/frames/blue.png
.venv/Scripts/python.exe -B build_fixtures.py --check
.venv/Scripts/python.exe -B -m unittest -v
```

预期从蓝色四边形得到中心 `[86, 106]`、范围 `[64, 95, 45, 23]`、面积 `968 px²`。所有附图为程序合成。真实做法和来源分别说明如下。

| 文件 | 用途 |
| --- | --- |
| `vision.py` | LAB 掩膜、形态学去噪、轮廓、形状和歧义输出 |
| `replay.py` | 读取同一运行 ID 的分阶段事件、守住新鲜度与独立回执 |
| `lab.py` | 检查原始样图 SHA‑256，运行测量或时序案例 |
| `build_fixtures.py` | 重建合成 PNG、提取观测并检查时间轴 |
| `starter/` | 独立完成的观测资格判定 |
| `fixtures/` | 源文件摘要、图样、成功和失败的回放、标准输出 |
| `test_lab.py` | 覆盖检测歧义、250 ms 边界、迟到回执、失败与恢复 |
| `hardware/` | 工位版中的两个机型、实测视频和原件绑定模板 |
