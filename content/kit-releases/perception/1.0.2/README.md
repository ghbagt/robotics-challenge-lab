# YOLO · 输入图像、网格预测与检测框

从一张本地图片运行小型学习模型，独立检查预测置信度、重复框与实际像素坐标。课包提供 19,554 字节的训练权重、完整训练及推理源码、四组原图和叠加图，以及平台兼容的数据题。所有训练和演示图片都是合成标记。模型的适用范围是这些合成场景。

## 立即检查原有数据题

Python 3.11+ 标准库足够执行原有检测框排序和同类抑制。

```powershell
py -3 -B lab.py vision-yolo
py -3 -B -m unittest -v
```

样例返回 `{"ids":["a","c"],"kept":2}`。每组平台数据题可另存为 JSON，再使用 `py -3 -B lab.py vision-yolo --input case.json` 校对。

## 从原图跑一次完整推理

在有对应二进制轮子的 Python 3.11 或 3.12 安装固定依赖。macOS 与 Linux 使用 `python3` 并把虚拟环境的可执行文件换成 `.venv/bin/python`。依赖安装后训练和推理均从本地读取。

```powershell
py -3 -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements-yolo.lock
.venv/Scripts/python.exe -B infer.py fixtures/demo/frames/two-markers.png --out-dir first-output
.venv/Scripts/python.exe -B metrics.py
.venv/Scripts/python.exe -B build_fixtures.py --check
.venv/Scripts/python.exe -B -m unittest -v
```

输出目录须是新目录，生成 `annotated.png` 和 `report.json`。双目标原图产生 4 个候选，按同类抑制后保留红色三角锥和蓝色方标两个框。使用 `--iou 1` 看见重复框，再把默认 IoU 调回 0.45。

## 训练自己的权重

```powershell
.venv/Scripts/python.exe -B train.py learner.npz
.venv/Scripts/python.exe -B infer.py fixtures/demo/frames/two-markers.png --model learner.npz
```

训练只使用课程自己生成的 360 张图片。课包保存种子、权重 SHA‑256 与本地基线。运行环境不同可用留出测量和叠加图核对少量浮点差异。通过 [详细讲义](guide/vision-yolo.md) 理清工作链，完成 [独立逆坐标练习](starter/README.md)。

| 路径 | 内容 |
| --- | --- |
| `dataset.py` | 合成类别、随机背景、留出样图与框标注 |
| `train.py` | 初始化、训练目标、反向传播和权重存储 |
| `detector.py` | 等比补边、特征、共享预测、解码和坐标还原 |
| `infer.py` | 置信度、同类 NMS、带摘要报告和叠加图 |
| `metrics.py` | 以留出标注统计误检、漏检及 IoU |
| `model/` 与 `fixtures/demo/` | 可运行权重、合成留出原图、实际输出及复算报告 |
