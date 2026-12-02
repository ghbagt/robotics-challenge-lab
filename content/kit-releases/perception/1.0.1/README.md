# 视觉基础 · 球心、白线与断帧排查

本工程服务 [红球二值化](guide/vision-hsv.md)、[白线拟合](guide/vision-line.md) 和 [视觉实作录像](guide/rookie-vision-record.md)。学生只需电脑和下载的 ZIP。可选静态相机校准见 [ROSMan](guide/bench-rosman.md) 和 [SpiderPi](guide/bench-spiderpi.md)。

## 先运行标准库示例

基础资料需要 Python 3.11+。macOS 或 Linux 可用 `python3` 替代 `py -3`。

```powershell
py -3 -B lab.py vision-hsv
py -3 -B lab.py vision-line
py -3 -B lab.py rookie-vision-record
py -3 -B replay.py
py -3 -B -m unittest -v
```

`lab.py` 保持原始题型及字段。 `replay.py` 从摘要对应的图像测量记录读入时序。报出的新鲜图像对用于人工复核，现场操作由工位独立控制。

## 安装视觉依赖并复算

有对应轮子的 Python 3.11 或 3.12 可执行下列命令。

```powershell
py -3 -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements-vision.lock
.venv/Scripts/python.exe -B pipeline.py fixtures/vision/frames/reference.png --out-dir demo-reference
.venv/Scripts/python.exe -B build_fixtures.py --check
.venv/Scripts/python.exe -B -m unittest -v
```

`demo-reference` 应是尚未创建的目录。它获得红球掩膜、白线掩膜、叠加图与报告 JSON。样图球心为 [96,96]，白线方向约 81.383°。图像测量是一条可读的 OpenCV 实现，`lab.py` 的原题算法继续使用课件指定 RGB 与 HSV 量化。

| 文件 | 用途 |
| --- | --- |
| `lab.py` | 平台既有数据题的标准库源码 |
| `pipeline.py` | 读原图、生成掩膜、算球心、拟合线、落地可检查报告 |
| `replay.py` | 检测结果按时间顺序复盘，区分丢球、重复帧和过期帧 |
| `build_fixtures.py` | 由确定参数重建 10 张源图及 5 张派生图 |
| `starter/` | 独立质量判定和公开检查案例 |
| `guide/` | 逐关讲解、两机型选学与参考来源 |
