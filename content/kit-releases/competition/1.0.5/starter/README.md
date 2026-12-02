# 独立练习 · 从观测决定是否进入任务

使用 `starter/qualify.py` 编写一条观测资格规则。 `fixtures/exercise.json` 复用课堂测量蓝色四边形的宽度、面积和中心坐标字段。按照下表顺序输出第一个匹配的原因。

| 条件 | 输出 |
| --- | --- |
| 请求时间减采集时间小于 0 或超过 250 ms | `{"accept": false, "reason": "bad_age"}` |
| 目标颜色出现在 `ambiguous` | `{"accept": false, "reason": "ambiguous"}` |
| 没有该颜色的观测或 `shape` 与目标不同 | `{"accept": false, "reason": "target_missing"}` |
| `area_px` 小于 `min_area_px` | `{"accept": false, "reason": "too_small"}` |
| 都满足 | `{"accept": true, "reason": "fresh_target"}` |

输入字段为 `request_ms`、`capture_ms`、`target_color`、`target_shape`、`min_area_px` 和 `observation`。样例预期为 `fresh_target`。给自己的副本增加 250/251 ms、未来帧、两个相同颜色、正确颜色错误形状、面积等于下界和面积略低等输入。运行 `check.py` 核对公开案例，保存输入、实测输出与判定说明，再完成平台情境题。真实动作反馈需由独立证据确认。

```powershell
py -3 -B starter/qualify.py fixtures/exercise.json
py -3 -B starter/check.py
```
