# 位移函数的零值与方向

用正速度、负速度和零时长分别检验数值、符号和边界。

## 输入与输出

- 输入 segments
- 输出 segments_m
- 输出 net_m
- 输出 total_path_m

## 关键参数与实现代码

- `speed` 有符号速度。
- `duration` 0 s 对应 0 m。

阅读 [lab.py](../lab.py) 中的 `compare_travel`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- lab.py 分别把每个控制段代入 travel；方向由 speed 的符号表达。
- test_lab.py 通过独立断言分别检验正值、负值、零时长和错误时长。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 在网站任务中独立写 travel。用额外的负速度和零时长检查自己的返回值。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py rookie-python-travel
py -3 -B -m unittest -v
```

预期结果：`{"segments_m":[0.02,-0.01,0],"net_m":0.01,"total_path_m":0.03}`。

## 排查

- 若运行失败，核对工作目录、Python 版本与 JSON 字段名。
- 修改一个输入后重新对照预期输出。
