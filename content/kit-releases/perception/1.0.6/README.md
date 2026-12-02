# HSV 红色掩膜 · 同一截图上的像素与质心

先做[真实摄像截图对照](guide/hsv-archived-crops.md)，再用[合成红球](guide/vision-hsv.md) 理解两段色相和球形候选。本版只给 HSV 学生提供下载，保留既有基础样例与测试。已获授权的原始手册可用来复核裁片。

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
.venv/Scripts/python.exe -B hsv_photo.py --out-dir hsv-review
.venv/Scripts/python.exe -B pipeline.py fixtures/vision/frames/reference.png --out-dir demo-reference
.venv/Scripts/python.exe -B build_fixtures.py --check
.venv/Scripts/python.exe -B -m unittest -v
```

`demo-reference` 应是尚未创建的目录。它获得红球掩膜、白线掩膜、叠加图与报告 JSON。样图球心为 [96,96]，白线方向约 81.383°。图像测量是一条可读的 OpenCV 实现，`lab.py` 的原题算法继续使用课件指定 RGB 与 HSV 量化。

`hsv-review` 用固定截图输出三组单因素对照，并额外比较一张完整红柱场地照片。数据来自[可复核的授权原始手册](fixtures/hsv-provenance.json)。截图经过原显示链，不能用结果推断设备实测表现。

| 文件 | 用途 |
| --- | --- |
| `lab.py` | 平台既有数据题的标准库源码 |
| `pipeline.py` | 读原图、生成掩膜、算球心、拟合线、落地可检查报告 |
| `replay.py` | 检测结果按时间顺序复盘，区分丢球、重复帧和过期帧 |
| `build_fixtures.py` | 由确定参数重建 10 张源图及 5 张派生图 |
| `starter/` | 独立质量判定和公开检查案例 |
| `guide/` | 逐关讲解、两机型选学与参考来源 |
