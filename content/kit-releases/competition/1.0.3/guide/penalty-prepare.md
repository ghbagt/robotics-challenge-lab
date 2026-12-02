# 点球准备 · 识别紫球，区分横向偏差和对正

先看一帧，再观察同样颜色的长条为什么会被剔除。使用课程图或实验室已采集的图像。

## 1. 读取图片级结果

```powershell
py -3 -B lab.py penalty-prepare
```

| 场景 | `x_px` | 相对对正目标的 `offset_px` | 结论 |
| --- | --- | --- | --- |
| `left-ball` | 171 | −39 | 位于左侧，旁边有紫色长条 |
| `right-ball` | 242 | 32 | 位于右侧 |
| `aligned-a`、`b`、`c` | 207、210、214 | −3、0、4 | 球心位于历史准备区间 |
| `purple-strip`、`clipped-ball` | 空 | 空 | 轮廓不满足检测条件 |

相机坐标从左上角起算，横向像素 `x` 向右增大。历史 `82.py` 将接近区域设在 `x=200～220`，因此实验偏差以 `x=210` 为零点。对于同一分辨率，画面几何中央在 `x=160` 附近。实际复测要根据主控、镜头和脚落点重新确认目标位置。

## 2. 用 OpenCV 重跑一帧

按照 [课程入口](../README.md) 安装图像依赖，再使用同一个 Python 解释器。

```powershell
.\.vision-venv\Scripts\python.exe -B vision.py ball fixtures/vision/frames/left-ball.png --preview left-review.png
```

打开 `left-review.png` 看绿色十字和球外圆。JSON 的 `rejected` 列表应包含紫色长条。 [图像源码](../vision.py)

```text
BGR 图片 → HSV 紫色掩膜 → 形态学开运算 → 提取外轮廓 → 计算面积、外接圆和圆度
                                                        ↓
                                                   选择合格球心
```

圆度为 `4π × 面积 ÷ 周长²`。降低门槛会允许细长轮廓进入候选。白线另用低饱和、高亮度和竖直几何筛选。实际代码的额外处理及课程简化范围见 [来源和证据边界](sources.md)。 [OpenCV HSV 阈值教程](https://docs.opencv.org/4.x/da/d97/tutorial_threshold_inRange.html) · [OpenCV 外接圆教程](https://docs.opencv.org/4.x/da/d0c/tutorial_bounding_rects_circles.html)

## 3. 做一次误检对照

```powershell
.\.vision-venv\Scripts\python.exe -B vision.py ball fixtures/vision/frames/purple-strip.png
.\.vision-venv\Scripts\python.exe -B vision.py ball fixtures/vision/frames/purple-strip.png --circularity-floor 0.1
```

默认结果空。第二次只改圆度门槛，长条进入检测结果。保存两次 JSON，解释颜色掩膜一致时圆度为何改变结果。操作阶段应按现场确认的参数发布。

练习自有照片时，读取原始 PNG 或 JPEG，图像保持 4∶3。先检查框选、裁剪和光照，再记录归一到 320 × 240 后的球心。
