# 抽取可测试的位移函数

单段由 travel 计算，再区分净位移与行程。

## 输入与输出

- 输入 segments
- 输出 segments_m
- 输出 net_m
- 输出 total_path_m

## 关键参数与实现代码

- `segments` 按发生顺序的速度和时长列表。
- `travel` 直接返回数值的纯函数。

阅读 [lab.py](../lab.py) 中的 `compare_travel`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- travel 的判断拒绝负时长、无穷或 NaN，以避免测试结果无含义。
- compare_travel 对每段调用同一函数；净位移用代数和，总路径用绝对值求和。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 新增一段恰好抵消前两段净位移，验证返回净位移为零而总行程为正。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py python-function
py -3 -B -m unittest -v
```

预期结果：`{"segments_m":[0.06,-0.02],"net_m":0.04,"total_path_m":0.08}`。

## 排查

- 若运行失败，核对工作目录、Python 版本与 JSON 字段名。
- 修改一个输入后重新对照预期输出。
