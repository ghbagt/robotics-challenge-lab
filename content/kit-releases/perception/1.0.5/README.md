# 白线拟合 · 同张场地照片的选区对照

先读[真实场地照片对照](guide/venue-photo.md)，再读[教学合成图的白线拟合](guide/vision-line.md)。前者固定历史裁片与阈值，只改变纵向选区。工程保留之前的视觉基础示例和公开回归，供交叉复查。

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
.venv/Scripts/python.exe -B line_photo.py --out-dir venue-review
.venv/Scripts/python.exe -B pipeline.py fixtures/vision/frames/reference.png --out-dir demo-reference
.venv/Scripts/python.exe -B build_fixtures.py --check
.venv/Scripts/python.exe -B -m unittest -v
```

`demo-reference` 应是尚未创建的目录。它获得红球掩膜、白线掩膜、叠加图与报告 JSON。样图球心为 [96,96]，白线方向约 81.383°。图像测量是一条可读的 OpenCV 实现，`lab.py` 的原题算法继续使用课件指定 RGB 与 HSV 量化。

`venue-review` 从同一张场地裁片生成局部与扩大两组证据。局部有效方向约 82.053°，扩大后有更多支撑行，质量判据仍拒绝方向。源件摘要、裁切和已知条件见 [photo-provenance.json](fixtures/photo-provenance.json)。只有取得授权原件时才需要 `rebuild_photo.py`。

| 文件 | 用途 |
| --- | --- |
| `lab.py` | 平台既有数据题的标准库源码 |
| `pipeline.py` | 读原图、生成掩膜、算球心、拟合线、落地可检查报告 |
| `replay.py` | 检测结果按时间顺序复盘，区分丢球、重复帧和过期帧 |
| `build_fixtures.py` | 由确定参数重建 10 张源图及 5 张派生图 |
| `starter/` | 独立质量判定和公开检查案例 |
| `guide/` | 逐关讲解、两机型选学与参考来源 |
