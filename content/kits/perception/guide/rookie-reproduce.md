# 复现视觉基线并改变一项阈值

固定一张合成图，只改变 v_min，验证计数和质心如何响应。

## 输入与输出

- 输入 image
- 输入 baseline
- 输入 variant
- 输出 baseline
- 输出 variant
- 输出 controlled_change
- 输出 changed_settings

## 关键参数与实现代码

- `baseline` 保存固定原始参数供别人复现。
- `variant` 一次只改 v_min 或其他单独一项。
- `controlled_change` 比较参数差异后才给出是否单变量的结论。

阅读 [lab.py](../lab.py) 中的 `compare`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- compare 将同一图像和两份阈值分别输入 red_centroid。
- 差分交叉核对参数改动，防止同时改变场景或两项配置后仍把结果归因于单一阈值。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 把基线和变体固定在同一图像，只改 saturation 下限，预测改变后保留的像素并做记录。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py rookie-reproduce
py -3 -B -m unittest -v
```

预期结果：`{"baseline":{"selected":3,"cx":0.6667,"cy":0.6667},"variant":{"selected":2,"cx":1,"cy":0.5},"controlled_change":true,"changed_settings":["v_min"]}`。

## 排查

- 若运行失败，核对工作目录、Python 版本与 JSON 字段名。
- 修改一个输入后重新对照预期输出。
