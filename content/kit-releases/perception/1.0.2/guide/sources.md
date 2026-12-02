# 模型与算法来源

| 资料 | 本课采用内容 |
| --- | --- |
| Redmon 等，CVPR 2016 | 了解单次计算、网格输出和框预测的基本思路。[原始论文](https://openaccess.thecvf.com/content_cvpr_2016/html/Redmon_You_Only_Look_CVPR_2016_paper.html) |
| Ge 等，YOLOX | 了解现代单阶段检测器、目标分数及解码。用独立作者演示核对官方模型输入、输出和权重位置。[YOLOX 论文](https://arxiv.org/abs/2107.08430)、[官方 ONNX Runtime 演示](https://github.com/Megvii-BaseDetection/YOLOX/blob/main/demo/ONNXRuntime/README.md) |
| OpenCV 文档 | 了解等比补边及从模型画幅恢复原图坐标；课程使用 OpenCV 4.11 进行图像读写和缩放。[OpenCV DNN 说明](https://opencv.org/opencv4-dnn-module/) |
| Ultralytics 文档 | 后续迁移时区分权重、运行时和权重适用范围。[ONNX 运行说明](https://docs.ultralytics.com/integrations/onnx) |
| 本课独立工程 | 生成全部合成图并训练紧凑网格模型。参数、架构和权重 SHA‑256 见 `model/info.json`。 |

课包默认模型只有 4,647 个训练参数，用 360 张合成图训练识别红色三角锥和蓝色方标。在 48 张相同生成规则、独立种子的合成图上测量阈值与框覆盖。课包中的输入图、叠加图和模型权重均由随包源码生成。实际 YOLOX 或 Ultralytics 权重可由教师在获得适当许可后另外配置；本课程训练和验收无需第三方模型，也不包含真机验证成绩。
