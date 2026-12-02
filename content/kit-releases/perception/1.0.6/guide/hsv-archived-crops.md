# 同一张摄像截图，为什么颜色面积会飙升？

本课把颜色掩膜、掩膜质心和球形候选分开。你会在真实的课堂归档颜色上亲手改一个参数，观察哪一些像素加入，以及返回的数字支持什么结论。

![保留原始 BGR 像素的摄像面板裁片](../fixtures/hsv-camera.png)

## 先确认原件与观测边界

[来源记录](../fixtures/hsv-provenance.json) 存有《具身智能任务赛实现引导手册》的 SHA-256、媒体路径、源图哈希、裁切位置与成品摘要。

- `word/media/image12.png` 来自手册中 Lab 调色工具的摄像画面。只裁右侧图像面板对应区域，左侧 Lab 掩膜、界面文字均不参与 HSV 运算。它是截图，像素已经过当时显示链。图上红柱上部出界。
- `word/media/image26.png` 是同一手册里的场地照片。红、蓝柱完整可辨。只保留装备与场地的裁片，两个源数据分开读。
- 裁片未缩放和重新调色。两个原件从不同场景取得，拍摄日期、曝光、镜头参数与尺度未留档。只在同一截图内部解释单因素变化。场地照片用于说明形状线索的局限。

## 解包并复算

使用 Python 3.11 或 3.12 的独立环境。依赖锁定在 `requirements-vision.lock`。Windows 新建环境的完整步骤见 [README](../README.md)。本文假定当前 `python` 是已经装好依赖的解释器。

```powershell
python -B hsv_photo.py --out-dir hsv-review
python -B -m unittest -v
```

目录应是新名字。报告列出每段原始像素数、开运算后的掩膜像素数、整张掩膜的栅格质心，以及原有 `red_ball` 的球形候选。彩色叠加上，橙色为选中区域，粉色十字是整张掩膜的质心。中间的空列对应空掩膜。

![从左至右：双 H 窗、只留低 H、只降低 S 门槛](../figures/hsv-camera-comparison.png)

| 固定 419 × 252 的摄像截图 | 色相窗及 S 门槛 | 过滤后的像素数 | 掩膜质心 (x, y) |
| --- | --- | ---: | --- |
| 默认 | 双窗，S ≥ 110 | 8621 | (123.761, 50.369) |
| 只留低色相窗 | 0–10，S ≥ 110 | 0 | null |
| 恢复双窗，只降低 S | 双窗，S ≥ 30 | 59823 | (226.783, 136.195) |

两个窗口为 H=0–10 与 H=170–179，含端点。V 下限保持 70。默认图中低窗口先得到 7 个散点，高窗口得到 8646 个原始像素。3 × 3 开运算去掉孤立点和过细边缘。调低 S 把地毯的一部分当成了前景，像素数变多，质心移向背景。掩膜的 `m00` 是像素数；每个非零像素按 1 计，`Cx=m10/m00`，`Cy=m01/m00`。空掩膜给 `null`，无须用 (0,0) 代替。

## 颜色和候选形状分别复核

![场地照片保留红柱侧面的色块，而球形候选为空](../figures/hsv-arena-both-overlay.png)

同一个候选规则对摄像截图里的裁切红柱返回 `ok`，而对场地照片里完整红柱返回 `missing`。两者都有颜色掩膜。这说明二维圆度、面积和目标类别需要分别检查。轮廓矩按连续边界求积，同整张掩膜像素质心的口径不同。 `legacy_shape_candidate` 仅用于演示旧样例规则，两个归档物体均为红柱。

在 [hsv_photo.py](../hsv_photo.py) 中先读 `measure`：BGR 转 HSV、记录每段计数，通过既有 [pipeline.py](../pipeline.py) 复用掩膜开运算和形状规则，再额外计算整张掩膜的栅格质心。 `compare` 每次读相同的源文件和 SHA，保证三次截图对照使用同一像素。

## 自己改一项，最后回到站内验收

试 `python -B hsv_photo.py --camera-min-s 80 --out-dir s80`。只预先写下你对掩膜面积、质心和背景的预测，随后检查新加的 `camera-custom` 结果。保持 V=70 和双 H 窗。也可以用 60、125，在新目录记录各自结果。若背景表现与想象不同，先定位图像上的错误选区再解释数值，不要用改变相机条件来补齐未观测的证据。

网站验收仍使用公开小尺寸 RGB 数据，按当前 `lab.py vision-hsv --input case.json` 的量化规则处理。逐题输出 `selected`、`cx`、`cy`，按案例 ID 合为一个 JSON。图像工程得到的坐标与网站数据属于不同画幅。准备用设备时，在指导员监督下保持同一机位和曝光，记录实际参数，另做本机型验收。

已取得授权的教师可以从原 DOCX 重建裁片。命令校验文档、媒体条目、BGR 像素和最终 PNG 的 SHA-256。原 DOCX 不随包分发。

```powershell
python -B rebuild_hsv_crops.py "有权限读取的具身智能任务赛实现引导手册.docx" --output rebuilt-crops
```

[OpenCV 4.11 色域阈值](https://docs.opencv.org/4.11.0/da/d97/tutorial_threshold_inRange.html) · [OpenCV 4.11 颜色转换](https://docs.opencv.org/4.11.0/d8/d01/group__imgproc__color__conversions.html) · [OpenCV 4.11 形态学](https://docs.opencv.org/4.11.0/d9/d61/tutorial_py_morphological_ops.html) · [OpenCV 4.11 图像矩](https://docs.opencv.org/4.11.0/d3/dc0/group__imgproc__shape.html)
