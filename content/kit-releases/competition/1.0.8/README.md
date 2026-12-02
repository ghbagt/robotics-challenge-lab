# 仿人短跑 · 白线观测与逐帧计时

本课使用普通电脑练习。先从已提供的图像观测读取边界方向，再用真实编码的课堂 APNG 学习不等间隔的呈现时间。所有画面均由课程程序生成。到场后另用经授权的原始录像与当期赛项判据核对。

```powershell
py -3 -B lab.py sprint-prepare
py -3 -B lab.py sprint-prepare --input fixtures/timing.json
py -3 -B frame_clock.py --start 1 --finish 5
py -3 -B -m unittest -v
```

需要 Python 3.11 或更新版本。macOS/Linux 使用 `python3`。详见 [赛前准备讲义](guide/sprint-prepare.md)。图像识别分支仍可按 `requirements-vision.lock` 安装可选的 OpenCV 依赖。现场指引为 `hardware/README.md`，仅随经授权的工位 ZIP 提供。

| 文件 | 用途 |
| --- | --- |
| `lab.py` | 保留原有恒定帧率计时、图片摘要与观测结果 |
| `lane.py` 与 `build_fixture.py` | 可选 OpenCV 扫描白线及光照反例 |
| `frame_clock.py` | 读取原 APNG 的实际延时字段或读 ffprobe 时间戳导出 |
| `build_timing_fixture.py` | 从头复现课堂赛道动画及三张标记图 |
| `fixtures/sprint-variable.png` | 8 帧不同时间间隔的真实 APNG 字节 |
| `figures/sprint-start.png`、`sprint-finish.png`、`sprint-stop.png` | 标出局部阶段的静态参考画面 |
| `fixtures/expected-timing.json` | APNG 基线报告 |
| `fixtures/probe-example.json` | 教学构造的 JSON 字段样例，供检查格式 |
| `guide/sources.md` | 本地记录和适用范围 |
