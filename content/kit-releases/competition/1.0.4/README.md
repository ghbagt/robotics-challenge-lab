# 仿人短跑 · 从白线观测到录像验收

在 [赛前准备](guide/sprint-prepare.md) 练习识别赛道并计算帧时间，在 [实跑录像复盘](guide/sprint-video.md) 区分反光、稳定候选和人工越线标注。课程使用 13 张程序生成的 PNG。两关示例可在普通电脑离线完成。现场流程和原件登记见工位包的 `hardware/README.md`。

## 先运行示例

需要 Python 3.11 或 3.12。Windows 在项目目录运行以下命令，macOS、Linux 可把 `py -3` 换成 `python3`。

```powershell
py -3 -B lab.py sprint-prepare
py -3 -B lab.py sprint-prepare --input fixtures/timing.json
py -3 -B lab.py sprint-video
py -3 -B lab.py sprint-video --input fixtures/interrupted-trace.json
py -3 -B -m unittest -v
```

计时输入得到 75 帧、3.0 秒。标准录像样例有三个连续的候选，窗口在第 17 帧出现。替换第 16 帧后，窗口消失，人工标注和时间仍保留。输出参考见 `fixtures/expected.json`。

## 从图片复算

可选的 OpenCV 环境使用二进制轮子。先确认 Python 版本和 CPU 平台提供相应轮子。

```powershell
py -3 -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements-vision.lock
.venv/Scripts/python.exe -B lane.py fixtures/vision/frames/left.png
.venv/Scripts/python.exe -B build_fixture.py --check --benchmark
.venv/Scripts/python.exe -B -m unittest -v
```

`lane.py` 只读取本地图片，输出检测 JSON。计时诊断只测当前电脑里的图像分析调用，包含三次预热、30 个样本及中位数。采集、通信、运控、机器人速度和比赛成绩需要独立测量。

| 文件 | 用途 |
| --- | --- |
| `lane.py` | HSV/Lab 白线掩膜、扫描行、单边估计、反光和终点候选 |
| `lab.py` | 恒定帧率计算、图片摘要核对与时序复盘 |
| `build_fixture.py` | 生成合成路面、得到对应检测记录、CPU 诊断 |
| `fixtures/vision/` | 13 张样本图片、检测输出及图片摘要 |
| `fixtures/*.json` | 输入样例、对照输出和来源索引 |
| `test_lab.py` | 自动核对主例、误检、边界值、陈旧帧和原件绑定 |
| `guide/sources.md` | 来源、历史技术差异和使用范围 |
