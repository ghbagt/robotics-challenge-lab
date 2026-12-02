# 记录三场景的球心与白线

对三张合成像素图与各自白线样点分别计算，在录像中对照结果。

## 输入与输出

- 输入 scenes
- 输出 observations

## 关键参数与实现代码

- `scenes` 给每个环境条件单独命名并记录输入。
- `ball` 未命中时返回 null 质心，后续逻辑不可把它当作 0。

阅读 [lab.py](../lab.py) 中的 `observations`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- observations 对每场景独立运行红球掩膜和白线主方向。
- 空场景保留 null 质心、数量 0，和真实位于图像原点的目标可区分。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 录制三种场景输入和结果，至少保留一份有目标、一份无目标以及一次阈值对照。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py rookie-vision-record
py -3 -B -m unittest -v
```

预期结果：`{"observations":[{"scene":"left","ball":{"selected":1,"cx":0,"cy":0},"line":{"cx":0.5,"cy":0,"orientation_deg":0}},{"scene":"right","ball":{"selected":1,"cx":1,"cy":0},"line":{"cx":0,"cy":0.5,"orientation_deg":90}},{"scene":"empty","ball":{"selected":0,"cx":null,"cy":null},"line":{"cx":0.5,"cy":0.5,"orientation_deg":45}}]}`。

## 排查

- 若运行失败，核对工作目录、Python 版本与 JSON 字段名。
- 修改一个输入后重新对照预期输出。
