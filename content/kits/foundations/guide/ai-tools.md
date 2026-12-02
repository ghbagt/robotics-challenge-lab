# 用基线与回归验证修改建议

比较修改前后的固定用例，记录修复、回归和仍未解决的问题。

## 输入与输出

- 输入 baseline_failures
- 输入 candidate_failures
- 输出 repaired
- 输出 regressions
- 输出 remaining
- 输出 accept

## 关键参数与实现代码

- `baseline_failures` 固定测试集中原始失败项。
- `candidate_failures` 同条件修复后的失败项。

阅读 [lab.py](../lab.py) 中的 `evaluate_change`。入口 `run` 负责读取 JSON 对象，业务函数计算结果，命令行层只负责解析输入和打印。

- 集合差集分别计算已修复和新增回归，交集保留两边都失败的用例。
- accept 由候选用例是否全部通过决定。试验条件应先在课程记录里锁定。

## 基线与验收变体

1. 用样例建立有预期输出的基线。
2. 为亮场、暗场和反光各新增一个检查项，只改一个阈值，比较剩余失败。
3. 记录原始输入、改动、结果与解释，按本关网站验收入口提交。

```powershell
py -3 -B lab.py ai-tools
py -3 -B -m unittest -v
```

预期结果：`{"repaired":["dark_ball"],"regressions":["white_line"],"remaining":["glare"],"accept":false}`。

## 排查

- 若运行失败，核对工作目录、Python 版本与 JSON 字段名。
- 修改一个输入后重新对照预期输出。
