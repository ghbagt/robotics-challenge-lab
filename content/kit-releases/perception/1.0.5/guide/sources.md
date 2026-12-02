# 学习资料与取用边界

| 来源 | 对应课程内容 |
| --- | --- |
| 小派经典视觉第 04 章 | 红球色相跨界、白线拟合和叠加图。[小派第 04 章](https://github.com/ghbagt/minipi-guide/blob/main/docs/04-classical-vision.md) |
| OpenCV 4.11 官方文档 | HSV 色相范围、inRange、形态学和 fitLine。[色相范围](https://docs.opencv.org/4.11.0/d8/dc8/tutorial_histogram_comparison.html)、[掩膜](https://docs.opencv.org/4.11.0/da/d97/tutorial_threshold_inRange.html)、[形态学](https://docs.opencv.org/4.11.0/d9/d61/tutorial_py_morphological_ops.html)、[形状与拟合](https://docs.opencv.org/4.11.0/d3/dc0/group__imgproc__shape.html) |
| 本地 ROSMan 教程和原生 `color_detection.py` | LAB 调参、方向与轮廓点拟合。[ROSMan 产品资料](https://www.wondernex.com/pages/rosman) |
| 本地 SpiderPi 教程和原生 `visual_patrol.py` | 所用机器的 ROI、开运算和图像反馈。[SpiderPi 官方教程](https://docs.hiwonder.com/projects/SpiderPi/en/latest/index.html) |

合成样图、掩膜和叠加图由课件生成。 [原始资料索引](../fixtures/provenance.json) 记录两机型归档源码和本地教程摘要。新增场地裁片另见[照片来源与变换](../fixtures/photo-provenance.json)，从实验中心的睿抗素材重建。两项色域、图像判定阈值、时间窗口用于此课程实验。ROSMan 与 SpiderPi 原生代码的 LAB 参数和动作软件留在工位环境。当前版本仅做离线图像验证。
