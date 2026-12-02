# 自己实现一次视觉判据

把视觉报告和采集年龄作为输入，在 `qualify.py` 内按以下顺序实现答案。输入已包含 `ball.status`、`line.status`、可选的测量和毫秒年龄 `age_ms`。

| 条件 | 输出中的 reason |
| --- | --- |
| `age_ms` 小于 0 或达到 250 | `stale` |
| `ball.status` 不是 `ok` | `ball_weak` |
| `line.status` 不是 `ok` | `line_weak` |
| 其余 | `ready` |

同时输出 `ready` 布尔值。只有最后一行返回 `{"ready":true,"reason":"ready"}`；其余行返回 `false` 及对应原因。示例来自合成画面的质心与支撑测量。执行公开检查，再制作一组改变一个变量的输入与输出。

```powershell
py -3 -B starter/qualify.py fixtures/exercise.json
py -3 -B starter/check.py
```
