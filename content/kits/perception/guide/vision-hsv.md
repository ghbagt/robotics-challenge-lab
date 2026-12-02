# HSV 阈值与二值图质心

将 3×3 合成像素转换为 HSV，在两段红色 Hue 上选取像素，再按图像坐标计算质心。

## 输入与输出

- 输入 width
- 输入 height
- 输入 pixels
- 输入 hue_ranges
- 输入 s_min
- 输入 v_min
- 输出 selected
- 输出 cx
- 输出 cy

## 关键参数与实现代码

- `hue_ranges` H 按 0–179 刻度表达。红色可落在刻度两端。
- `s_min` 排除低饱和度白色区域。
- `v_min` 排除亮度过低区域。

阅读 [lab.py](../lab.py) 中的 `red_centroid`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- pixel_mask 将 RGB 缩放到 0–1 后求 HSV，再将色相映射到 0–179。
- 用 x = index % width、y = index // width 找到命中像素。命中集合为空时质心返回 null。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 在输入里把一个红像素改为绿色，手算新质心，再用命令对照。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py vision-hsv
py -3 -B -m unittest -v
```

预期结果：`{"selected":3,"cx":0.6667,"cy":0.6667}`。

## 排查

- 若运行失败，核对工作目录、Python 版本与 JSON 字段名。
- 修改一个输入后重新对照预期输出。
